/**
 * `timezones`: one moment in several places, for a meeting or a handover.
 *
 *   ```timezones
 *   Tuesday 3 March 2026, 15:00 London
 *   New York, Toronto, São Paulo, Lagos, Delhi, Sydney
 *   ```
 *
 * The line with a time is the moment: a date (none means today), the time and the place it is
 * said in. The other lines name places, separated by commas: a city the plugin knows, a country
 * with one clock, a short name such as ET or CET, or a time zone such as Europe/Lisbon. Each
 * place gets a row: its local time, the day when it is another day, and whether that is working
 * hours, early morning, evening or night, with a strip of the day around it. The reader's own
 * time zone is the last row. `hours 8-18` sets the working hours, `12-hour` or `24-hour` the
 * clock, a `# Title` line first is a caption and `>` before a place lights its row.
 *
 * The times come from the browser's own time zone data (`Intl.DateTimeFormat`), offline, with
 * summer time right for that date. Without the plugin the block is its own text: the moment and
 * the places.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";
import { foldPlace, knownPlaces } from "./timezones-places.js";

export type TzBand = "night" | "early" | "work" | "evening";

export interface TzMoment {
  /** The date as written, or null for today (in the moment's place). */
  date: { y: number; m: number; d: number } | null;
  /** A weekday written with no date: the next such day, today included. 0 is Sunday. */
  weekday: number | null;
  /** Days after today, for `today` and `tomorrow`. */
  plusDays: number;
  hour: number;
  minute: number;
  place: string;
  zone: string | null;
  /** Written as 3pm rather than 15:00. */
  twelve: boolean;
  line: number;
}

export interface TzPlace { name: string; zone: string | null; lit: boolean; line: number }

export interface Timezones {
  title: string;
  moment: TzMoment | null;
  places: TzPlace[];
  /** Working hours, in minutes after midnight. */
  work: [number, number];
  clock: 12 | 24 | null;
  problems: { line: number; message: string }[];
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const SHORT_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SHORT_DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const monthOf = (w: string): number => MONTHS.findIndex((m) => m === w || (w.length >= 3 && m.startsWith(w) && (w.length === 3 || w === "sept")));
const dayOf = (w: string): number => DAYS.findIndex((d) => d === w || (w.length >= 3 && d.startsWith(w)));

// ------------------------------------------------------------------ places

let iana: Map<string, string> | null = null;

/** The browser's zones by the last part of their name (`lagos` for Africa/Lagos). */
function ianaByCity(): Map<string, string> {
  if (iana) return iana;
  iana = new Map();
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
    for (const z of list) iana.set(foldPlace(z.split("/").pop() ?? z), z);
  } catch {
    // An older browser has no list: the table and full zone names still work.
  }
  return iana;
}

const formats = new Map<string, Intl.DateTimeFormat | null>();

/** A formatter for `zone`, or null when the browser does not know the zone. */
function formatter(zone: string): Intl.DateTimeFormat | null {
  if (!formats.has(zone)) {
    try {
      formats.set(zone, new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }));
    } catch {
      formats.set(zone, null);
    }
  }
  return formats.get(zone) ?? null;
}

/** The IANA zone a place means, or null when it is not one. */
export function zoneOf(place: string): string | null {
  const text = place.trim();
  if (!text) return null;
  const key = foldPlace(text);
  const known = knownPlaces().get(key);
  if (known) return known;
  const f = /^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+)+$/.test(text) ? formatter(text) : null;
  if (f) {
    // `europe/lisbon` reads as Europe/Lisbon; a newer name the browser keeps under an older one
    // (Asia/Kolkata under Asia/Calcutta) stays as written.
    const canon = f.resolvedOptions().timeZone;
    return canon.toLowerCase() === text.toLowerCase() ? canon : text;
  }
  return ianaByCity().get(key) ?? null;
}

/** The place a zone is named after (`New York` for America/New_York). */
export const cityOfZone = (zone: string): string => (zone === "UTC" ? "UTC" : (zone.split("/").pop() ?? zone).replace(/_/g, " "));

// ------------------------------------------------------------------ reading

interface Clock { hour: number; minute: number; twelve: boolean; at: number; length: number }

