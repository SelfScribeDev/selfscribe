/**
 * `quadrant`: things placed on two axes, with the four corners named. Effort against impact,
 * urgent against important, likelihood against harm.
 *
 *   ```quadrant
 *   # What to build next
 *   across: Effort | low | high
 *   up: Impact | low | high
 *   corners: Quick wins | Big bets | Fill-ins | Money pits
 *   Dark mode: 2, 8
 *   Offline sync: 9, 9
 *   > New onboarding: 4, 7
 *   ```
 *
 * Each thing is `Name: across, up`, from 0 to 10 (or 0 to 100 when a number in the block is
 * over 10), as percentages (`30%, 80%`) or as the words `low`, `mid` and `high`. A trailing
 * ` | note` is said to a screen reader. `across:` and `up:` name an axis and its two ends
 * (`Effort | low | high`, or only `Effort`, or only `low | high`); `corners:` names the four
 * quarters reading top left, top right, bottom left, bottom right. All three are optional.
 * `>` before a name lights it. A `# Title` line first is a caption.
 *
 * A label sits right of its dot in the left half and left of it in the right half, and moves
 * down or up a line (with a thin leader back to its dot) when another label, dot or corner name
 * is in the way. Things at nearly the same place are spread round that place in a small ring.
 *
 * Without the plugin the block is its own text: a list of things and where they stand.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export interface QuadrantAxis { name: string; low: string; high: string }
/** `x` and `y` are where it stands, each from 0 to 1; `said` is how they were written. */
export interface QuadrantThing { name: string; x: number; y: number; said: [string, string]; note: string; lit: boolean; line: number }
export interface Quadrant {
  title: string;
  across: QuadrantAxis;
  up: QuadrantAxis;
  /** Top left, top right, bottom left, bottom right; "" where unnamed. */
  corners: string[];
  things: QuadrantThing[];
  problems: { line: number; message: string }[];
}

type Raw = { n: number; pct: boolean; word: boolean };
const WORDS: Record<string, number> = { low: 0.2, mid: 0.5, middle: 0.5, medium: 0.5, high: 0.8 };
const bars = (t: string): string[] => t.split(/\s*\|\s*/).map((c) => c.trim());

function readPart(tok: string): Raw | null {
  const w = WORDS[tok.toLowerCase()];
  if (w !== undefined) return { n: w, pct: false, word: true };
  const m = /^(-?\d+(?:\.\d+)?)(%?)$/.exec(tok);
  return m ? { n: Number(m[1]), pct: m[2] === "%", word: false } : null;
}

function axisOf(cells: string[]): QuadrantAxis {
  if (cells.length === 1) return { name: cells[0] as string, low: "", high: "" };
  if (cells.length === 2) return { name: "", low: cells[0] as string, high: cells[1] as string };
  return { name: cells[0] ?? "", low: cells[1] ?? "", high: cells[2] ?? "" };
}

