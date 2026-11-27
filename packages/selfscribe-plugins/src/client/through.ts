/**
 * `through`: where an amount comes from and where it goes, as bands as wide as the amount.
 *
 *   ```through
 *   # Where the month's money goes
 *   Salary -> Rent: 900
 *   Salary -> Food: 320
 *   Salary -> Savings: 300
 *   Freelance -> Savings: 400
 *   > Savings -> Holiday: 250
 *   ```
 *
 * Each line is `From -> To: amount` (`→` works too); `A -> B -> C: 2` sends the same amount
 * along each step. The same pair twice adds up. A thing with nothing coming in stands in the
 * first column; every other thing stands one column further on than the furthest thing that
 * feeds it. Each thing is a short upright bar as tall as what passes through it, with its name
 * and total beside it, and each flow is a band in its source's colour. Pointing at a thing or a
 * band lights it and its neighbours. `>` before a line lights that band, ` | ` adds a note that
 * is read out with it, a line `=> ` is a conclusion and a `# Title` line first is a caption. A
 * flow that runs back to where it started is left out and said in plain words.
 *
 * Without the plugin the block is its own text: a list of what goes where.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";
import { type AmountStyle, readAmount, sayAmount, styleOf } from "./waterfall.js";

/** A thing: what comes into it, what goes out, and the column it stands in. */
export interface ThroughNode { name: string; into: number; out: number; col: number }

/** A flow from one thing to another (indexes into `nodes`). */
export interface ThroughLink { from: number; to: number; value: number; lit: boolean; note: string; line: number }

export interface Through {
  title: string;
  nodes: ThroughNode[];
  links: ThroughLink[];
  style: AmountStyle;
  verdict: string;
  problems: { line: number; message: string }[];
}

const ARROW = /\s*(?:-+>|→)\s*/;

export function parseThrough(source: string): Through {
  const out: Through = { title: "", nodes: [], links: [], style: styleOf([]), verdict: "", problems: [] };
  const ids = new Map<string, number>();
  const seen: AmountStyle[] = [];
  const nodeOf = (name: string): number => {
    const key = name.toLowerCase();
    if (!ids.has(key)) ids.set(key, out.nodes.push({ name, into: 0, out: 0, col: 0 }) - 1);
    return ids.get(key) as number;
  };
  const idOf = (name: string): number => ids.get(name.toLowerCase()) ?? -1;
  const reaches = (a: number, b: number, seenAt = new Set<number>()): boolean =>
    a === b || (!seenAt.has(a) && (seenAt.add(a), out.links.some((l) => l.from === a && reaches(l.to, b, seenAt))));
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = out.nodes.length === 0 && !out.title ? titleOf(t) : null;
    const verdict = /^=>(\s|$)/.test(t);
    if (title !== null) out.title = title;
    if (verdict) out.verdict = t.replace(/^=>\s*/, "");
    if (title !== null || verdict) continue;
    const lit = /^>\s+/.test(t);
    const [main = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const m = /^(.*\S)\s*:\s*(\S.*)$/.exec(main);
    const ends = (m ? (m[1] as string) : main).split(ARROW).map((p) => p.trim());
    if (ends.length < 2 || ends.some((p) => !p)) {
      out.problems.push({ line, message: `write a flow as  From -> To: 300  ("${t}" has no arrow between two names)` });
      continue;
    }
    const amt = m ? readAmount(m[2] as string) : null;
    if (!m || !amt || amt.value <= 0) {
      out.problems.push({ line, message: !m ? `"${t}" has no amount: write it as  ${ends.join(" -> ")}: 300` : `a band carries an amount above nought, and "${m[2]}" is not one` });
      continue;
    }
    seen.push(amt);
    for (let k = 1; k < ends.length; k++) {
      const [x, y] = [ends[k - 1] as string, ends[k] as string];
      const wrong =
        x.toLowerCase() === y.toLowerCase() ? "goes nowhere: a flow needs two different ends"
        : idOf(x) >= 0 && idOf(y) >= 0 && reaches(idOf(y), idOf(x)) ? "runs back to where it started, and a loop cannot be drawn as a flow, so it is left out"
        : "";
      if (wrong) {
        out.problems.push({ line, message: `"${x} -> ${y}" ${wrong}` });
        continue;
      }
      const [a, b] = [nodeOf(x), nodeOf(y)];
      const same = out.links.find((l) => l.from === a && l.to === b);
      if (same) Object.assign(same, { value: Number((same.value + amt.value).toPrecision(12)), lit: same.lit || lit });
      else out.links.push({ from: a, to: b, value: amt.value, lit, note: note.join(" | "), line });
    }
  }
  out.style = styleOf(seen);
  for (const l of out.links) {
    (out.nodes[l.from] as ThroughNode).out += l.value;
    (out.nodes[l.to] as ThroughNode).into += l.value;
  }
  // One column further on than the furthest thing that feeds it (there are no loops left).
  const memo = new Map<number, number>();
  const col = (i: number): number => {
    if (!memo.has(i)) memo.set(i, Math.max(0, ...out.links.filter((l) => l.to === i).map((l) => col(l.from) + 1)));
    return memo.get(i) as number;
  };
  out.nodes.forEach((n, i) => (n.col = col(i)));
  return out;
}

