/**
 * `range`: a value against its bands. A blood test against the normal range, a part against
 * its tolerance, a score against its grades.
 *
 *   ```range
 *   # Blood test, 3 March
 *   Potassium: 5.9 mmol/L | low < 3.5 | normal 3.5 to 5.1 | high > 5.1
 *   Sodium: 139 mmol/L | low < 135 | normal 135 to 145 | high > 145
 *   > Glucose, fasting: 6.4 mmol/L | normal 3.9 to 5.5 | ~ raised 5.6 to 6.9 | - diabetic > 7
 *   ```
 *
 * Each line is `Measure: value | band | band`. A band is `name from to` (`normal 3.5 to 5.1`,
 * or `3.5-5.1`), `name < x` or `name > x` (`below`, `under`, `above` and `over` work too). Put
 * `+`, `~` or `-` and a space before a band to mark it good, a warning or bad; otherwise the
 * middle band is good, the ones beside it warnings and any further out bad. Each measure is a
 * row with its own track, scaled to its own bands, with the value marked and the band it falls
 * in named and coloured. A last cell that is not a band is a small note. `>` before a name lights
 * it, and a `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: each measure, its value and its bands.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf } from "./tones.js";

export type RangeState = "good" | "warn" | "bad" | "plain";

export interface RangeBand {
  name: string;
  /** Where it starts and ends; open ends are infinite. */
  lo: number;
  hi: number;
  /** Whether a value on the end belongs to it. */
  loIn: boolean;
  hiIn: boolean;
  /** The ends as written, for the numbers under the track. */
  loSaid: string;
  hiSaid: string;
  state: RangeState;
}

export interface RangeRow {
  name: string;
  value: number;
  /** The value as written, with its unit. */
  said: string;
  note: string;
  /** In order along the track. */
  bands: RangeBand[];
  /** Which band the value falls in, or -1. */
  at: number;
  /** The ends of the row's track. */
  lo: number;
  hi: number;
  lit: boolean;
  line: number;
}

export interface Range {
  title: string;
  rows: RangeRow[];
  problems: { line: number; message: string }[];
}

const NUM = String.raw`([-−]?\d[\d,]*(?:\.\d+)?)`;
const UNIT = String.raw`\s*(?:[^\d\s][^\s]*)?$`;
const BETWEEN = new RegExp(String.raw`^(.*?)\s*${NUM}\s*(?:to|-|–|—|\.\.)\s*${NUM}${UNIT}`, "i");
const BELOW = new RegExp(String.raw`^(.*?)\s*(<=|≤|<|below|under|up to)\s*${NUM}${UNIT}`, "i");
const ABOVE = new RegExp(String.raw`^(.*?)\s*(>=|≥|>|above|over|from)\s*${NUM}${UNIT}`, "i");
const num = (s: string): number => Number(s.replace(/−/, "-").replace(/,/g, ""));
const MARK: Record<string, RangeState> = { "+": "good", "~": "warn", "-": "bad" };

/** Reads one band, or null. */
export function parseBand(text: string): (RangeBand & { marked: boolean }) | null {
  const mk = /^([+~-])\s+(.*)$/.exec(text);
  const t = mk ? (mk[2] as string) : text;
  const band = { name: "", lo: -Infinity, hi: Infinity, loIn: true, hiIn: true, loSaid: "", hiSaid: "", state: (mk ? MARK[mk[1] as string] : "plain") as RangeState, marked: !!mk };
  let m = BETWEEN.exec(t);
  if (m) {
    const [a, b] = [num(m[2] as string), num(m[3] as string)];
    return { ...band, name: (m[1] as string) || `${m[2]} to ${m[3]}`, lo: Math.min(a, b), hi: Math.max(a, b), loSaid: a <= b ? (m[2] as string) : (m[3] as string), hiSaid: a <= b ? (m[3] as string) : (m[2] as string) };
  }
  if ((m = BELOW.exec(t))) return { ...band, name: (m[1] as string) || `under ${m[3]}`, hi: num(m[3] as string), hiIn: /=|≤|up/i.test(m[2] as string), hiSaid: m[3] as string };
  if ((m = ABOVE.exec(t))) return { ...band, name: (m[1] as string) || `over ${m[3]}`, lo: num(m[3] as string), loIn: /=|≥|from/i.test(m[2] as string), loSaid: m[3] as string };
  return null;
}

