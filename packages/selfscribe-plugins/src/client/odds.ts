/**
 * `odds`: a choice between courses, what may happen on each with its chance and its payoff,
 * and what each course is worth on average.
 *
 *   ```odds
 *   # Launch the cider now, or wait a year
 *   Launch now
 *     Sells well 30%: +400k
 *     Sells poorly 70%: -100k
 *   Wait a year
 *     Sells well 60%: +250k
 *     Sells poorly: -50k
 *   ```
 *
 * A line at the left is a choice. A line indented under it is something that may happen: its
 * name, its chance (`30%`, `0.3`, `3 in 10`) and, after a colon, its payoff (`+400k`, `-£50`).
 * An outcome may have outcomes of its own indented under it. One outcome with no chance takes
 * what the others leave. `Do nothing: 0` is a choice with a sure payoff, and a payoff on a line
 * with outcomes under it is added to theirs (a cost paid first). `>` lights a line, a line
 * starting `=>` is your own verdict, and a `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: an indented list of choices and chances.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf } from "./tones.js";
import { railOf, type RailCell } from "./trail.js";

/** An amount as written: the number before `k`, `M`, `bn` or `%` (`mult`) is applied, a currency sign, and words after it. */
export interface Amount { value: number; shown: number; scale: number; pre: string; mult: string; rest: string }

const MULT: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, bn: 1e9, "%": 0.01 };

/** Reads an amount (`+400k`, `-£50`, `2.5%`, `12 €`), or null. Shared with `formula`. */
export function readAmount(text: string): Amount | null {
  const m = /^([+\-−]?)\s*([£$€¥]?)\s*([+\-−]?)(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k|K|M|bn|%)?(?![A-Za-z\d])\s*(.*)$/.exec(text.trim());
  if (!m) return null;
  const shown = Number((m[4] as string).replace(/,/g, "")) * (/[-−]/.test(`${m[1]}${m[3]}`) ? -1 : 1);
  const scale = MULT[m[5] ?? ""] ?? 1;
  const rest = (m[6] ?? "").trim();
  const pre = m[2] || (/^[£$€¥]$/.test(rest) ? rest : "");
  return { value: Number((shown * scale).toPrecision(12)), shown, scale, pre, mult: m[5] ?? "", rest: pre === rest ? "" : rest };
}

/** A number with its thousands separated and no more decimals than it needs. */
export function plain(v: number, min = 0): string {
  const a = Math.abs(v);
  const max = a > 0 && a < 1 ? Math.min(8, 2 - Math.floor(Math.log10(a))) : 2;
  return v.toLocaleString("en-GB", { minimumFractionDigits: min, maximumFractionDigits: Math.max(max, min) });
}

/** A value said the way its terms are: `£12,000`, `2.5%`, `-£30.50`, or `?` when it cannot be worked out. Used by `formula`. */
export function sayValue(v: number, pre = "", pct = false): string {
  if (!Number.isFinite(v)) return "?";
  if (pct) return `${plain(v * 100)}%`;
  const cents = pre !== "" && Math.abs(Math.round(v * 100) % 100) > 0;
  return `${v < 0 ? "-" : ""}${pre}${plain(Math.abs(v), cents ? 2 : 0)}`;
}

/** An amount said short: `+130k`, `-£1.2M`, `£950`. */
export function sayMoney(v: number, pre = "", compact = false, plus = false): string {
  const a = Math.abs(v);
  const sign = v < -1e-9 ? "-" : plus && v > 1e-9 ? "+" : "";
  if (!compact || a < 1e3) return `${sign}${pre}${plain(a)}`;
  const [d, unit] = a >= 1e9 ? [1e9, "bn"] : a >= 1e6 ? [1e6, "M"] : [1e3, "k"];
  return `${sign}${pre}${Number((a / d).toPrecision(3))}${unit}`;
}