/** Where a thing stands in the drawing: its bar, its name in at most two lines, its total, and the side they sit on. */
export interface ThroughPlace { x: number; y: number; h: number; lines: string[]; said: string; side: "left" | "right" }

/** The drawing's size, a place for each thing, and a band's outline for each flow. */
export interface ThroughLayout { width: number; height: number; nodes: ThroughPlace[]; bands: string[] }

const NODE_W = 10;
const GAP = 7;
const PAD = 16;
const EDGE = 26;

/** A name in lines of at most `max` characters, two lines at most. */
export function wrapName(name: string, max = 22): string[] {
  if (name.length <= max) return [name];
  const words = name.split(/\s+/);
  let first = words.shift() ?? "";
  while (words.length && `${first} ${words[0]}`.length <= max) first += ` ${words.shift()}`;
  let rest = words.join(" ");
  if (first.length > max) {
    rest = `${first.slice(max - 1)}${rest ? ` ${rest}` : ""}`;
    first = `${first.slice(0, max - 1)}-`;
  }
  return [first, rest.length > max ? `${rest.slice(0, max - 1)}…` : rest];
}

export function layoutThrough(t: Through): ThroughLayout {
  const cols = Math.max(0, ...t.nodes.map((n) => n.col)) + 1;
  const byCol: number[][] = Array.from({ length: cols }, () => []);
  t.nodes.forEach((n, i) => byCol[n.col]?.push(i));
  const size = (i: number) => Math.max((t.nodes[i] as ThroughNode).into, (t.nodes[i] as ThroughNode).out);
  const most = Math.max(...byCol.map((c) => c.length));
  const room = Math.min(400, Math.max(200, 150 + 30 * most));
  const k = Math.min(...byCol.filter((c) => c.length).map((c) => (room - PAD * (c.length - 1)) / (c.reduce((a, i) => a + size(i), 0) || 1)));
  const places: ThroughPlace[] = t.nodes.map((n, i) => {
    const said = n.into && n.out && Math.abs(n.into - n.out) > 1e-9 ? `${sayAmount(n.into, t.style)} in, ${sayAmount(n.out, t.style)} out` : sayAmount(size(i), t.style);
    return { x: 0, y: 0, h: Math.max(2, size(i) * k), lines: wrapName(n.name), said, side: n.col === 0 && cols > 1 ? "left" : "right" };
  });
  const labH = (p: ThroughPlace) => p.lines.length * 15 + 13;
  const labW = (p: ThroughPlace) => Math.max(...p.lines.map((l) => l.length * 7.4), p.said.length * 6.5);
  // Each column top to bottom: the first as written, the rest by where what feeds them stands.
  const mid: number[] = t.nodes.map(() => 0);
  const heights: number[] = [];
  byCol.forEach((ids, c) => {
    if (c > 0) {
      const bary = (i: number) => {
        const ins = t.links.filter((l) => l.to === i);
        return ins.reduce((a, l) => a + (mid[l.from] as number) * l.value, 0) / (ins.reduce((a, l) => a + l.value, 0) || 1);
      };
      // Within half a unit counts as level, and level keeps the written order.
      ids.sort((a, b) => (Math.abs(bary(a) - bary(b)) > 0.5 ? bary(a) - bary(b) : a - b));
    }
    let cursor = 0;
    let prev: ThroughPlace | null = null;
    for (const i of ids) {
      const p = places[i] as ThroughPlace;
      p.y = prev ? Math.max(cursor, prev.y + prev.h / 2 + (labH(prev) + labH(p)) / 2 + 4 - p.h / 2) : 0;
      cursor = p.y + p.h + PAD;
      prev = p;
    }
    heights[c] = cursor - PAD;
    for (const i of ids) mid[i] = (places[i] as ThroughPlace).y + (places[i] as ThroughPlace).h / 2 - (heights[c] as number) / 2;
  });
  const tallest = Math.max(...heights);
  const widest = (ids: number[]) => Math.max(0, ...ids.map((i) => labW(places[i] as ThroughPlace)));
  const left = cols > 1 ? widest(byCol[0] as number[]) + GAP + 4 : 4;
  const right = widest(byCol[cols - 1] as number[]) + GAP + 4;
  const middle = widest(byCol.slice(1, -1).flat());
  let step = cols > 1 ? Math.min(280, Math.max(140, middle + GAP + 40)) : 0;
  if (cols > 1 && left + right + NODE_W + step * (cols - 1) < 520) step = (520 - left - right - NODE_W) / (cols - 1);
  byCol.forEach((ids, c) => {
    for (const i of ids) {
      const p = places[i] as ThroughPlace;
      p.x = Math.round(left + c * step);
      p.y = Math.round((p.y + EDGE + (tallest - (heights[c] as number)) / 2) * 10) / 10;
    }
  });
  // Bands leave a thing in the order of where they go, and arrive in the order of where they came from.
  const outAt = t.nodes.map(() => 0);
  const inAt = t.nodes.map(() => 0);
  const centre = (i: number) => (places[i] as ThroughPlace).y + (places[i] as ThroughPlace).h / 2;
  const byEnd = (end: "from" | "to") => t.links.map((_, j) => j).sort((a, b) => centre((t.links[a] as ThroughLink)[end]) - centre((t.links[b] as ThroughLink)[end]) || a - b);
  const r = (v: number) => Math.round(v * 10) / 10;
  const bands: string[] = t.links.map(() => "");
  const leave: number[] = t.links.map(() => 0);
  for (const j of byEnd("to")) {
    const l = t.links[j] as ThroughLink;
    leave[j] = outAt[l.from] as number;
    outAt[l.from] = (outAt[l.from] as number) + l.value * k;
  }
  for (const j of byEnd("from")) {
    const l = t.links[j] as ThroughLink;
    const th = Math.max(1, l.value * k);
    const y0 = (places[l.from] as ThroughPlace).y + (leave[j] as number);
    const y1 = (places[l.to] as ThroughPlace).y + (inAt[l.to] as number);
    inAt[l.to] = (inAt[l.to] as number) + l.value * k;
    const [x0, x1] = [(places[l.from] as ThroughPlace).x + NODE_W, (places[l.to] as ThroughPlace).x];
    const mx = r((x0 + x1) / 2);
    bands[j] = `M${x0} ${r(y0)}C${mx} ${r(y0)} ${mx} ${r(y1)} ${x1} ${r(y1)}L${x1} ${r(y1 + th)}C${mx} ${r(y1 + th)} ${mx} ${r(y0 + th)} ${x0} ${r(y0 + th)}Z`;
  }
  return { width: Math.ceil(left + NODE_W + step * (cols - 1) + right), height: Math.ceil(tallest + EDGE * 2), nodes: places, bands };
}