/** The time in `text`: 15:00, 3pm, 3:30 pm, 15.00, 15h00, noon or midnight. */
export function findTime(text: string): Clock | null {
  const tries: [RegExp, (m: RegExpExecArray) => [number, number, string]][] = [
    [/(?<!\d)(\d{1,2}):(\d{2})(?:\s*(am|pm|a\.m\.|p\.m\.))?(?![\d:])/i, (m) => [Number(m[1]), Number(m[2]), m[3] ?? ""]],
    [/\b(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)(?![a-z])/i, (m) => [Number(m[1]), 0, m[2] ?? ""]],
    [/\b(\d{1,2})[.h](\d{2})\b(?:\s*(am|pm|a\.m\.|p\.m\.))?(?![\d.])/i, (m) => [Number(m[1]), Number(m[2]), m[3] ?? ""]],
    [/\b(noon|midday|midnight)\b/i, (m) => [/^midnight$/i.test(m[1] ?? "") ? 0 : 12, 0, ""]],
  ];
  for (const [re, read] of tries) {
    const m = re.exec(text);
    if (!m) continue;
    const [h24, minute, half] = read(m);
    let hour = h24;
    const pm = /^p/i.test(half);
    if (half) {
      if (hour < 1 || hour > 12) continue;
      hour = (hour % 12) + (pm ? 12 : 0);
    }
    if (hour > 23 || minute > 59) continue;
    return { hour, minute, twelve: half !== "", at: m.index, length: m[0].length };
  }
  return null;
}

type DateRead = { date: TzMoment["date"]; weekday: number | null; plusDays: number; said: number | null } | { bad: string };

/** The date before the time: `Tuesday 3 March 2026`, `3 Mar`, `March 3, 2026`, `2026-03-03`, `Friday`, `today`; empty is today. */
export function readDate(text: string, year: number): DateRead {
  const t = text.trim().replace(/^on\s+/i, "").replace(/[,\s]*(?:at|on)?\s*$/i, "").trim();
  if (!t) return { date: null, weekday: null, plusDays: 0, said: null };
  if (/^today$/i.test(t)) return { date: null, weekday: null, plusDays: 0, said: null };
  if (/^tomorrow$/i.test(t)) return { date: null, weekday: null, plusDays: 1, said: null };
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  let y = year;
  let m = -1;
  let d = -1;
  let wd: number | null = null;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])];
  else {
    for (const raw of t.toLowerCase().replace(/,/g, " ").split(/\s+/).filter(Boolean)) {
      const w = raw.replace(/\.$/, "").replace(/^(\d{1,2})(?:st|nd|rd|th)$/, "$1");
      if (w === "the" || w === "of") continue;
      if (/^\d{4}$/.test(w)) y = Number(w);
      else if (/^\d{1,2}$/.test(w) && d < 0) d = Number(w);
      else if (monthOf(w) >= 0 && m < 0) m = monthOf(w);
      else if (dayOf(w) >= 0 && wd === null) wd = dayOf(w);
      else return { bad: t };
    }
    if (m < 0 && d < 0 && wd !== null) return { date: null, weekday: wd, plusDays: 0, said: wd };
    if (m < 0 || d < 0) return { bad: t };
  }
  const check = new Date(Date.UTC(y, m, d));
  if (check.getUTCMonth() !== m || check.getUTCDate() !== d) return { bad: t };
  return { date: { y, m: m + 1, d }, weekday: null, plusDays: 0, said: wd };
}

function option(out: Timezones, t: string): boolean {
  const hours = /^(?:working\s+)?hours?\s*:?\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/i.exec(t);
  if (hours) {
    const at = (hh: string, mm: string | undefined, half: string | undefined): number => {
      let x = Number(hh);
      if (half) x = (x % 12) + (/^p/i.test(half) ? 12 : 0);
      return x * 60 + Number(mm ?? 0);
    };
    const a = at(hours[1] as string, hours[2], hours[3]);
    const b = at(hours[4] as string, hours[5], hours[6]);
    if (a < b && b <= 1440) out.work = [a, b];
    return true;
  }
  const clock = /^(?:clock\s*:?\s*)?(12|24)[\s-]?(?:hours?|h)(?:\s+clock)?$/i.exec(t);
  if (clock) {
    out.clock = clock[1] === "12" ? 12 : 24;
    return true;
  }
  return false;
}

