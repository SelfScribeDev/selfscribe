/**
 * `seasons`: what happens in which months of a year.
 *
 *   ```seasons
 *   # Tomatoes
 *   Sow indoors: Feb to Apr
 *   Plant out: May to Jun
 *   > Harvest: Jul to Oct | earlier under glass
 *   Fair weather: all year
 *   ```
 *
 * Each line is `What: Feb to Apr`, with months short or long in any case. A range may wrap the
 * year end (`Nov to Feb`), several go with commas (`Mar to Apr, Sep`), and `all year` fills the
 * row. ` | ` adds a small note at the row's end, `>` before a name lights it, and a line that
 * says `from Apr` starts the year at another month (a financial year). A `# Title` line first
 * is a caption. The month we are in is marked quietly.
 *
 * Without the plugin the block is its own text: a list of things and their months.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { MONTH_NAMES, monthOf } from "./spans.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export interface SeasonRow {
  name: string;
  note: string;
  /** Twelve flags, January first. */
  months: boolean[];
  lit: boolean;
  line: number;
}

export interface Seasons {
  title: string;
  /** The month the year starts at, 0 for January. */
  start: number;
  /** The month we are in, or -1. */
  current: number;
  rows: SeasonRow[];
  problems: { line: number; message: string }[];
}

/** The months of `Feb to Apr, Sep`, or the words it could not read as a month. */
export function readMonths(text: string): { months: boolean[]; bad: string | null } {
  const months: boolean[] = new Array(12).fill(false);
  if (/^(all\s+(the\s+)?year|all|year[\s-]round|every\s+month)$/i.test(text.trim())) return { months: months.map(() => true), bad: null };
  for (const part of text.split(/\s*,\s*|\s+and\s+/i).filter(Boolean)) {
    const ends = part.split(/\s+(?:to|until|till|through)\s+|\s*[-–—]\s*/i);
    const a = monthOf(ends[0] ?? "");
    const b = ends.length === 2 ? monthOf(ends[1] ?? "") : a;
    if (ends.length > 2 || a < 0 || b < 0) return { months, bad: ends.length > 2 ? part : a < 0 ? (ends[0] ?? part) : (ends[1] ?? part) };
    for (let m = a; ; m = (m + 1) % 12) {
      months[m] = true;
      if (m === b) break;
    }
  }
  return { months, bad: null };
}

/** The runs of months a row covers, in the order of the year as drawn, a run across its end kept whole. */
export function runsOf(on: boolean[]): [number, number][] {
  if (on.every(Boolean)) return [[0, 11]];
  const s = on[0] && on[11] ? on.lastIndexOf(false) + 1 : 0;
  const runs: [number, number][] = [];
  let cur: [number, number] | null = null;
  for (let k = 0; k < 12; k++) {
    const i = (s + k) % 12;
    if (!on[i]) cur = null;
    else if (cur) cur[1] = i;
    else runs.push((cur = [i, i]));
  }
  return runs;
}

/** A row's months in words: `February to April, September`, or `all year`. */
export function monthsSaid(months: boolean[], start = 0): string {
  if (months.every(Boolean)) return "all year";
  const shown = months.map((_, k) => months[(start + k) % 12] as boolean);
  const say = (k: number) => MONTH_NAMES[(start + k) % 12] as string;
  return runsOf(shown).map(([a, b]) => (a === b ? say(a) : `${say(a)} to ${say(b)}`)).join(", ");
}

/** Reads seasons. `current` is the month we are in (0 for January); it is this month when left out. */
export function parseSeasons(source: string, current?: number): Seasons {
  const out: Seasons = { title: "", start: 0, current: current ?? new Date().getMonth(), rows: [], problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.title && !out.rows.length && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    const from = /^(?:from|starts?(?:\s+in)?|year\s+starts?(?:\s+in)?)\s+([a-z]+)\.?$/i.exec(t);
    if (from && monthOf(from[1] as string) >= 0) {
      out.start = monthOf(from[1] as string);
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [main = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const m = /^(.*\S)\s*:\s+(\S.*)$/.exec(main);
    if (!m) {
      out.problems.push({ line, message: `write each line as  What: Mar to May  ("${t}" has no months after a colon)` });
      continue;
    }
    const { months, bad } = readMonths(m[2] as string);
    if (bad !== null) {
      out.problems.push({ line, message: `"${bad}" is not a month: write  ${m[1]}: Mar to May, or all year` });
      continue;
    }
    out.rows.push({ name: m[1] as string, note: note.join(" | "), months, lit, line });
  }
  return out;
}

export function drawSeasons(doc: Document, element: Element, se: Seasons): void {
  element.textContent = "";
  if (se.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, se.title));
  if (se.rows.length) {
    const order = Array.from({ length: 12 }, (_, k) => (se.start + k) % 12);
    const grid = h(doc, "div", { class: `selfp-ss-grid${se.rows.some((r) => r.lit) ? " has-lit" : ""}`, role: "list", "aria-label": `${se.title || "What happens in which months"}${se.start ? `, the year starting in ${MONTH_NAMES[se.start]}` : ""}` });
    const top = h(doc, "div", { class: "selfp-ss-top", "aria-hidden": "true" });
    const heads = h(doc, "div", { class: "selfp-ss-heads" });
    order.forEach((m, k) => {
      const cls = [m === se.current ? "is-now" : "", m === 0 && k > 0 ? "is-new" : ""].filter(Boolean).join(" ");
      heads.appendChild(h(doc, "span", { class: cls || undefined, title: MONTH_NAMES[m] }, (MONTH_NAMES[m] as string).charAt(0)));
    });
    top.append(h(doc, "span"), heads, h(doc, "span"));
    grid.appendChild(top);
    se.rows.forEach((r, i) => {
      const row = h(doc, "div", { class: `selfp-ss-row${r.lit ? " is-lit" : ""}`, role: "listitem", style: `--ss-c:${tone(i)}`, "aria-label": `${r.name}: ${monthsSaid(r.months, se.start)}${r.note ? `. ${r.note}` : ""}` });
      const cells = h(doc, "div", { class: "selfp-ss-months", "aria-hidden": "true" });
      order.forEach((m, k) => {
        const on = r.months[m] === true;
        const before = k > 0 && r.months[order[k - 1] as number] === true;
        const after = k < 11 && r.months[order[k + 1] as number] === true;
        const cls = ["selfp-ss-m", on ? "is-on" : "", on && !before ? "is-a" : "", on && !after ? "is-z" : "", m === se.current ? "is-now" : ""].filter(Boolean).join(" ");
        cells.appendChild(h(doc, "i", { class: cls }));
      });
      row.append(h(doc, "span", { class: "selfp-ss-name", "aria-hidden": "true" }, r.name), cells, h(doc, "span", { class: "selfp-ss-note", "aria-hidden": "true" }, r.note));
      grid.appendChild(row);
    });
    element.appendChild(grid);
  }
  if (se.problems.length) {
    const first = se.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${se.problems.length > 1 ? ` (${se.problems.length - 1} more)` : ""}`));
  }
}

export function createSeasonsClient(): ClientPlugin {
  return {
    name: "seasons",
    hydrate(element) {
      const se = parseSeasons(sourceOf(element));
      // No line with months: this is not a calendar of the year, and the text stays as it was.
      if (se.rows.length === 0) return;
      const doc = prepare(element, "seasons");
      element.setAttribute("contenteditable", "false");
      drawSeasons(doc, element, se);
    },
  };
}