export function parseQuadrant(source: string): Quadrant {
  const none = (): QuadrantAxis => ({ name: "", low: "", high: "" });
  const out: Quadrant = { title: "", across: none(), up: none(), corners: ["", "", "", ""], things: [], problems: [] };
  const raws: [Raw, Raw][] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = titleOf(t);
    if (title !== null && !out.title && !out.things.length) {
      out.title = title;
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s*(.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    if (!m) {
      out.problems.push({ line, message: `write each thing as  Name: across, up  ("${t}" has no colon)` });
      continue;
    }
    const name = m[1] as string;
    const [pos = "", ...note] = bars(m[2] as string);
    const toks = pos.split(/\s*[,;/]\s*|\s+/).filter(Boolean);
    const [a, b] = toks.length === 2 ? toks.map(readPart) : [null, null];
    if (a && b) {
      out.things.push({ name, x: 0, y: 0, said: [toks[0] as string, toks[1] as string], note: note.join(" | "), lit, line });
      raws.push([a, b]);
      continue;
    }
    const key = name.toLowerCase();
    const cells = bars(m[2] as string).filter(Boolean);
    if (!lit && /^(across|x|x axis)$/.test(key)) out.across = axisOf(cells);
    else if (!lit && /^(up|y|y axis)$/.test(key)) out.up = axisOf(cells);
    else if (!lit && /^(corners|quarters|quadrants)$/.test(key)) {
      if (cells.length > 4) out.problems.push({ line, message: `corners takes four names, top left | top right | bottom left | bottom right, and this line has ${cells.length}` });
      out.corners = [0, 1, 2, 3].map((i) => (cells[i] === "-" ? "" : cells[i] ?? ""));
    } else out.problems.push({ line, message: `write where "${name}" stands as two numbers from 0 to 10, across then up, as  ${name}: 3, 7  ("${m[2]}" is not that)` });
  }
  // Plain numbers run 0 to 10, or 0 to 100 when one of them is over 10.
  const plain = raws.flat().filter((r) => !r.pct && !r.word).map((r) => r.n);
  const top = plain.length && Math.max(...plain) > 10 && Math.max(...plain) <= 100 ? 100 : 10;
  const at = (r: Raw) => (r.word ? r.n : r.n / (r.pct ? 100 : top));
  out.things.forEach((th, i) => {
    const [x, y] = (raws[i] as [Raw, Raw]).map(at) as [number, number];
    if (x < 0 || x > 1 || y < 0 || y > 1) out.problems.push({ line: th.line, message: `"${th.name}" at ${th.said.join(", ")} is off the plot, which runs 0 to ${top} (or 0% to 100%), so it is drawn at the edge` });
    th.x = Math.min(1, Math.max(0, x));
    th.y = Math.min(1, Math.max(0, y));
  });
  out.problems.sort((p, q) => p.line - q.line);
  return out;
}

/** Which quarter a thing stands in: 0 top left, 1 top right, 2 bottom left, 3 bottom right. */
export const quarterOf = (t: { x: number; y: number }): number => (t.y >= 0.5 ? 0 : 2) + (t.x >= 0.5 ? 1 : 0);

export function wrapLabel(name: string, max = 20): string[] {
  if (name.length <= max) return [name];
  const words = name.split(/\s+/);
  let first = words.shift() as string;
  if (first.length > max) {
    words.unshift(first.slice(max));
    first = first.slice(0, max);
  } else while (words.length && first.length + 1 + (words[0] as string).length <= max) first += ` ${words.shift()}`;
  const rest = words.join(" ");
  return rest ? [first, rest.length > max ? `${rest.slice(0, max - 1).trimEnd()}…` : rest] : [first];
}

type Box = { x: number; y: number; w: number; h: number };
export interface QuadrantPlace { cx: number; cy: number; tx: number; ty: number; anchor: "start" | "end"; lines: string[]; box: Box; lead: boolean }
export interface QuadrantLayout { w: number; h: number; x0: number; y0: number; rows: [number, number]; places: QuadrantPlace[]; corners: { x: number; y: number; anchor: string; lines: string[] }[] }

/** The plot's side, the dots' inset from its edge, label size, line height, label gap and small text size. */
const P = 360, PAD = 12, FS = 13, LH = 15, GAP = 9, SM = 12;
const wide = (text: string, size: number) => 0.56 * size * text.length;
const cut = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

function rowsOf(a: QuadrantAxis): number {
  if (!a.name && !a.low && !a.high) return 0;
  if (!a.name || (!a.low && !a.high)) return 1;
  return wide(a.low, SM) + wide(a.high, SM) + wide(a.name, SM) + 36 > P ? 2 : 1;
}

/** Where every dot, label and corner name goes, in the SVG's own units. */
export function layoutQuadrant(q: Quadrant): QuadrantLayout {
  const rows: [number, number] = [rowsOf(q.across), rowsOf(q.up)];
  const x0 = rows[1] ? 8 + rows[1] * 16 : 8;
  const y0 = 8;
  const corners = q.corners.map((c, i) => {
    const lines = c ? wrapLabel(c, 22) : [];
    const right = i % 2 === 1;
    const y = i < 2 ? y0 + 20 : y0 + P - 10 - (lines.length - 1) * 14;
    return { x: right ? x0 + P - 10 : x0 + 10, y, anchor: right ? "end" : "start", lines };
  });
  const cornerBox = (c: (typeof corners)[number], w = Math.max(...c.lines.map((l) => wide(l, SM)))) => ({ x: c.anchor === "end" ? c.x - w : c.x, y: c.y - 11, w, h: c.lines.length * 14 });
  const obstacles: Box[] = corners.filter((c) => c.lines.length).map((c) => cornerBox(c));
  // Dots at nearly the same place are spread round it in a small ring.
  const span = P - 2 * PAD;
  const first = q.things.map((t) => ({ x: x0 + PAD + t.x * span, y: y0 + PAD + (1 - t.y) * span }));
  const dots = first.map((p) => ({ ...p }));
  const taken = new Set<number>();
  first.forEach((p, i) => {
    if (taken.has(i)) return;
    const pt = (j: number) => first[j] as { x: number; y: number };
    const group = first.map((_, j) => j).filter((j) => !taken.has(j) && Math.hypot(pt(j).x - p.x, pt(j).y - p.y) < 10);
    for (const j of group) taken.add(j);
    if (group.length < 2) return;
    const mx = group.reduce((sum, j) => sum + pt(j).x, 0) / group.length;
    const my = group.reduce((sum, j) => sum + pt(j).y, 0) / group.length;
    const r = group.length === 2 ? 6 : 6 + group.length;
    group.forEach((j, k) => {
      const a = Math.PI + (2 * Math.PI * k) / group.length;
      dots[j] = { x: Math.min(x0 + P - 4, Math.max(x0 + 4, mx + r * Math.cos(a))), y: Math.min(y0 + P - 4, Math.max(y0 + 4, my + r * Math.sin(a))) };
    });
  });
  const dotBoxes = dots.map((d) => ({ x: d.x - 7, y: d.y - 7, w: 14, h: 14 }));
  const places: QuadrantPlace[] = new Array(q.things.length);
  // Lit things choose their places first.
  const order = q.things.map((_, i) => i).sort((a, b) => Number(q.things[b]?.lit) - Number(q.things[a]?.lit) || a - b);
  for (const i of order) {
    const d = dots[i] as { x: number; y: number };
    const lines = wrapLabel((q.things[i] as QuadrantThing).name);
    const w = Math.max(...lines.map((l) => wide(l, FS)));
    const hgt = lines.length * LH;
    const pref = d.x > x0 + P / 2 ? -1 : 1;
    let best: { box: Box; side: number; score: number } | null = null;
    search: for (const side of [pref, -pref]) {
      for (const dy of [0, LH, -LH, 2 * LH, -2 * LH, 3 * LH, -3 * LH]) {
        const bx = side > 0 ? d.x + GAP : d.x - GAP - w;
        if (bx < x0 + 3 || bx + w > x0 + P - 3) continue;
        const box = { x: bx, y: Math.min(Math.max(d.y + dy - hgt / 2, y0 + 3), y0 + P - 3 - hgt), w, h: hgt };
        const score = obstacles.reduce((sum, o) => sum + overlap(box, o), 0) + dotBoxes.reduce((sum, o, j) => sum + (j === i ? 0 : overlap(box, o)), 0);
        if (!best || score < best.score) best = { box, side, score };
        if (score === 0) break search;
      }
    }
    const pick = best ?? { box: { x: pref > 0 ? d.x + GAP : d.x - GAP - w, y: d.y - hgt / 2, w, h: hgt }, side: pref, score: 0 };
    obstacles.push(pick.box);
    const lead = Math.abs(pick.box.y + hgt / 2 - d.y) > LH / 2;
    places[i] = { cx: d.x, cy: d.y, tx: pick.side > 0 ? pick.box.x : pick.box.x + w, ty: pick.box.y + 11.5, anchor: pick.side > 0 ? "start" : "end", lines, box: pick.box, lead };
  }
  return { w: x0 + P + 8, h: y0 + P + (rows[0] ? rows[0] * 16 + 8 : 8), x0, y0, rows, places, corners };
}

function axisTexts(doc: Document, a: QuadrantAxis, rows: number, at: (row: number, where: "low" | "mid" | "high") => [number, number], turn: boolean): SVGElement[] {
  const out: SVGElement[] = [];
  const text = (t: string, row: number, where: "low" | "mid" | "high", cls: string) => {
    const [x, y] = at(row, where);
    out.push(s(doc, "text", { class: cls, x, y, "text-anchor": where === "low" ? "start" : where === "high" ? "end" : "middle", transform: turn ? `rotate(-90 ${x} ${y})` : undefined }, cut(t, 48)));
  };
  if (a.low) text(a.low, 1, "low", "selfp-qd-axis");
  if (a.high) text(a.high, 1, "high", "selfp-qd-axis");
  if (a.name) text(a.low || a.high ? a.name : `${a.name} →`, rows, "mid", "selfp-qd-axis is-name");
  return out;
}

export function drawQuadrant(doc: Document, element: Element, q: Quadrant): void {
  element.textContent = "";
  if (q.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, q.title));
  if (q.things.length) {
    const L = layoutQuadrant(q);
    const { x0, y0 } = L;
    const axes = [q.across.name, q.up.name].filter(Boolean).join(" and ");
    const svg = s(doc, "svg", { class: `selfp-qd-svg${q.things.some((t) => t.lit) ? " has-lit" : ""}`, viewBox: `0 0 ${L.w} ${L.h}`, role: "group", "aria-label": `${q.title || "Things placed on two axes"}: ${q.things.length} things${axes ? ` on ${axes}` : ""}` });
    const back = s(doc, "g", { "aria-hidden": "true" });
    back.appendChild(s(doc, "rect", { class: "selfp-qd-plot", x: x0, y: y0, width: P, height: P, rx: 10 }));
    back.appendChild(s(doc, "path", { class: "selfp-qd-cross", d: `M${x0 + P / 2} ${y0}V${y0 + P}M${x0} ${y0 + P / 2}H${x0 + P}` }));
    for (const c of L.corners) {
      if (!c.lines.length) continue;
      const t = s(doc, "text", { class: "selfp-qd-corner", x: c.x, y: c.y, "text-anchor": c.anchor });
      c.lines.forEach((l, k) => t.appendChild(s(doc, "tspan", { x: c.x, dy: k ? 14 : undefined }, l)));
      back.appendChild(t);
    }
    const along = { low: x0, mid: x0 + P / 2, high: x0 + P };
    for (const el of axisTexts(doc, q.across, L.rows[0], (row, w) => [along[w], y0 + P + row * 16 + 2], false)) back.appendChild(el);
    const upward = { low: y0 + P, mid: y0 + P / 2, high: y0 };
    for (const el of axisTexts(doc, q.up, L.rows[1], (row, w) => [x0 - 7 - (row - 1) * 16, upward[w]], true)) back.appendChild(el);
    svg.appendChild(back);
    q.things.forEach((t, i) => {
      const p = L.places[i] as QuadrantPlace;
      const corner = q.corners[quarterOf(t)];
      const label = `${t.name}: ${q.across.name || "across"} ${t.said[0]}, ${q.up.name || "up"} ${t.said[1]}${corner ? `, in ${corner}` : ""}${t.note ? `. ${t.note}` : ""}`;
      const g = s(doc, "g", { class: `selfp-qd-thing${t.lit ? " is-lit" : ""}`, tabindex: "0", role: "img", "aria-label": label });
      if (p.lead) g.appendChild(s(doc, "line", { class: "selfp-qd-lead", x1: p.cx, y1: p.cy, x2: p.anchor === "start" ? p.tx - 2 : p.tx + 2, y2: p.box.y + p.box.h / 2 }));
      if (t.lit) g.appendChild(s(doc, "circle", { class: "selfp-qd-ring", cx: p.cx, cy: p.cy, r: 10 }));
      g.appendChild(s(doc, "circle", { class: "selfp-qd-dot", cx: p.cx, cy: p.cy, r: t.lit ? 6.5 : 5.5 }));
      const text = s(doc, "text", { class: "selfp-qd-label", x: p.tx, y: p.ty, "text-anchor": p.anchor });
      p.lines.forEach((l, k) => text.appendChild(s(doc, "tspan", { x: p.tx, dy: k ? LH : undefined }, l)));
      g.appendChild(text);
      svg.appendChild(g);
    });
    element.appendChild(svg);
  }
  if (q.problems.length) {
    const first = q.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${q.problems.length > 1 ? ` (${q.problems.length - 1} more)` : ""}`));
  }
}

export function createQuadrantClient(): ClientPlugin {
  return {
    name: "quadrant",
    hydrate(element) {
      const q = parseQuadrant(sourceOf(element));
      // Nothing placed: this is not a quadrant, and the text stays as it was written.
      if (q.things.length === 0) return;
      const doc = prepare(element, "quadrant");
      element.setAttribute("contenteditable", "false");
      drawQuadrant(doc, element, q);
    },
  };
}
