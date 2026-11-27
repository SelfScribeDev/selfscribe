/**
 * A data view as a calendar file (iCalendar, RFC 5545), for "Add to calendar": one event per
 * dated record the view shows (its own filter and search, as written in the text). A date makes
 * an all-day event, a date with a time a timed one (an hour long unless the view has `to`). A
 * range (`by START to END`) makes one event from the first day to the last. The SUMMARY is the
 * view's first column that is not a date of the range; the other columns go in the DESCRIPTION.
 *
 * UIDs are stable per record, so importing the file again updates events rather than doubling
 * them: an `id` or `uid` column when there is one, else the title (with the start date when two
 * records share a title), within the view's data source.
 */

import { daysFromCivil, civilFromDays, localToday, parseDate, rowsOf, tableOf, visibleRows, type DateVal, type Payload, type State } from "./model.js";

export interface Calendar {
  /** The file, with CRLF line ends. */
  text: string;
  /** Events written. */
  events: number;
  /** Records the view shows without a date. */
  skipped: number;
  /** The calendar's name (the view's title or its data's name). */
  name: string;
}

/** Whether the view has dates to put in a calendar. */
export function hasCalendar(p: Payload): boolean {
  return dateColumn(p) >= 0;
}

function dateColumn(p: Payload): number {
  const named = p.view.by !== null ? p.columns.findIndex((c) => c.name === p.view.by) : -1;
  if (named >= 0 && p.columns[named]?.type === "date") return named;
  return p.columns.findIndex((c) => c.type === "date");
}

/** A TEXT value escaped (RFC 5545 3.3.11): backslash, semicolon, comma and line ends. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

const enc = new TextEncoder();

/**
 * A content line folded at 75 octets (RFC 5545 3.1): continuation lines start with one space,
 * and a UTF-8 character is never cut in two.
 */
export function foldLine(line: string): string {
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    // The first line holds 75 octets, the others 74 after their leading space.
    const room = out.length === 0 ? 75 : 74;
    if (size + n > room) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const ymdOf = (ymd: readonly [number, number, number]) => `${pad(ymd[0], 4)}${pad(ymd[1])}${pad(ymd[2])}`;

/** A UTC moment as `20260921T093000Z`. */
function utcStamp(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/**
 * A date-time cell as a DATE-TIME value: with a zone (`Z`, `+02:00`) in UTC, without one as a
 * floating local time, which calendars show at that hour wherever the reader is.
 */
function timeStamp(text: string, v: DateVal, plusMs = 0): string {
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(text.trim())) return utcStamp(v.key + plusMs);
  // Without a zone, `key` is the wall-clock time counted as if it were UTC.
  return utcStamp(v.key + plusMs).slice(0, -1);
}

/** A 32-bit FNV-1a hash, in hex. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (const b of enc.encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export interface CalendarOptions {
  /** DTSTAMP; the clock by default. */
  now?: Date;
}

/** The view's dated records as an iCalendar file. */
export function calendarOf(p: Payload, options: CalendarOptions = {}): Calendar {
  const name = p.view.title ?? p.source.name ?? p.source.file ?? "Data";
  const by = dateColumn(p);
  const table = tableOf(p.columns);
  const shown = p.view.columns.map((n) => table.index(n)).filter((i) => i >= 0);
  const namedTo = p.view.to ? table.index(p.view.to) : -1;
  // Like the timeline, a timeline view without `to` ends its bars at another date column.
  const to = namedTo >= 0 ? namedTo : p.view.kind === "gantt" ? p.columns.findIndex((c, i) => i !== by && c.type === "date") : -1;
  const st: State = { kind: p.view.kind, sort: [...p.view.sort], chips: [...p.view.filter], search: p.view.search ?? "", page: 0, pageSize: 0, month: null };
  const rows = by < 0 ? [] : visibleRows(rowsOf(p), table, shown.length ? shown : p.columns.map((_, i) => i), st, localToday(), (p.holidays ?? []).map((d) => parseDate(d)).filter((d): d is DateVal => d !== null).map((d) => daysFromCivil(...d.ymd)).sort((a, b) => a - b));
  const cols = shown.length ? shown : p.columns.map((_, i) => i);
  const titleCol = cols.find((i) => i !== by && i !== to) ?? cols[0] ?? 0;
  const idCol = p.columns.findIndex((c) => /^u?id$/i.test(c.name));
  const source = p.source.file ?? p.source.name ?? "";
  const stamp = utcStamp((options.now ?? new Date()).getTime());

  const titles = new Map<string, number>();
  for (const r of rows) {
    const t = (r.cells[titleCol] ?? "").trim();
    titles.set(t, (titles.get(t) ?? 0) + 1);
  }
  const used = new Set<string>();
  const lines: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Selfscribe//Data view//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${escapeText(name)}`];
  let events = 0;
  let skipped = 0;
  for (const r of rows) {
    const startText = r.cells[by] ?? "";
    const start = parseDate(startText);
    if (!start) {
      skipped++;
      continue;
    }
    const endText = to >= 0 ? (r.cells[to] ?? "") : "";
    const end = to >= 0 ? parseDate(endText) : null;
    const title = (r.cells[titleCol] ?? "").trim();
    const id = idCol >= 0 ? (r.cells[idCol] ?? "").trim() : "";
    let key = id ? `id|${id}` : (titles.get(title) ?? 0) > 1 ? `${title}|${startText.trim()}` : title;
    for (let n = 2; used.has(key); n++) key = `${key}|${n}`;
    used.add(key);

    lines.push("BEGIN:VEVENT", `UID:${hash(`${source}\u0000${key}`)}-${hash(key)}@selfscribe`, `DTSTAMP:${stamp}`);
    if (start.hasTime && (!end || end.hasTime)) {
      const endStamp = end && end.key > start.key ? timeStamp(endText, end) : timeStamp(startText, start, 3600_000);
      lines.push(`DTSTART:${timeStamp(startText, start)}`, `DTEND:${endStamp}`);
    } else {
      // All day: DTEND is the day after the last one (it is exclusive).
      const a = daysFromCivil(...start.ymd);
      const b = end ? Math.max(a, daysFromCivil(...end.ymd)) : a;
      lines.push(`DTSTART;VALUE=DATE:${ymdOf(start.ymd)}`, `DTEND;VALUE=DATE:${ymdOf(civilFromDays(b + 1))}`);
    }
    lines.push(`SUMMARY:${escapeText(title || "Untitled")}`);
    const more = cols
      .filter((i) => i !== titleCol && i !== by && i !== to && (r.cells[i] ?? "").trim() !== "")
      .map((i) => `${p.columns[i]?.name ?? ""}: ${(r.cells[i] ?? "").trim()}`);
    if (more.length) lines.push(`DESCRIPTION:${escapeText(more.join("\n"))}`);
    lines.push("END:VEVENT");
    events++;
  }
  lines.push("END:VCALENDAR");
  return { text: `${lines.map(foldLine).join("\r\n")}\r\n`, events, skipped, name };
}
