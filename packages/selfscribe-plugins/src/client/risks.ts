/**
 * `risks`: a risk register with its heat map. How likely each risk is, how bad it would be,
 * what is being done about it and who owns it.
 *
 *   ```risks
 *   # Risks to the bridge works
 *   Flooding in March: likely, severe | pumps on site from February | Ana
 *   Steel arrives late: possible, major -> unlikely, major | second supplier agreed | Ben
 *   Crane failure: rare, severe | weekly inspection
 *   Complaints about the road closure: likely, minor
 *   ```
 *
 * Each line is `Risk: likelihood, impact | what is being done | owner`. Likelihood is rare,
 * unlikely, possible, likely or almost certain; impact is negligible, minor, moderate, major or
 * severe; low, medium and high work for either, and so do the numbers 1 to 5. `-> likelihood,
 * impact` after the first pair is where the risk stands after the work. The score is
 * likelihood times impact, and its band (low, medium, high, extreme) colours the grid.
 *
 * Above: a five by five grid, likelihood up and impact across, a numbered dot for each risk and
 * a thin arrow from where a risk was to where it is now. Below: the register, highest score
 * first, unless a line says `as written`. A line that says `3 by 3` uses a three-step grid.
 * `>` before a risk lights it in both. A `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: a list of risks, each with its rating.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export type RiskBand = "low" | "medium" | "high" | "extreme";
/** `l` likelihood and `i` impact, each from 1 to the grid's size. */
export interface RiskPoint { l: number; i: number; score: number; band: RiskBand }
/** `num` is its number in the register and on the grid; `now` is where it stands after the work, and `was` where it stood before, when a second rating is given. */
export interface Risk { num: number; name: string; now: RiskPoint; was: RiskPoint | null; action: string; owner: string; lit: boolean; line: number }
export interface Risks { title: string; size: 3 | 5; asWritten: boolean; risks: Risk[]; problems: { line: number; message: string }[] }

const LIKELY: Record<string, number> = { rare: 1, remote: 1, "very unlikely": 1, "highly unlikely": 1, unlikely: 2, improbable: 2, possible: 3, even: 3, likely: 4, probable: 4, "very likely": 5, "highly likely": 5, "almost certain": 5, certain: 5, expected: 5 };
const IMPACT: Record<string, number> = { negligible: 1, insignificant: 1, trivial: 1, minor: 2, small: 2, significant: 3, major: 4, serious: 4, severe: 5, catastrophic: 5, critical: 5 };
const BOTH: Record<string, number> = { "very low": 1, low: 1, medium: 3, med: 3, mid: 3, moderate: 3, high: 5, "very high": 5 };
const FIVE_TO_THREE = [0, 1, 1, 2, 3, 3];
const WORDS = ["rare, unlikely, possible, likely or almost certain", "negligible, minor, moderate, major or severe"];
const AXES = ["likelihood", "impact"];
export const LABELS: Record<3 | 5, [string[], string[]]> = {
  5: [["Rare", "Unlikely", "Possible", "Likely", "Almost certain"], ["Negligible", "Minor", "Moderate", "Major", "Severe"]],
  3: [["Unlikely", "Possible", "Likely"], ["Minor", "Moderate", "Major"]],
};
const BANDS: RiskBand[] = ["low", "medium", "high", "extreme"];
const TOPS: Record<3 | 5, number[]> = { 5: [4, 9, 16], 3: [2, 4, 6] };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function pointOf(l: number, i: number, size: 3 | 5): RiskPoint {
  const score = l * i;
  const k = (TOPS[size] as number[]).findIndex((t) => score <= t);
  return { l, i, score, band: BANDS[k < 0 ? 3 : k] as RiskBand };
}

/** A word or number on one axis as a step from 1, or null. */
export function stepOf(word: string, axis: 0 | 1, size: 3 | 5): number | null {
  const w = word.toLowerCase().replace(/\s+/g, " ").trim();
  if (/^\d+$/.test(w)) return Number(w) >= 1 && Number(w) <= size ? Number(w) : null;
  const five = BOTH[w] ?? (axis ? IMPACT : LIKELY)[w];
  return five === undefined ? null : size === 5 ? five : (FIVE_TO_THREE[five] as number);
}