const holds = (b: RangeBand, v: number): boolean => (b.loIn ? v >= b.lo : v > b.lo) && (b.hiIn ? v <= b.hi : v < b.hi);

export function parseRange(source: string): Range {
  const out: Range = { title: "", rows: [], problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = out.rows.length === 0 && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s+(\S.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    const [said = "", ...cells] = m ? cellsOf(m[2] as string) : [];
    const v = new RegExp(`^${NUM}${UNIT}`).exec(said);
    if (!m || !v) {
      out.problems.push({ line, message: m ? `"${said}" is not a value: write a number first, as  ${m[1]}: 5.9 | normal 3.5 to 5.1` : `write each measure as  Name: value | band | band  ("${t}" has no value after a colon)` });
      continue;
    }
    // A last cell that is not a band is a note.
    const note = cells.length > 1 && !parseBand(cells[cells.length - 1] as string) ? (cells.pop() as string) : "";
    const bands: (RangeBand & { marked: boolean })[] = [];
    for (const c of cells) {
      const b = parseBand(c);
      if (b) bands.push(b);
      else out.problems.push({ line, message: `"${c}" is not a band: write it as  normal 3.5 to 5.1,  low < 3.5  or  high > 5.1` });
    }
    if (bands.length === 0) {
      out.problems.push({ line, message: `"${m[1]}" has no bands: add them after bars, as  | low < 3.5 | normal 3.5 to 5.1 | high > 5.1` });
      continue;
    }
    bands.sort((a, b) => a.lo - b.lo || a.hi - b.hi);
    // Unmarked, the middle band is good and each step out from it worse; with an even number there is no middle.
    const n = bands.length;
    if (!bands.some((b) => b.marked) && n % 2 === 1) bands.forEach((b, i) => (b.state = (["good", "warn"] as RangeState[])[Math.abs(i - (n - 1) / 2)] ?? "bad"));
    const value = num(v[1] as string);
    const ends = bands.flatMap((b) => [b.lo, b.hi]).filter(Number.isFinite);
    let lo = Math.min(...ends);
    let hi = Math.max(...ends);
    const span = hi - lo || Math.abs(lo) * 0.5 || 1;
    if (bands.some((b) => b.lo === -Infinity)) lo -= span * 0.4;
    if (bands.some((b) => b.hi === Infinity)) hi += span * 0.4;
    if (hi === lo) [lo, hi] = [lo - span / 2, hi + span / 2];
    if (value < lo + (hi - lo) * 0.03) lo = value - (hi - lo) * 0.08;
    if (value > hi - (hi - lo) * 0.03) hi = value + (hi - lo) * 0.08;
    out.rows.push({ name: m[1] as string, value, said, note, bands: bands.map(({ marked: _, ...b }) => b), at: bands.findIndex((b) => holds(b, value)), lo, hi, lit, line });
  }
  return out;
}

const pct = (f: number): string => `${Number((Math.min(1, Math.max(0, f)) * 100).toFixed(3))}%`;
const STATE_WORD: Record<RangeState, string> = { good: "good", warn: "a warning", bad: "bad", plain: "" };

export function drawRange(doc: Document, element: Element, r: Range): void {
  element.textContent = "";
  if (r.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, r.title));
  const grid = h(doc, "div", { class: `selfp-rg-grid${r.rows.some((x) => x.lit) ? " has-lit" : ""}`, role: "list", "aria-label": r.title || "Values against their bands" });
  for (const row of r.rows) {
    const where = (v: number) => (v - row.lo) / (row.hi - row.lo);
    const band = row.bands[row.at];
    const state = band ? band.state : "plain";
    const bandWords = row.bands.map((b) => (b.lo === -Infinity ? `${b.name} under ${b.hiSaid}` : b.hi === Infinity ? `${b.name} over ${b.loSaid}` : `${b.name} ${b.loSaid} to ${b.hiSaid}`)).join(", ");
    const said = `${row.name}: ${row.said}, ${band ? `${band.name}${STATE_WORD[band.state] ? ` (${STATE_WORD[band.state]})` : ""}` : "outside the bands"}. Bands: ${bandWords}${row.note ? `. ${row.note}` : ""}`;
    const line = h(doc, "div", { class: `selfp-rg-row is-${state}${row.lit ? " is-lit" : ""}`, role: "listitem", tabindex: "0", "aria-label": said });
    const name = h(doc, "span", { class: "selfp-rg-name", "aria-hidden": "true" }, row.name);
    if (row.note) name.appendChild(h(doc, "span", { class: "selfp-rg-note" }, row.note));
    const scale = h(doc, "div", { class: "selfp-rg-scale", "aria-hidden": "true" });
    const track = h(doc, "div", { class: "selfp-rg-track" });
    const fill = h(doc, "div", { class: "selfp-rg-bands" });
    track.appendChild(fill);
    row.bands.forEach((b, i) => {
      const a = where(b.lo);
      const z = where(b.hi);
      const width = Math.min(1, z) - Math.max(0, a);
      // A band's name is written in it when there is room on a track about 300 px wide.
      const room = b.name.length * 6.2 + 10 <= width * 300;
      fill.appendChild(h(doc, "span", { class: `selfp-rg-band is-${b.state}${i === row.at ? " is-here" : ""}`, style: `left:${pct(a)};width:${pct(width)}`, title: b.name }, room ? b.name : ""));
    });
    track.appendChild(h(doc, "i", { class: "selfp-rg-pin", style: `left:${pct(where(row.value))}` }));
    scale.appendChild(track);
    // The numbers under the track, where bands meet; one too close to the one before is left out.
    const edges = h(doc, "div", { class: "selfp-rg-edges" });
    const seen = new Map<number, string>();
    for (const b of row.bands) {
      if (Number.isFinite(b.lo) && !seen.has(b.lo)) seen.set(b.lo, b.loSaid);
      if (Number.isFinite(b.hi) && !seen.has(b.hi)) seen.set(b.hi, b.hiSaid);
    }
    let last = -1;
    for (const [v, s] of [...seen].sort((x, y) => x[0] - y[0])) {
      const f = where(v);
      if (last >= 0 && f - last < 0.1) continue;
      last = f;
      edges.appendChild(h(doc, "span", { class: `selfp-rg-edge${f < 0.04 ? " is-first" : f > 0.96 ? " is-last" : ""}`, style: `left:${pct(f)}` }, s));
    }
    scale.appendChild(edges);
    const value = h(doc, "span", { class: "selfp-rg-value", "aria-hidden": "true" }, h(doc, "b", { class: "selfp-rg-said" }, row.said), h(doc, "span", { class: "selfp-rg-which" }, band ? band.name : "outside"));
    line.append(name, scale, value);
    grid.appendChild(line);
  }
  element.appendChild(grid);
  if (r.problems.length) {
    const first = r.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${r.problems.length > 1 ? ` (${r.problems.length - 1} more)` : ""}`));
  }
}

export function createRangeClient(): ClientPlugin {
  return {
    name: "range",
    hydrate(element) {
      const r = parseRange(sourceOf(element));
      // No value with bands: the text stays as it was written.
      if (r.rows.length === 0) return;
      const doc = prepare(element, "range");
      element.setAttribute("contenteditable", "false");
      drawRange(doc, element, r);
    },
  };
}