export function parseTimezones(source: string, now: Date = new Date()): Timezones {
  const out: Timezones = { title: "", moment: null, places: [], work: [9 * 60, 17 * 60], clock: null, problems: [] };
  const lines = linesOf(source).filter((l) => !/^\s*\/\//.test(l.text));
  let timed = false;
  for (const { text, line } of lines) {
    const t = text.trim();
    const title = !out.title && !out.moment && !out.places.length ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    if (option(out, t)) continue;
    const time = findTime(t);
    if (time) {
      timed = true;
      if (out.moment) {
        out.problems.push({ line, message: `a block shows one moment, the one on line ${out.moment.line}: put  ${t}  in a block of its own` });
        continue;
      }
      const before = t.slice(0, time.at);
      let place = t.slice(time.at + time.length).replace(/^\s*(?:,|in\b|at\b)?\s*/i, "").replace(/\s+time$/i, "").replace(/[.,;]+$/, "").trim();
      let when = readDate(before, now.getUTCFullYear());
      // "London, 15:00": the place came first.
      if (!place && "bad" in when && zoneOf(before.replace(/[,\s]+$/, ""))) {
        place = before.replace(/[,\s]+$/, "").trim();
        when = { date: null, weekday: null, plusDays: 0, said: null };
      }
      if ("bad" in when) {
        out.problems.push({ line, message: `"${when.bad}" is not a date I can read: write it as  Tuesday 3 March 2026  or  2026-03-03, or leave it out for today` });
        when = { date: null, weekday: null, plusDays: 0, said: null };
      }
      if (!place) {
        out.problems.push({ line, message: `say where ${t} is, as  15:00 London` });
        continue;
      }
      const zone = zoneOf(place);
      if (!zone) out.problems.push({ line, message: unknown(place) });
      out.moment = { date: when.date, weekday: when.date ? null : when.weekday, plusDays: when.plusDays, hour: time.hour, minute: time.minute, place, zone, twelve: time.twelve, line };
      if (when.date && when.said !== null) {
        const real = new Date(Date.UTC(when.date.y, when.date.m - 1, when.date.d)).getUTCDay();
        if (real !== when.said) out.problems.push({ line, message: `${when.date.d} ${MONTHS[when.date.m - 1]?.replace(/^./, (c) => c.toUpperCase())} ${when.date.y} is a ${DAYS[real]?.replace(/^./, (c) => c.toUpperCase())}, not a ${DAYS[when.said]?.replace(/^./, (c) => c.toUpperCase())}` });
      }
      continue;
    }
    for (const raw of t.split(/\s*[,;]\s*|\s+\|\s+/)) {
      const lit = /^>\s*/.test(raw);
      const name = raw.replace(/^(?:[-*>]\s*)+/, "").trim();
      if (!name) continue;
      if (out.places.length >= MAX_PLACES) {
        if (!out.problems.some((p) => p.message.startsWith("a block shows at most"))) out.problems.push({ line, message: `a block shows at most ${MAX_PLACES} places: start another block for the rest` });
        break;
      }
      const zone = zoneOf(name);
      if (!zone) out.problems.push({ line, message: unknown(name) });
      out.places.push({ name, zone, lit, line });
    }
  }
  if (!out.moment && !timed && out.places.length) out.problems.unshift({ line: out.places[0]?.line ?? 1, message: "write the moment on a line of its own, as  Tuesday 3 March 2026, 15:00 London" });
  return out;
}

/** More rows than anyone reads across, and a table that long would take long to draw. */
const MAX_PLACES = 60;

const unknown = (name: string): string => `"${name}" is not a place I know: write a city such as Lisbon, or a time zone such as Europe/Lisbon`;

// ------------------------------------------------------------------ working it out

interface Parts { y: number; m: number; d: number; hour: number; minute: number }

/** The wall clock in `zone` at `ms`. */
function partsIn(zone: string, ms: number): Parts | null {
  const f = formatter(zone);
  if (!f) return null;
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(ms))) if (part.type !== "literal") p[part.type] = Number(part.value);
  return { y: p.year ?? 0, m: p.month ?? 1, d: p.day ?? 1, hour: (p.hour ?? 0) % 24, minute: p.minute ?? 0 };
}