function readPair(text: string, size: 3 | 5): RiskPoint | string {
  const parts = text.split(/\s*[,;/×]\s*|\s+(?:x|by|and)\s+/i).filter(Boolean);
  if (parts.length !== 2) return `give how likely and how bad, two words with a comma between, as  likely, severe  ("${text}" is not that)`;
  const [a = "", b = ""] = parts;
  let l = stepOf(a, 0, size);
  let i = stepOf(b, 1, size);
  // Written the other way round (`severe, likely`): read it as meant.
  if ((l === null || i === null) && stepOf(b, 0, size) !== null && stepOf(a, 1, size) !== null) [l, i] = [stepOf(b, 0, size), stepOf(a, 1, size)];
  const bad = l === null ? 0 : i === null ? 1 : -1;
  if (bad >= 0) return `"${bad ? b : a}" is not on the ${AXES[bad]} scale: write ${WORDS[bad]}, or a number from 1 to ${size}`;
  return pointOf(l as number, i as number, size);
}

export function parseRisks(source: string): Risks {
  const out: Risks = { title: "", size: 5, asWritten: false, risks: [], problems: [] };
  const lines = linesOf(source).filter(({ text }) => {
    const t = text.trim().toLowerCase();
    if (/^as written$/.test(t)) out.asWritten = true;
    else if (/^([35])\s*(?:by|x|×)\s*\1$/.test(t)) out.size = t.startsWith("3") ? 3 : 5;
    else return true;
    return false;
  });
  for (const { text, line } of lines) {
    const t = text.trim();
    const title = titleOf(t);
    if (title !== null && !out.title && !out.risks.length) {
      out.title = title;
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [head = "", action = "", ...owner] = (lit ? t.replace(/^>\s+/, "") : t).split(/\s*\|\s*/);
    // The name ends at the first colon that a rating follows, so a name may hold a colon too.
    let error = "";
    let found: Risk | null = null;
    for (let k = head.indexOf(":"); k >= 0 && !found; k = head.indexOf(":", k + 1)) {
      const name = head.slice(0, k).trim();
      const pairs = head.slice(k + 1).trim().split(/\s*(?:->|→)\s*/);
      if (!name || !pairs[0]) continue;
      const read = pairs.map((p) => readPair(p, out.size));
      const wrong = pairs.length > 2 ? "write one arrow at most, from before the work to after it" : read.find((r): r is string => typeof r === "string");
      if (wrong) error ||= wrong;
      else {
        const [first, second] = read as RiskPoint[];
        found = { num: 0, name, now: second ?? (first as RiskPoint), was: second ? (first as RiskPoint) : null, action, owner: owner.join(" | "), lit, line };
      }
    }
    if (found) out.risks.push(found);
    else out.problems.push({ line, message: error || `write a risk as  Risk: likelihood, impact | what is being done | owner  ("${t}" has no rating after a colon)` });
  }
  if (!out.asWritten) out.risks.sort((a, b) => b.now.score - a.now.score || (b.was?.score ?? b.now.score) - (a.was?.score ?? a.now.score) || a.line - b.line);
  out.risks.forEach((r, k) => (r.num = k + 1));
  return out;
}

const G = 3, X0 = 72, Y0 = 6;
const sideOf = (size: 3 | 5) => (size === 5 ? 56 : 90);
/** The top left corner of the cell for likelihood `l` and impact `i`, and its side. */
export function cellAt(size: 3 | 5, l: number, i: number): { x: number; y: number; c: number } {
  const c = sideOf(size);
  return { x: X0 + (i - 1) * (c + G), y: Y0 + (size - l) * (c + G), c };
}

export interface RiskDot { num: number; x: number; y: number; r: number; ghost: boolean }
/** Every dot on the grid: where each risk is now, and a ghost where a moved one was. Dots in one cell sit side by side. */
export function placeDots(r: Risks): RiskDot[] {
  const cells = new Map<string, { num: number; ghost: boolean }[]>();
  const put = (p: RiskPoint, num: number, ghost: boolean) => cells.set(`${p.l},${p.i}`, [...(cells.get(`${p.l},${p.i}`) ?? []), { num, ghost }]);
  for (const k of r.risks) put(k.now, k.num, false);
  for (const k of r.risks) if (k.was && (k.was.l !== k.now.l || k.was.i !== k.now.i)) put(k.was, k.num, true);
  const out: RiskDot[] = [];
  for (const [key, list] of cells) {
    const [l, i] = key.split(",").map(Number) as [number, number];
    const { x, y, c } = cellAt(r.size, l, i);
    const n = list.length;
    const cols = n <= 3 ? n : Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    const step = Math.min(19, (c - 4) / Math.max(cols, rows));
    list.forEach((d, j) => {
      const row = Math.floor(j / cols);
      const inRow = Math.min(cols, n - row * cols);
      out.push({ ...d, r: Math.min(8, step * 0.45), x: x + c / 2 + (j - row * cols - (inRow - 1) / 2) * step, y: y + c / 2 + (row - (rows - 1) / 2) * step });
    });
  }
  return out;
}

const said = (p: RiskPoint, size: 3 | 5) => `${(LABELS[size][0][p.l - 1] ?? "").toLowerCase()} and ${(LABELS[size][1][p.i - 1] ?? "").toLowerCase()}, ${p.band} ${p.score}`;

function drawMap(doc: Document, r: Risks): SVGElement {
  const n = r.size;
  const c = sideOf(n);
  const side = n * c + (n - 1) * G;
  const svg = s(doc, "svg", { class: `selfp-rk-map${r.risks.some((k) => k.lit) ? " has-lit" : ""}`, viewBox: `0 0 ${X0 + side + 4} ${Y0 + side + 38}`, role: "group", "aria-label": `Heat map of ${r.risks.length} ${r.risks.length === 1 ? "risk" : "risks"}, likelihood up and impact across` });
  const back = s(doc, "g", { "aria-hidden": "true" });
  for (let l = 1; l <= n; l++)
    for (let i = 1; i <= n; i++) {
      const { x, y } = cellAt(n, l, i);
      back.appendChild(s(doc, "rect", { class: `selfp-rk-cell is-${pointOf(l, i, n).band}`, x, y, width: c, height: c, rx: 5 }));
    }
  const [ups, acrosses] = LABELS[n];
  ups.forEach((w, k) => {
    const y = cellAt(n, k + 1, 1).y + c / 2;
    const parts = w.length > 8 ? w.split(" ") : [w];
    const t = s(doc, "text", { class: "selfp-rk-axis", x: X0 - 7, y: y + 4 - (parts.length - 1) * 6.5, "text-anchor": "end" });
    parts.forEach((p, j) => t.appendChild(s(doc, "tspan", { x: X0 - 7, dy: j ? 13 : undefined }, p)));
    back.appendChild(t);
  });
  acrosses.forEach((w, k) => back.appendChild(s(doc, "text", { class: "selfp-rk-axis", x: cellAt(n, 1, k + 1).x + c / 2, y: Y0 + side + 15, "text-anchor": "middle" }, w)));
  back.appendChild(s(doc, "text", { class: "selfp-rk-axis is-name", x: 8, y: Y0 + side / 2, "text-anchor": "middle", transform: `rotate(-90 8 ${Y0 + side / 2})`, "dominant-baseline": "central" }, "Likelihood"));
  back.appendChild(s(doc, "text", { class: "selfp-rk-axis is-name", x: X0 + side / 2, y: Y0 + side + 33, "text-anchor": "middle" }, "Impact"));
  svg.appendChild(back);
  const dots = placeDots(r);
  const arrows = s(doc, "g", { class: "selfp-rk-arrows", "aria-hidden": "true" });
  for (const g of dots.filter((d) => d.ghost)) {
    const d = dots.find((o) => !o.ghost && o.num === g.num) as RiskDot;
    const len = Math.hypot(d.x - g.x, d.y - g.y);
    const [ux, uy] = [(d.x - g.x) / len, (d.y - g.y) / len];
    const [ex, ey] = [d.x - ux * (d.r + 2), d.y - uy * (d.r + 2)];
    const f = (v: number) => Number(v.toFixed(1));
    arrows.appendChild(s(doc, "line", { class: "selfp-rk-arrow", x1: f(g.x + ux * (g.r + 1.5)), y1: f(g.y + uy * (g.r + 1.5)), x2: f(ex - ux * 4), y2: f(ey - uy * 4) }));
    arrows.appendChild(s(doc, "path", { class: "selfp-rk-head", d: `M${f(ex)} ${f(ey)}L${f(ex - ux * 6 - uy * 3.5)} ${f(ey - uy * 6 + ux * 3.5)}L${f(ex - ux * 6 + uy * 3.5)} ${f(ey - uy * 6 - ux * 3.5)}Z` }));
  }
  svg.appendChild(arrows);
  for (const d of [...dots.filter((o) => o.ghost), ...dots.filter((o) => !o.ghost)]) {
    const k = r.risks[d.num - 1] as Risk;
    const g = d.ghost
      ? s(doc, "g", { class: "selfp-rk-ghost", "aria-hidden": "true" })
      : s(doc, "g", { class: `selfp-rk-dot${k.lit ? " is-lit" : ""}`, tabindex: "0", role: "img", "aria-label": `${k.num}, ${k.name}: ${said(k.now, n)}${k.was ? `, was ${said(k.was, n)}` : ""}` });
    g.appendChild(s(doc, "circle", { cx: Number(d.x.toFixed(1)), cy: Number(d.y.toFixed(1)), r: Number(d.r.toFixed(1)) }));
    g.appendChild(s(doc, "text", { x: Number(d.x.toFixed(1)), y: Number(d.y.toFixed(1)), "text-anchor": "middle", "dominant-baseline": "central", "font-size": Number((d.r * (d.num > 9 ? 1.1 : 1.3)).toFixed(1)) }, String(d.num)));
    svg.appendChild(g);
  }
  return svg;
}

export function drawRisks(doc: Document, element: Element, r: Risks): void {
  element.textContent = "";
  if (r.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, r.title));
  if (r.risks.length) {
    const top = h(doc, "div", { class: "selfp-rk-top" }, drawMap(doc, r));
    const key = h(doc, "ul", { class: "selfp-rk-key", "aria-label": "Risks in each band" });
    for (const band of [...BANDS].reverse()) {
      const count = r.risks.filter((k) => k.now.band === band).length;
      key.appendChild(h(doc, "li", { class: `is-${band}` }, h(doc, "i", { class: "selfp-rk-swatch", "aria-hidden": "true" }), `${cap(band)} `, h(doc, "b", undefined, String(count))));
    }
    if (r.risks.some((k) => k.was && (k.was.l !== k.now.l || k.was.i !== k.now.i))) key.appendChild(h(doc, "li", { class: "selfp-rk-moved" }, h(doc, "i", { class: "selfp-rk-ring", "aria-hidden": "true" }), "Where it was before the work"));
    top.appendChild(key);
    element.appendChild(top);
    const acts = r.risks.some((k) => k.action);
    const owners = r.risks.some((k) => k.owner);
    const cols = `2.2em minmax(9em,1.3fr) max-content${acts ? " minmax(9em,1.6fr)" : ""}${owners ? " minmax(4em,.55fr)" : ""}`;
    const reg = h(doc, "div", { class: `selfp-rk-reg${r.risks.some((k) => k.lit) ? " has-lit" : ""}`, role: "list", "aria-label": r.title || "Risk register", style: `--rk-cols:${cols}` });
    reg.appendChild(h(doc, "div", { class: "selfp-rk-head", "aria-hidden": "true" }, h(doc, "span"), h(doc, "span", undefined, "Risk"), h(doc, "span", undefined, "Rating"), acts ? h(doc, "span", undefined, "What is being done") : null, owners ? h(doc, "span", undefined, "Owner") : null));
    for (const k of r.risks) {
      const words = `${k.num}. ${k.name}: ${k.now.band}, score ${k.now.score}${k.was ? `, was ${k.was.band} ${k.was.score}` : ""}${k.action ? `. ${k.action}` : ""}${k.owner ? `. Owner: ${k.owner}` : ""}`;
      const row = h(doc, "div", { class: `selfp-rk-row${k.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": words });
      const rate = h(doc, "span", { class: "selfp-rk-rate", "aria-hidden": "true" }, h(doc, "span", { class: `selfp-rk-pill is-${k.now.band}` }, `${cap(k.now.band)} ${k.now.score}`));
      if (k.was) rate.appendChild(h(doc, "span", { class: "selfp-rk-was" }, `from ${k.was.band} ${k.was.score}`));
      row.append(h(doc, "span", { class: "selfp-rk-num", "aria-hidden": "true" }, String(k.num)), h(doc, "span", { class: "selfp-rk-name", "aria-hidden": "true" }, k.name), rate);
      if (acts) row.appendChild(h(doc, "span", { class: "selfp-rk-act", "aria-hidden": "true" }, k.action));
      if (owners) row.appendChild(h(doc, "span", { class: "selfp-rk-owner", "aria-hidden": "true" }, k.owner ? h(doc, "span", { class: "selfp-rk-who" }, "Owner ") : null, k.owner));
      reg.appendChild(row);
    }
    element.appendChild(reg);
  }
  if (r.problems.length) {
    const first = r.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${r.problems.length > 1 ? ` (${r.problems.length - 1} more)` : ""}`));
  }
}

export function createRisksClient(): ClientPlugin {
  return {
    name: "risks",
    hydrate(element) {
      const r = parseRisks(sourceOf(element));
      // No risk could be placed: this is not a register, and the text stays as it was written.
      if (r.risks.length === 0) return;
      const doc = prepare(element, "risks");
      element.setAttribute("contenteditable", "false");
      drawRisks(doc, element, r);
    },
  };
}
