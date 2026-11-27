/**
 * `stats`: headline numbers as a row of tiles, each with how it moved and where it has been.
 *
 *   ```stats
 *   # The quarter in four numbers
 *   Revenue: £1.24M | +12% | against last quarter | 0.98 1.05 1.11 1.24
 *   New customers: 318 | +41
 *   Churn: 2.1% | -0.4 good | lower is better
 *   > Cash in the bank: £860k | 14 months of runway
 *   ```
 *
 * Each line is `Name: value`, and after it, in any order, cells split by ` | `: a change, a
 * trend and a note. A change has a sign (`+12%`, `-0.4`, `up 3`, `down 2`). A rise is good and
 * a fall bad, unless `good` or `bad` follows it, so a fall in churn can be good; `±0`, `flat`
 * or a bare figure straight after the value is a change with no direction. A cell of three or
 * more numbers (`3 4 6 5 8`) is a trend, drawn as a small line. Any other cell is a note. `>`
 * before a name lights its tile, a `# Title` line first is a caption, and a line `=> ` is a
 * conclusion under the tiles.
 *
 * The tiles sit 2 to 4 across, as many as leave no tile alone on the last row, and 2 on a phone.
 * Without the plugin the block is its own text: a list of headline numbers.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";
import { readAmount } from "./waterfall.js";

export type StatsMood = "good" | "bad" | "neutral";
export interface StatsChange {
  /** The figure as written, without its sign: `12%`. */
  text: string;
  way: "up" | "down" | "flat";
  mood: StatsMood;
}
export interface StatsTile {
  name: string;
  value: string;
  change: StatsChange | null;
  trend: number[];
  note: string;
  lit: boolean;
  line: number;
}
export interface Stats {
  title: string;
  tiles: StatsTile[];
  verdict: string;
  problems: { line: number; message: string }[];
}

const FLAT = /^(?:±\s*0|flat|level|unchanged|no change)$/i;

/** A change as written (`+12%`, `-0.4 good`, `up 3`, `±0`), or null when the cell is not one. A bare figure counts only where a change goes first. */
export function readChange(cell: string, first = false): StatsChange | null {
  const m = /^(.*?)(?:\s+(good|bad|neutral))?$/i.exec(cell.trim()) as RegExpExecArray;
  const said = m[1] as string;
  const word = (m[2] ?? "").toLowerCase() as StatsMood | "";
  if (FLAT.test(said)) return { text: said, way: "flat", mood: word || "neutral" };
  const sign = /^(up|down|[+\-−–±])\s*(.*)$/i.exec(said);
  const rest = sign ? (sign[2] as string) : said;
  const a = readAmount(rest);
  // A figure and at most a one-word unit: `+3 pts` is a change, `+12% on last year` a note.
  if (!a || a.signed || !/^\S{0,8}$/.test(a.post) || (!sign && !(first && /^(%|pts?|pp|points?)?$/i.test(a.post)))) return null;
  const s0 = (sign?.[1] ?? "").toLowerCase();
  const way = !sign || s0 === "±" || a.value === 0 ? "flat" : s0 === "+" || s0 === "up" ? "up" : "down";
  return { text: s0 === "±" ? `±${rest}` : rest, way, mood: word || (way === "up" ? "good" : way === "down" ? "bad" : "neutral") };
}

/** Three or more numbers in a row (`3 4 6 5 8`, `1,200 1,350 1,500`, `2.4%, 2.2%, 2.1%`), or null. */
export function readTrend(cell: string): number[] | null {
  const tokens = cell
    .trim()
    .split(/[\s;]+/)
    .flatMap((t) => (/^[-−]?\d{1,3}(?:,\d{3})+(?:\.\d+)?%?$/.test(t) ? [t.replace(/,/g, "")] : t.split(",")))
    .filter(Boolean);
  if (tokens.length < 3) return null;
  const MULT: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6 };
  const out: number[] = [];
  for (const t of tokens) {
    const m = /^([-−]?)[£$€]?(\d+(?:\.\d+)?|\.\d+)(k|K|M|%)?$/.exec(t);
    if (!m) return null;
    out.push(Number(m[2]) * (MULT[m[3] ?? ""] ?? 1) * (m[1] ? -1 : 1));
  }
  return out;
}

export function parseStats(source: string): Stats {
  const out: Stats = { title: "", tiles: [], verdict: "", problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = !out.tiles.length && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    if (/^=>(\s|$)/.test(t)) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [main = "", ...cells] = (lit ? t.replace(/^>\s+/, "") : t).split(/\s*\|\s*/);
    const m = /^(.*?\S)\s*:\s*(\S.*)$/.exec(main);
    if (!m) {
      out.problems.push({ line, message: `write a number as  Revenue: £1.24M | +12%  ("${t}" has no value after a colon)` });
      continue;
    }
    const tile: StatsTile = { name: m[1] as string, value: m[2] as string, change: null, trend: [], note: "", lit, line };
    const notes: string[] = [];
    cells.forEach((c, i) => {
      if (!c) return;
      const trend = tile.trend.length ? null : readTrend(c);
      const change = trend || tile.change ? null : readChange(c, i === 0);
      if (trend) tile.trend = trend;
      else if (change) tile.change = change;
      else notes.push(c);
    });
    tile.note = notes.join(" | ");
    out.tiles.push(tile);
  }
  return out;
}