/** Minutes `zone` is ahead of UTC at `ms`. */
export function offsetAt(zone: string, ms: number): number | null {
  const p = partsIn(zone, ms);
  if (!p) return null;
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hour, p.minute) - Math.floor(ms / 60000) * 60000) / 60000);
}

/** The instant a wall-clock time in `zone` names (the earlier one when the clocks go back). */
export function instantOf(zone: string, y: number, m: number, d: number, hour: number, minute: number): number | null {
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const a = offsetAt(zone, guess);
  if (a === null) return null;
  let t = guess - a * 60000;
  const b = offsetAt(zone, t);
  if (b !== null && b !== a) t = guess - b * 60000;
  return t;
}

export interface TzRow {
  name: string;
  zone: string | null;
  lit: boolean;
  origin: boolean;
  reader: boolean;
  /** Null for a place not known. */
  at: (Parts & { weekday: number; offset: number; shift: number; band: TzBand }) | null;
}

export interface TzTable {
  /** The moment, in the place it was given, for the caption. */
  when: string;
  instant: number | null;
  rows: TzRow[];
  clock: 12 | 24;
  work: [number, number];
  /** Set when the time does not happen there that day (the clocks go forward over it). */
  skipped: boolean;
}

const dayNumber = (p: { y: number; m: number; d: number }): number => Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86400000);

/** Which part of the day a local time falls in. */
export function bandOf(minutes: number, work: [number, number]): TzBand {
  const m = ((minutes % 1440) + 1440) % 1440;
  if (m >= work[0] && m < work[1]) return "work";
  if (m >= 22 * 60 || m < 7 * 60) return "night";
  return m < work[0] ? "early" : "evening";
}

const BAND_WORD: Record<TzBand, string> = { work: "working hours", early: "early morning", evening: "evening", night: "night" };
const pad = (n: number): string => String(n).padStart(2, "0");

