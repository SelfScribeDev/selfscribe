/**
 * `spans`: things that last, laid over one time line so that overlaps show.
 *
 *   ```spans
 *   # Who was on the throne
 *   Victoria: 1837 to 1901
 *   Edward VII: 1901 to 1910
 *   George V: 1910 to 1936
 *   > Elizabeth II: 1952 to 2022
 *   Charles III: 2022 to now
 *   ```
 *
 * Each line is `Name: start to end`, where each end is a year (`1837`), a month (`2024-03`,
 * `Mar 2024`), a day (`2024-03-15`, `15 Mar 2024`) or `now`; `start - end`, `1837–1901`,
 * `since 2022` and `2022 onwards` work too. A year is a moment (`1837 to 1901` is 64 years);
 * a month or a day runs to its end (`Mar 2024 to May 2024` is three months). A line with one
 * date is a moment, drawn as a diamond. A line ending in `:` with indented lines under it is a
 * group heading. ` | ` adds a note, `>` before a name lights it, and a `# Title` line first is
 * a caption.
 *
 * Without the plugin the block is its own text: a list of names and dates.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A month's number from 0 for a name or the start of one (`Mar`, `sept`, `MARCH`), or -1. */
export function monthOf(word: string): number {
  const w = word.toLowerCase().replace(/\.$/, "");
  return w.length < 3 ? -1 : MONTH_NAMES.findIndex((m) => m.toLowerCase().startsWith(w));
}

const DAY = 864e5;
const YEAR = 365.2425;
/** Days since 1 January 1970, at the start of that day. */
export function dayOf(y: number, m: number, d = 1): number {
  const t = new Date(0);
  t.setUTCFullYear(y, m, d);
  return Math.round(t.getTime() / DAY);
}
const yearAt = (day: number): number => new Date(day * DAY).getUTCFullYear();

export interface SpanEnd {
  said: string;
  grain: "year" | "month" | "day";
  /** The first day it covers and the day after its last. */
  begin: number;
  finish: number;
}

/** A year, a month, a day or `now`, as people write them; null when it is none of these. */
export function readDate(raw: string, today: number, hintYear?: number): SpanEnd | null {
  const said = raw.trim();
  const t = said.replace(/,/g, " ").replace(/\s+/g, " ").replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
  const year = (y: string | undefined) => (y ? Number(y) : hintYear);
  const month = (y: number | undefined, m: number): SpanEnd | null => (y === undefined || m < 0 || m > 11 ? null : { said, grain: "month", begin: dayOf(y, m), finish: dayOf(y, m + 1) });
  const day = (y: number | undefined, m: number, d: number): SpanEnd | null => {
    if (y === undefined || m < 0 || m > 11 || d < 1 || d > dayOf(y, m + 1) - dayOf(y, m)) return null;
    return { said, grain: "day", begin: dayOf(y, m, d), finish: dayOf(y, m, d) + 1 };
  };
  if (/^(now|today|present)$/i.test(t)) return { said: said.toLowerCase(), grain: "day", begin: today, finish: today + 1 };
  let m = /^(\d{3,4})$/.exec(t);
  if (m) return { said, grain: "year", begin: dayOf(Number(m[1]), 0), finish: dayOf(Number(m[1]) + 1, 0) };
  if ((m = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/.exec(t))) return m[3] ? day(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : month(Number(m[1]), Number(m[2]) - 1);
  if ((m = /^([a-z]+)\.? (\d{3,4})$/i.exec(t))) return month(Number(m[2]), monthOf(m[1] as string));
  if ((m = /^(\d{1,2}) ([a-z]+)\.?(?: (\d{3,4}))?$/i.exec(t))) return day(year(m[3]), monthOf(m[2] as string), Number(m[1]));
  if ((m = /^([a-z]+)\.? (\d{1,2})(?: (\d{3,4}))?$/i.exec(t))) return day(year(m[3]), monthOf(m[1] as string), Number(m[2]));
  if ((m = /^([a-z]+)\.?$/i.exec(t))) return month(hintYear, monthOf(m[1] as string));
  return null;
}

/** The two ends of `1837 to 1901`, `1837–1901`, `since 2022`, or the one date of a moment. */
function splitRange(text: string): string[] {
  let m = /^since\s+(.+)$/i.exec(text) ?? /^(.+?)\s+onwards?$/i.exec(text);
  if (m) return [m[1] as string, "now"];
  const t = text.replace(/^from\s+/i, "");
  m = /^(\d{3,4})-(\d{3,4})$/.exec(t) ?? /^(.+?)(?:\s+(?:to|until|till|through)\s+|\s+-\s+|\s*[–—]\s*)(.+)$/i.exec(t);
  return m ? [m[1] as string, m[2] as string] : [t];
}

export interface SpanRow {
  name: string;
  note: string;
  /** The dates as written, `1837 to 1901`, or the one date of a moment. */
  said: string;
  from: number;
  to: number;
  point: boolean;
  ongoing: boolean;
  lit: boolean;
  /** The group heading it sits under, or -1. */
  group: number;
  line: number;
}

export interface Spans {
  title: string;
  groups: string[];
  rows: SpanRow[];
  lo: number;
  hi: number;
  ticks: { at: number; label: string }[];
  problems: { line: number; message: string }[];
}

const SHORT = MONTH_NAMES.map((n) => n.slice(0, 3));

/** Round marks along the line: decades, years, months or days, about six of them at most. */
export function ticksFor(lo: number, hi: number): { at: number; label: string }[] {
  const out: { at: number; label: string }[] = [];
  const days = hi - lo;
  if (days / YEAR >= 4) {
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => days / YEAR / s <= 6) ?? 10 ** Math.ceil(Math.log10(days / YEAR / 6));
    for (let y = Math.ceil(yearAt(lo) / step) * step; dayOf(y, 0) <= hi; y += step) if (dayOf(y, 0) >= lo) out.push({ at: dayOf(y, 0), label: String(y) });
  } else if (days >= 60) {
    const step = [1, 2, 3, 6, 12].find((s) => days / 30.44 / s <= 6) ?? 12;
    const first = new Date(lo * DAY);
    for (let k = Math.ceil((first.getUTCFullYear() * 12 + first.getUTCMonth()) / step) * step; ; k += step) {
      const at = dayOf(Math.floor(k / 12), k % 12);
      if (at > hi) break;
      if (at < lo) continue;
      out.push({ at, label: k % 12 === 0 ? String(k / 12) : `${SHORT[k % 12]}${out.length ? "" : ` ${Math.floor(k / 12)}`}` });
    }
  } else {
    const step = [1, 2, 7, 14, 28].find((s) => days / s <= 6) ?? 28;
    // Weeks start on a Monday (the 5th of January 1970 was one).
    const shift = step === 7 || step === 14 ? 4 : 0;
    for (let d = Math.ceil((lo - shift) / step) * step + shift; d <= hi; d += step) {
      const at = new Date(d * DAY);
      out.push({ at: d, label: `${at.getUTCDate()} ${SHORT[at.getUTCMonth()]}` });
    }
  }
  return out;
}