export function drawThrough(doc: Document, element: Element, t: Through): void {
  element.textContent = "";
  if (t.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, t.title));
  if (t.links.length) {
    const lay = layoutThrough(t);
    const say = (v: number) => sayAmount(v, t.style);
    const sources = t.nodes.filter((n) => n.col === 0).map((n) => n.name);
    const label = t.title || `Flows from ${sources.join(", ")}`;
    const svg = s(doc, "svg", { class: `selfp-thr-svg${t.links.some((l) => l.lit) ? " has-lit" : ""}`, viewBox: `0 0 ${lay.width} ${lay.height}`, role: "group", "aria-label": label, style: `max-width:${lay.width}px;min-width:${Math.round(lay.width * 0.85)}px` });
    const bandEls = t.links.map((l, j) => {
      const words = `${(t.nodes[l.from] as ThroughNode).name} to ${(t.nodes[l.to] as ThroughNode).name}: ${say(l.value)}${l.note ? `. ${l.note}` : ""}`;
      return svg.appendChild(s(doc, "path", { class: `selfp-thr-band${l.lit ? " is-lit" : ""}`, d: lay.bands[j], style: `--thr-c:${tone(l.from)}`, tabindex: "0", role: "img", "aria-label": words }, s(doc, "title", undefined, words)));
    });
    const nodeEls = t.nodes.map((n, i) => {
      const p = lay.nodes[i] as ThroughPlace;
      const to = t.links.filter((l) => l.from === i).map((l) => `${(t.nodes[l.to] as ThroughNode).name} ${say(l.value)}`);
      const from = t.links.filter((l) => l.to === i).map((l) => `${(t.nodes[l.from] as ThroughNode).name} ${say(l.value)}`);
      const words = [`${n.name}: ${p.said}`, from.length ? `from ${from.join(", ")}` : "", to.length ? `to ${to.join(", ")}` : ""].filter(Boolean).join("; ");
      const g = s(doc, "g", { class: "selfp-thr-node", style: `--thr-c:${tone(i)}`, tabindex: "0", role: "img", "aria-label": words });
      g.appendChild(s(doc, "rect", { class: "selfp-thr-bar", x: p.x, y: p.y, width: NODE_W, height: Math.round(p.h * 10) / 10, rx: 2 }));
      const tx = p.side === "left" ? p.x - GAP : p.x + NODE_W + GAP;
      const top = p.y + p.h / 2 - (p.lines.length * 15 + 13) / 2;
      const text = s(doc, "text", { class: "selfp-thr-label", x: tx, "text-anchor": p.side === "left" ? "end" : "start", "aria-hidden": "true" });
      p.lines.forEach((ln, k) => text.appendChild(s(doc, "tspan", { class: "selfp-thr-name", x: tx, y: Math.round(top + 12 + k * 15) }, ln)));
      text.appendChild(s(doc, "tspan", { class: "selfp-thr-total", x: tx, y: Math.round(top + p.lines.length * 15 + 10) }, p.said));
      g.appendChild(text);
      return svg.appendChild(g);
    });
    // Pointing at a thing lights its bands; pointing at a band lights it and its two ends.
    const hook = (el: Element, els: Element[]) => {
      for (const [ev, on] of [["mouseenter", true], ["mouseleave", false], ["focus", true], ["blur", false]] as const) {
        el.addEventListener(ev, () => {
          svg.classList.toggle("has-on", on);
          for (const x of els) x.classList.toggle("is-on", on);
        });
      }
    };
    nodeEls.forEach((g, i) => hook(g, [g, ...bandEls.filter((_, j) => (t.links[j] as ThroughLink).from === i || (t.links[j] as ThroughLink).to === i)]));
    bandEls.forEach((b, j) => hook(b, [b, nodeEls[(t.links[j] as ThroughLink).from] as Element, nodeEls[(t.links[j] as ThroughLink).to] as Element]));
    element.appendChild(h(doc, "div", { class: "selfp-thr-wrap" }, svg));
  }
  if (t.verdict) element.appendChild(h(doc, "p", { class: "selfp-thr-verdict" }, t.verdict));
  if (t.problems.length) {
    const p = t.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${t.problems.length > 1 ? ` (${t.problems.length - 1} more)` : ""}`));
  }
}

export function createThroughClient(): ClientPlugin {
  return {
    name: "through",
    hydrate(element) {
      const t = parseThrough(sourceOf(element));
      // No flow at all: this is not a flow, and the text stays as it was written.
      if (t.links.length === 0) return;
      const doc = prepare(element, "through");
      element.setAttribute("contenteditable", "false");
      drawThrough(doc, element, t);
    },
  };
}