/** A chance as written: `30%`, `3 in 10`, `0.3`. */
export function readChance(text: string): number | null {
  const m = /^(?:(\d+(?:\.\d+)?)\s*%|(\d+)\s+in\s+(\d+)|(0?\.\d+|0|1))$/i.exec(text.trim());
  if (!m) return null;
  return m[1] ? Number(m[1]) / 100 : m[2] ? Number(m[2]) / Math.max(1, Number(m[3])) : Number(m[4]);
}

export interface OddsNode {
  name: string;
  note: string;
  /** From 0 to 1; filled in from what the others leave when it is not written. */
  chance: number;
  chanceSaid: string;
  pay: number | null;
  paySaid: string;
  kids: OddsNode[];
  depth: number;
  lit: boolean;
  line: number;
  /** What it is worth on average: its own payoff and its outcomes' payoffs times their chances. */
  worth: number;
}

export interface Odds {
  title: string;
  choices: OddsNode[];
  /** Which choices are worth most (more than one when they tie). */
  best: number[];
  verdict: string;
  /** How amounts are said: the currency, `k` and `M` when the payoffs use them, and `+` when they are of both signs. */
  pre: string;
  compact: boolean;
  plus: boolean;
  problems: { line: number; message: string }[];
}

const pct = (p: number) => `${Number((p * 100).toPrecision(4))}%`;

export function parseOdds(source: string): Odds {
  const out: Odds = { title: "", choices: [], best: [], verdict: "", pre: "", compact: false, plus: false, problems: [] };
  const say = (line: number, message: string) => out.problems.push({ line, message });
  const open: { indent: number; node: OddsNode }[] = [];
  const amounts: string[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = out.choices.length === 0 && !out.title ? titleOf(t) : null;
    if (title !== null) { out.title = title; continue; }
    if (t.startsWith("=>")) { out.verdict = t.replace(/^=>\s*/, ""); continue; }
    const body = t.replace(/^>\s+/, "");
    const colon = /^(.*?\S)\s*:(?:\s+(.*))?$/.exec(body);
    // The chance may end the name (`Sells well 30%`, `Sells well (3 in 10)`) or be the first cell after the colon.
    const end = /^(.*?)\s*\(?\s*(\d+(?:\.\d+)?\s*%|\d+\s+in\s+\d+|0?\.\d+)\s*\)?$/i.exec(colon ? (colon[1] as string) : body);
    const node: OddsNode = { name: (end ? end[1] : colon ? colon[1] : body) as string, note: "", chance: NaN, chanceSaid: end?.[2] ?? "", pay: null, paySaid: "", kids: [], depth: 0, lit: body !== t, line, worth: 0 };
    const cells = colon?.[2] ? cellsOf(colon[2]) : [];
    cells.forEach((c, i) => {
      const a = readAmount(c);
      if (!node.chanceSaid && readChance(c) !== null && (/%|in/.test(c) || i < cells.length - 1)) node.chanceSaid = c;
      else if (node.pay === null && a) {
        [node.pay, node.paySaid] = [a.value, c];
        amounts.push(c);
      }
      else node.note = [node.note, c].filter(Boolean).join(" | ");
    });
    node.chance = node.chanceSaid ? (readChance(node.chanceSaid) ?? NaN) : NaN;
    if (!node.name) node.name = node.chanceSaid;
    const indent = text.length - text.trimStart().length;
    while (open.length && (open[open.length - 1] as { indent: number }).indent >= indent) open.pop();
    const parent = open[open.length - 1]?.node;
    if (parent) {
      node.depth = parent.depth + 1;
      parent.kids.push(node);
    } else {
      if (node.chanceSaid) say(line, `"${node.name}" is at the left, so it is a choice and has no chance: indent it under the choice it may follow`);
      out.choices.push(node);
    }
    open.push({ indent, node });
  }
  const settle = (n: OddsNode): number => {
    const missing = n.kids.filter((k) => !Number.isFinite(k.chance));
    const given = n.kids.reduce((sum, k) => sum + (Number.isFinite(k.chance) ? k.chance : 0), 0);
    for (const k of missing) k.chance = Math.max(0, 1 - given) / missing.length;
    if (missing.length > 1) say(n.line, `give each outcome under "${n.name}" a chance; for now ${missing.map((k) => `"${k.name}"`).join(" and ")} share what is left`);
    else if (n.kids.length && (given > 1 + 1e-6 || (!missing.length && Math.abs(given - 1) > 1e-6))) say(n.line, `the chances under "${n.name}" add up to ${pct(given)}, not 100%`);
    if (!n.kids.length && n.pay === null) say(n.line, n.depth ? `"${n.name}" has a chance but no payoff: write it as  ${n.name} 30%: +100k` : `"${n.name}" has nothing under it: indent what may happen beneath it`);
    n.worth = (n.pay ?? 0) + n.kids.reduce((sum, k) => sum + k.chance * settle(k), 0);
    return n.worth;
  };
  out.choices.forEach(settle);
  out.problems.sort((a, b) => a.line - b.line);
  const top = Math.max(...out.choices.map((c) => c.worth));
  out.best = out.choices.length > 1 ? out.choices.flatMap((c, i) => (Math.abs(c.worth - top) < 1e-9 ? [i] : [])) : [];
  const read = amounts.map((a) => readAmount(a) as Amount);
  out.pre = read.find((a) => a.pre)?.pre ?? "";
  out.compact = read.some((a) => a.mult && a.mult !== "%");
  out.plus = read.some((a) => a.value < 0) || amounts.some((a) => a.startsWith("+"));
  return out;
}