/** How many tiles a row: 2 to 4, the count that leaves no tile alone on the last row where one can. */
export function columnsFor(n: number): number {
  if (n <= 4) return Math.max(1, n);
  return [4, 3].find((c) => n % c === 0) ?? [4, 3].find((c) => n % c >= 2) ?? 4;
}

const num = (v: number): string => String(Number(v.toPrecision(4)));

/** What a tile says in words, for a reader who cannot see it. */
function sayTile(t: StatsTile): string {
  const c = t.change;
  const change = !c ? "" : `, ${c.way === "flat" ? "change" : c.way} ${c.text}${c.mood === "neutral" ? "" : `, ${c.mood}`}`;
  const trend = t.trend.length ? `. Trend: ${t.trend.map(num).join(", ")}` : "";
  return `${t.name}: ${t.value}${change}${trend}${t.note ? `. ${t.note}` : ""}`;
}

const MARKS = { up: "M5 1.5 9.2 8.5H.8z", down: "M5 8.5 9.2 1.5H.8z", flat: "M1 4.2h8v1.6H1z" };

function spark(doc: Document, vals: number[]): SVGElement {
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const r = (v: number) => Number(v.toFixed(2));
  const pts = vals.map((v, i) => `${r((i * 100) / (vals.length - 1))},${r(hi === lo ? 12 : 21 - ((v - lo) / (hi - lo)) * 18)}`).join(" ");
  return s(
    doc,
    "svg",
    { class: "selfp-sts-spark", viewBox: "0 0 100 24", preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" },
    s(doc, "polygon", { class: "selfp-sts-area", points: `0,24 ${pts} 100,24` }),
    s(doc, "polyline", { class: "selfp-sts-line", points: pts, "vector-effect": "non-scaling-stroke" }),
  );
}

export function drawStats(doc: Document, element: Element, st: Stats): void {
  element.textContent = "";
  if (st.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, st.title));
  const n = st.tiles.length;
  if (n) {
    // One size for every value, from the longest, so the values line up and none overflows.
    const longest = Math.max(...st.tiles.map((t) => t.value.length));
    const size = longest <= 5 ? 30 : longest <= 7 ? 26 : longest <= 9 ? 22 : longest <= 12 ? 19 : 16;
    const long = n > 1 && st.tiles.some((t) => t.name.length > 20);
    const grid = h(doc, "div", {
      class: `selfp-sts-grid${long ? " has-long" : ""}`,
      role: "list",
      "aria-label": st.title || `${n} headline number${n === 1 ? "" : "s"}`,
      style: `--sts-c:${columnsFor(n)};--sts-p:${Math.min(2, n)};--sts-v:${size}px`,
    });
    st.tiles.forEach((t, i) => {
      const cls = ["selfp-sts-tile", t.lit ? "is-lit" : "", t.change ? `is-${t.change.mood}` : "", n > 2 && n % 2 === 1 && i === n - 1 ? "is-odd-last" : ""];
      const tile = h(doc, "div", { class: cls.filter(Boolean).join(" "), role: "listitem", "aria-label": sayTile(t) });
      tile.append(h(doc, "span", { class: "selfp-sts-name", "aria-hidden": "true" }, t.name), h(doc, "span", { class: "selfp-sts-value", "aria-hidden": "true" }, t.value));
      if (t.change || t.note) {
        const foot = h(doc, "span", { class: "selfp-sts-foot", "aria-hidden": "true" });
        if (t.change) {
          const mark = s(doc, "svg", { class: "selfp-sts-mark", viewBox: "0 0 10 10", focusable: "false" }, s(doc, "path", { d: MARKS[t.change.way] }));
          foot.appendChild(h(doc, "span", { class: `selfp-sts-change is-${t.change.way}` }, mark, t.change.text));
        }
        if (t.note) foot.appendChild(h(doc, "span", { class: "selfp-sts-note" }, t.note));
        tile.appendChild(foot);
      }
      if (t.trend.length) tile.appendChild(h(doc, "span", { class: "selfp-sts-trend", "aria-hidden": "true" }, spark(doc, t.trend)));
      grid.appendChild(tile);
    });
    element.appendChild(grid);
  }
  if (st.verdict) element.appendChild(h(doc, "p", { class: "selfp-sts-verdict" }, st.verdict));
  if (st.problems.length) {
    const p = st.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${st.problems.length > 1 ? ` (${st.problems.length - 1} more)` : ""}`));
  }
}

export function createStatsClient(): ClientPlugin {
  return {
    name: "stats",
    hydrate(element) {
      const st = parseStats(sourceOf(element));
      // No `Name: value` line at all: these are not headline numbers, and the text stays as it was.
      if (st.tiles.length === 0) return;
      const doc = prepare(element, "stats");
      element.setAttribute("contenteditable", "false");
      drawStats(doc, element, st);
    },
  };
}