/** How long, in words: `64 years`, `3 months`, `5 days`. */
export function lasting(days: number): string {
  const y = days / YEAR;
  if (y >= 1.95) return `${Math.round(y)} years`;
  if (y >= 0.96) return "1 year";
  const m = days / 30.44;
  if (m >= 1.95) return `${Math.round(m)} months`;
  if (days >= 14) return `${Math.round(days / 7)} weeks`;
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** Reads spans. `today` (a date or `YYYY-MM-DD`) is what `now` means; it is today when left out. */
export function parseSpans(source: string, today?: Date | string): Spans {
  const out: Spans = { title: "", groups: [], rows: [], lo: 0, hi: 1, ticks: [], problems: [] };
  const now = typeof today === "string" ? (readDate(today, 0)?.begin ?? 0) : Math.floor((today ?? new Date()).getTime() / DAY);
  const heads: { line: number; name: string }[] = [];
  let group = -1;
  let groupIndent = 0;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const indent = text.length - text.trimStart().length;
    if (!out.title && !out.rows.length && !heads.length && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    if (group >= 0 && indent <= groupIndent) group = -1;
    const lit = /^>\s+/.test(t);
    const [main = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const head = /^(.*\S)\s*:$/.exec(main);
    if (head) {
      group = out.groups.push(head[1] as string) - 1;
      groupIndent = indent;
      heads.push({ line, name: head[1] as string });
      continue;
    }
    const m = /^(.*\S)\s*:\s+(\S.*)$/.exec(main);
    if (!m) {
      out.problems.push({ line, message: `write each line as  Name: start to end  ("${t}" has no dates after a colon)` });
      continue;
    }
    const ends = splitRange(m[2] as string);
    let a = readDate(ends[0] as string, now);
    let b = ends[1] === undefined ? null : readDate(ends[1], now);
    if (ends[1] !== undefined && a && !b) b = readDate(ends[1], now, yearAt(a.begin));
    if (ends[1] !== undefined && b && !a) a = readDate(ends[0] as string, now, yearAt(b.begin));
    const bad = !a ? ends[0] : ends[1] !== undefined && !b ? ends[1] : null;
    if (bad !== null || !a) {
      out.problems.push({ line, message: `"${bad}" is not a date: write a year (1837), a month (Mar 2024) or a day (15 Mar 2024)` });
      continue;
    }
    const to = !b ? a.begin : b.grain === "year" && b.begin > a.begin ? b.begin : b.finish;
    if (b && to <= a.begin) {
      out.problems.push({ line, message: `"${m[1]}" ends (${b.said}) before it starts (${a.said}): put the earlier date first` });
      continue;
    }
    const said = b ? `${a.said} to ${b.said}` : a.said;
    out.rows.push({ name: m[1] as string, note: note.join(" | "), said, from: a.begin, to, point: !b, ongoing: b?.said === "now" || b?.said === "today", lit, group: group >= 0 && indent > groupIndent ? group : -1, line });
  }
  heads.forEach((hd, i) => {
    if (!out.rows.some((r) => r.group === i)) out.problems.push({ line: hd.line, message: `"${hd.name}" has no dates: write  ${hd.name}: 1990 to 2000, or indent the lines that belong under it` });
  });
  out.problems.sort((x, y) => x.line - y.line);
  if (!out.rows.length) return out;
  let lo = Math.min(...out.rows.map((r) => r.from));
  let hi = Math.max(...out.rows.map((r) => r.to));
  if (hi - lo < 2) [lo, hi] = [lo - 182, hi + 183];
  const pad = Math.max(1, Math.round((hi - lo) * 0.02));
  out.lo = lo - pad;
  out.hi = hi + pad;
  out.ticks = ticksFor(out.lo, out.hi);
  return out;
}

const pct = (f: number): string => `${Number((Math.min(1, Math.max(0, f)) * 100).toFixed(2))}%`;

export function drawSpans(doc: Document, element: Element, sp: Spans): void {
  element.textContent = "";
  if (sp.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, sp.title));
  if (sp.rows.length) {
    const at = (day: number) => (day - sp.lo) / (sp.hi - sp.lo || 1);
    const grid = h(doc, "div", { class: `selfp-sp-grid${sp.rows.some((r) => r.lit) ? " has-lit" : ""}`, role: "list", "aria-label": sp.title || `${sp.rows.length} spans on one time line` });
    const top = h(doc, "div", { class: "selfp-sp-top", "aria-hidden": "true" });
    const axis = h(doc, "div", { class: "selfp-sp-axis" });
    for (const t of sp.ticks) {
      const f = at(t.at);
      axis.appendChild(h(doc, "span", { class: `selfp-sp-tick${f < 0.06 ? " is-start" : f > 0.94 ? " is-end" : ""}`, style: `left:${pct(f)}` }, t.label));
    }
    top.append(h(doc, "span"), axis, h(doc, "span"));
    grid.appendChild(top);
    let unit = -1;
    let prev = -1;
    for (const r of sp.rows) {
      if (r.group < 0 || r.group !== prev) unit++;
      if (r.group >= 0 && r.group !== prev) {
        grid.appendChild(h(doc, "div", { class: "selfp-sp-head", "aria-hidden": "true", style: `--sp-c:${tone(unit)}` }, h(doc, "span", { class: "selfp-sp-hname" }, sp.groups[r.group] ?? "")));
      }
      prev = r.group;
      const long = r.point ? "" : `, ${lasting(r.to - r.from)}${r.ongoing ? " so far" : ""}`;
      const label = `${r.group >= 0 ? `${sp.groups[r.group]}, ` : ""}${r.name}: ${r.said}${long}${r.note ? `. ${r.note}` : ""}`;
      const row = h(doc, "div", { class: `selfp-sp-row${r.lit ? " is-lit" : ""}${r.group >= 0 ? " is-in" : ""}`, role: "listitem", style: `--sp-c:${tone(unit)}`, "aria-label": label });
      const name = h(doc, "span", { class: "selfp-sp-name", "aria-hidden": "true" }, r.name);
      if (r.note) name.appendChild(h(doc, "span", { class: "selfp-sp-note" }, r.note));
      const track = h(doc, "div", { class: "selfp-sp-track", "aria-hidden": "true" });
      for (const t of sp.ticks) track.appendChild(h(doc, "i", { class: "selfp-sp-line", style: `left:${pct(at(t.at))}` }));
      if (r.point) track.appendChild(h(doc, "i", { class: "selfp-sp-dia", style: `left:${pct(at(r.from))}` }));
      else track.appendChild(h(doc, "i", { class: `selfp-sp-bar${r.ongoing ? " is-open" : ""}`, style: `left:${pct(at(r.from))};width:${pct(at(r.to) - at(r.from))}` }));
      row.append(name, track, h(doc, "span", { class: "selfp-sp-said", "aria-hidden": "true" }, r.said));
      grid.appendChild(row);
    }
    element.appendChild(grid);
  }
  if (sp.problems.length) {
    const first = sp.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${sp.problems.length > 1 ? ` (${sp.problems.length - 1} more)` : ""}`));
  }
}

export function createSpansClient(): ClientPlugin {
  return {
    name: "spans",
    hydrate(element) {
      const sp = parseSpans(sourceOf(element));
      // Nothing with a date: this is not a time line, and the text stays as it was written.
      if (sp.rows.length === 0) return;
      const doc = prepare(element, "spans");
      element.setAttribute("contenteditable", "false");
      drawSpans(doc, element, sp);
    },
  };
}