export function clockText(hour: number, minute: number, clock: 12 | 24): string {
  if (clock === 24) return `${pad(hour)}:${pad(minute)}`;
  return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? "am" : "pm"}`;
}

/** `UTC+1`, `UTC−5`, `UTC+5:30`, or `UTC`. */
export function offsetText(minutes: number): string {
  if (minutes === 0) return "UTC";
  const a = Math.abs(minutes);
  return `UTC${minutes > 0 ? "+" : "−"}${Math.floor(a / 60)}${a % 60 ? `:${pad(a % 60)}` : ""}`;
}

const titleCase = (s: string): string => s.replace(/^./, (c) => c.toUpperCase());

/** Every row's local time at the moment, the moment's place first and the reader's own zone last. */
export function workOut(tz: Timezones, readerZone: string | null, now: Date = new Date()): TzTable | null {
  const mo = tz.moment;
  if (!mo || !mo.zone) return null;
  const today = partsIn(mo.zone, now.getTime());
  if (!today) return null;
  let date = mo.date;
  if (!date) {
    let add = mo.plusDays;
    if (mo.weekday !== null) add = (mo.weekday - new Date(Date.UTC(today.y, today.m - 1, today.d)).getUTCDay() + 7) % 7;
    const d = new Date(Date.UTC(today.y, today.m - 1, today.d + add));
    date = { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }
  const instant = instantOf(mo.zone, date.y, date.m, date.d, mo.hour, mo.minute);
  if (instant === null) return null;
  const there = partsIn(mo.zone, instant) as Parts;
  const skipped = there.hour !== mo.hour || there.minute !== mo.minute;
  const base = dayNumber(there);
  const clock = tz.clock ?? (mo.twelve ? 12 : 24);
  const row = (name: string, zone: string | null, lit: boolean, origin: boolean, reader: boolean): TzRow => {
    const p = zone ? partsIn(zone, instant) : null;
    if (!p) return { name, zone, lit, origin, reader, at: null };
    const offset = Math.round((Date.UTC(p.y, p.m - 1, p.d, p.hour, p.minute) - Math.floor(instant / 60000) * 60000) / 60000);
    const weekday = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
    return { name, zone, lit, origin, reader, at: { ...p, weekday, offset, shift: dayNumber(p) - base, band: bandOf(p.hour * 60 + p.minute, tz.work) } };
  };
  const rows: TzRow[] = [];
  const listed = tz.places.findIndex((p) => p.zone === mo.zone && foldPlace(p.name) === foldPlace(mo.place));
  if (listed < 0) rows.push(row(mo.place, mo.zone, false, true, false));
  tz.places.forEach((p, i) => rows.push(row(p.name, p.zone, p.lit, i === listed, false)));
  if (readerZone && formatter(readerZone)) rows.push(row("Your time", readerZone, false, false, true));
  const weekday = DAYS[new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay()] ?? "";
  const when = `${titleCase(weekday)} ${date.d} ${titleCase(MONTHS[date.m - 1] ?? "")} ${date.y}, ${clockText(mo.hour, mo.minute, clock)} in ${mo.place}`;
  return { when, instant, rows, clock, work: tz.work, skipped };
}

/**
 * The strip of a row: the 24 hours around the moment (12 before, 12 after) as runs of night,
 * early morning, working hours and evening, from 0 to 1 across, and where the local day changes.
 */
export function stripOf(r: TzRow, work: [number, number]): { runs: { from: number; to: number; band: TzBand }[]; midnight: { at: number; label: string } | null } {
  const runs: { from: number; to: number; band: TzBand }[] = [];
  if (!r.at) return { runs, midnight: null };
  const start = (((r.at.hour * 60 + r.at.minute - 720) % 1440) + 1440) % 1440;
  const edges = [...new Set([0, 7 * 60, work[0], work[1], 22 * 60, 1440])].filter((e) => e >= 0 && e <= 1440).sort((a, b) => a - b);
  let p = 0;
  while (p < 1440) {
    const local = (start + p) % 1440;
    const next = edges.find((e) => e > local) ?? 1440;
    const len = Math.min(next - local, 1440 - p);
    const band = bandOf(local, work);
    const last = runs[runs.length - 1];
    if (last && last.band === band) last.to = (p + len) / 1440;
    else runs.push({ from: p / 1440, to: (p + len) / 1440, band });
    p += len;
  }
  const at = (1440 - start) % 1440;
  if (at === 0) return { runs, midnight: null };
  // The day that starts at that midnight: after the moment it is the next day, before it the
  // moment's own local day.
  const wd = (r.at.weekday + (at > 720 ? 1 : 0)) % 7;
  return { runs, midnight: { at: at / 1440, label: SHORT_DAY[wd] ?? "" } };
}

// ------------------------------------------------------------------ drawing

function placeCell(doc: Document, r: TzRow): HTMLElement {
  const th = h(doc, "th", { scope: "row", class: "selfp-tz-place" });
  th.appendChild(h(doc, "span", { class: "selfp-tz-name" }, r.name));
  if (r.at && r.zone) {
    const sub = r.reader ? `${cityOfZone(r.zone)} · ${offsetText(r.at.offset)}` : offsetText(r.at.offset);
    th.appendChild(h(doc, "span", { class: "selfp-tz-off", title: r.zone }, sub));
  }
  return th;
}

function timeCell(doc: Document, r: TzRow, t: TzTable): HTMLElement {
  const td = h(doc, "td", { class: "selfp-tz-time" });
  if (!r.at) {
    td.appendChild(h(doc, "span", { class: "selfp-tz-unknown" }, "not a place I know"));
    return td;
  }
  const a = r.at;
  const line = h(doc, "span", { class: "selfp-tz-line" }, h(doc, "span", { class: "selfp-tz-clock" }, clockText(a.hour, a.minute, t.clock)));
  if (a.shift !== 0) {
    line.appendChild(h(doc, "span", { class: "selfp-tz-day" }, `${SHORT_DAY[a.weekday]} ${a.d} ${SHORT_MONTH[a.m - 1]}`));
    const word = a.shift === 1 ? "the next day" : a.shift === -1 ? "the day before" : `${Math.abs(a.shift)} days ${a.shift > 0 ? "after" : "before"}`;
    line.appendChild(h(doc, "span", { class: `selfp-tz-shift ${a.shift > 0 ? "is-after" : "is-before"}`, title: word }, a.shift > 0 ? `+${a.shift}` : `−${-a.shift}`, h(doc, "span", { class: "selfp-sr-only" }, `, ${word}`)));
  }
  td.append(line, h(doc, "span", { class: `selfp-tz-band is-${a.band}` }, BAND_WORD[a.band]));
  return td;
}

function stripCell(doc: Document, r: TzRow, t: TzTable): HTMLElement {
  const td = h(doc, "td", { class: "selfp-tz-strip", "aria-hidden": "true" });
  if (!r.at) return td;
  const { runs, midnight } = stripOf(r, t.work);
  const bar = h(doc, "span", { class: "selfp-tz-bar" });
  for (const run of runs) bar.appendChild(h(doc, "i", { class: `selfp-tz-run is-${run.band}`, style: `left:${(run.from * 100).toFixed(2)}%;width:${((run.to - run.from) * 100).toFixed(2)}%` }));
  if (midnight) {
    const at = (midnight.at * 100).toFixed(2);
    bar.appendChild(h(doc, "i", { class: "selfp-tz-midnight", style: `left:${at}%` }));
    bar.appendChild(h(doc, "span", { class: "selfp-tz-mid-label", style: `left:${Math.min(94, Math.max(6, midnight.at * 100)).toFixed(2)}%` }, midnight.label));
  }
  bar.appendChild(h(doc, "i", { class: "selfp-tz-now" }));
  td.appendChild(bar);
  return td;
}

export function drawTimezones(doc: Document, element: Element, tz: Timezones, t: TzTable): void {
  element.textContent = "";
  const table = h(doc, "table", { class: "selfp-tz-table" });
  const caption = h(doc, "caption", { class: "selfp-tz-cap" });
  if (tz.title) caption.appendChild(h(doc, "span", { class: "selfp-tz-title" }, tz.title));
  caption.appendChild(h(doc, "span", { class: "selfp-tz-when" }, t.when));
  table.appendChild(caption);
  table.appendChild(
    h(doc, "thead", undefined, h(doc, "tr", undefined,
      h(doc, "th", { scope: "col", class: "selfp-tz-place" }, "Place"),
      h(doc, "th", { scope: "col", class: "selfp-tz-time" }, "Local time"),
      h(doc, "th", { scope: "col", class: "selfp-tz-strip" },
        h(doc, "span", { class: "selfp-sr-only" }, "The day around it"),
        h(doc, "span", { class: "selfp-tz-ends", "aria-hidden": "true" }, h(doc, "span", undefined, "12 h before"), h(doc, "span", undefined, "12 h after")),
      ),
    )),
  );
  const body = h(doc, "tbody");
  for (const r of t.rows) {
    const cls = ["selfp-tz-row", r.at ? `is-${r.at.band}` : "is-unknown"];
    if (r.origin) cls.push("is-origin");
    if (r.reader) cls.push("is-reader");
    if (r.lit) cls.push("is-lit");
    body.appendChild(h(doc, "tr", { class: cls.join(" ") }, placeCell(doc, r), timeCell(doc, r, t), stripCell(doc, r, t)));
  }
  table.appendChild(body);
  element.appendChild(h(doc, "div", { class: "selfp-tz-wrap" }, table));
  const notes: string[] = [];
  if (t.skipped) notes.push(`The clocks go forward over that time in ${tz.moment?.place ?? "that place"}, so it is shown as the time just after.`);
  if (tz.problems.length) {
    const first = tz.problems[0] as { line: number; message: string };
    notes.push(`Line ${first.line}: ${first.message}.${tz.problems.length > 1 ? ` (${tz.problems.length - 1} more)` : ""}`);
  }
  for (const n of notes) element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, n));
}

/** The reader's own time zone, or null when the browser does not say. */
export function readerZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

export function createTimezonesClient(): ClientPlugin {
  return {
    name: "timezones",
    hydrate(element) {
      const text = sourceOf(element);
      const tz = parseTimezones(text);
      // No moment with a time: this is not a time zones block, and the text stays as written.
      if (!tz.moment) return;
      const doc = prepare(element, "timezones");
      element.setAttribute("contenteditable", "false");
      const t = workOut(tz, readerZone());
      if (!t) {
        // The moment's place is not known, so nothing can be worked out: the text stays, with why.
        const first = tz.problems[0];
        element.textContent = "";
        element.append(h(doc, "pre", { class: "selfp-tz-source" }, text.replace(/\s+$/, "")), h(doc, "p", { class: "selfp-problem", role: "note" }, first ? `Line ${first.line}: ${first.message}.` : "This moment cannot be worked out."));
        return;
      }
      drawTimezones(doc, element, tz, t);
    },
  };
}