const STEP = 18;
const PAD = 9;
const MID = 12;

function rail(doc: Document, n: OddsNode, cell: RailCell, width: number, best: boolean): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-od-rail", width, height: "100%", "aria-hidden": "true", focusable: "false" });
  const x = (k: number) => PAD + k * STEP;
  const here = x(n.depth);
  for (const k of cell.pass) svg.appendChild(s(doc, "line", { class: "selfp-od-line", x1: x(k), y1: 0, x2: x(k), y2: "100%" }));
  if (cell.bend) svg.appendChild(s(doc, "path", { class: "selfp-od-line", d: `M${x(n.depth - 1)} 0Q${x(n.depth - 1)} ${MID} ${here - 4} ${MID}` }));
  if (cell.up) svg.appendChild(s(doc, "line", { class: "selfp-od-line", x1: here, y1: 0, x2: here, y2: MID }));
  if (cell.down) svg.appendChild(s(doc, "line", { class: "selfp-od-line", x1: here, y1: MID, x2: here, y2: "100%" }));
  // A square for a choice, a circle where chance decides, a small arrowhead where it ends.
  if (n.depth === 0) svg.appendChild(s(doc, "rect", { class: `selfp-od-mark is-choice${best ? " is-best" : ""}`, x: here - 4.5, y: MID - 4.5, width: 9, height: 9, rx: 1.5 }));
  else if (n.kids.length) svg.appendChild(s(doc, "circle", { class: "selfp-od-mark is-chance", cx: here, cy: MID, r: 4.5 }));
  else svg.appendChild(s(doc, "path", { class: "selfp-od-mark is-end", d: `M${here - 3} ${MID - 4.5}L${here + 4} ${MID}L${here - 3} ${MID + 4.5}Z` }));
  return svg;
}

export function drawOdds(doc: Document, element: Element, o: Odds): void {
  element.textContent = "";
  if (o.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, o.title));
  const money = (v: number) => sayMoney(v, o.pre, o.compact, o.plus);
  const rows: OddsNode[] = [];
  const walk = (n: OddsNode) => { rows.push(n); n.kids.forEach(walk); };
  o.choices.forEach(walk);
  const cells = railOf(rows);
  const width = PAD * 2 + Math.max(0, ...rows.map((r) => r.depth)) * STEP;
  const list = h(doc, "div", { class: "selfp-od-list", role: "list", "aria-label": o.title || `${o.choices.length} choices and what may follow each`, style: `grid-template-columns:${width}px minmax(0,1fr) auto auto auto` });
  list.appendChild(h(doc, "div", { class: "selfp-od-head", "aria-hidden": "true" }, h(doc, "span"), h(doc, "span"), h(doc, "span", undefined, "Chance"), h(doc, "span", undefined, "Payoff"), h(doc, "span", undefined, "On average")));
  rows.forEach((n, i) => {
    const best = n.depth === 0 && o.best.includes(o.choices.indexOf(n));
    const showWorth = n.depth === 0 || n.kids.length > 0;
    const said = [n.name, n.depth ? `${pct(n.chance)} chance` : "", n.paySaid && `payoff ${n.paySaid}`, showWorth ? `worth ${money(n.worth)} on average` : "", best ? "the best" : "", n.note].filter(Boolean).join(", ");
    const row = h(doc, "div", { class: `selfp-od-row${n.depth === 0 ? " is-choice" : ""}${best ? " is-best" : ""}${n.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": said, "data-depth": n.depth });
    // The name starts just after its own mark, reaching back over the rail's empty part.
    const name = h(doc, "span", { class: "selfp-od-name", "aria-hidden": "true", style: `margin-left:calc(${PAD + n.depth * STEP + 10 - width}px - var(--od-gap))` }, n.name);
    if (best) name.appendChild(h(doc, "span", { class: "selfp-od-best" }, "best"));
    if (n.note) name.appendChild(h(doc, "span", { class: "selfp-od-note" }, n.note));
    row.append(
      h(doc, "span", { class: "selfp-od-railbox", "aria-hidden": "true" }, rail(doc, n, cells[i] as RailCell, width, best)),
      name,
      h(doc, "span", { class: `selfp-od-num is-chance${n.depth && !n.chanceSaid ? " is-rest" : ""}`, "aria-hidden": "true" }, n.depth ? (n.chanceSaid && /in/.test(n.chanceSaid) ? n.chanceSaid : pct(n.chance)) : ""),
      h(doc, "span", { class: "selfp-od-num is-pay", "aria-hidden": "true" }, n.paySaid),
      h(doc, "span", { class: "selfp-od-num is-worth", "aria-hidden": "true" }, showWorth ? money(n.worth) : ""),
    );
    list.appendChild(row);
  });
  element.appendChild(list);
  const winners = o.best.map((i) => o.choices[i] as OddsNode);
  if (winners.length || o.choices.length === 1 || o.verdict) {
    const p = h(doc, "p", { class: "selfp-od-verdict" });
    const first = winners[0] ?? (o.choices[0] as OddsNode);
    const others = o.choices.filter((c) => !winners.includes(c));
    if (winners.length > 1) p.append(h(doc, "b", undefined, winners.map((w) => w.name).join(" and ")), ` are worth the same on average: ${money(first.worth)}.`);
    else if (winners.length) p.append(h(doc, "b", undefined, first.name), ` is worth most on average: ${money(first.worth)}${others.length === 1 ? `, against ${money((others[0] as OddsNode).worth)} for ${(others[0] as OddsNode).name}` : ""}.`);
    else if (o.choices.length === 1) p.append(`On average, `, h(doc, "b", undefined, first.name), ` is worth ${money(first.worth)}.`);
    if (o.verdict) p.appendChild(h(doc, "span", { class: "selfp-od-own" }, o.verdict));
    element.appendChild(p);
  }
  if (o.problems.length) {
    const first = o.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${o.problems.length > 1 ? ` (${o.problems.length - 1} more)` : ""}`));
  }
}

export function createOddsClient(): ClientPlugin {
  return {
    name: "odds",
    hydrate(element) {
      const o = parseOdds(sourceOf(element));
      // No chance and no payoff anywhere: this is not a tree of odds, and the text stays as it was written.
      const some = (n: OddsNode): boolean => n.chanceSaid !== "" || n.pay !== null || n.kids.some(some);
      if (!o.choices.some(some)) return;
      const doc = prepare(element, "odds");
      element.setAttribute("contenteditable", "false");
      drawOdds(doc, element, o);
    },
  };
}
