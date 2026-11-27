/**
 * `arc`: one smooth curve over named beats, for the shape of something that rises and falls.
 *
 *   ```arc
 *   # The shape of the story
 *   Ordinary world: 2
 *   The call: 4
 *   Trials: 6
 *   > The ordeal: 9 | the darkest hour
 *   The road back: 5
 *   Home, changed: 3
 *   ```
 *
 * Each line is `Beat: height`, any numbers at all: the lowest beat sits near the floor and the
 * highest near the top. The curve runs smoothly through a dot on every beat without overshooting
 * them, with a soft fill under it, and each beat is named under the line (on two staggered rows
 * when there are many, wrapping when a name is long). Pointing at a dot shows its number. `>`
 * before a name lights that beat, ` | ` adds a small note under its name, a line `=> ` is a
 * conclusion and a `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: a list of beats and how high each one goes.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf } from "./tones.js";
import { readAmount } from "./waterfall.js";

export interface ArcBeat {
  name: string;
  note: string;
  value: number;
  /** The height as written. */
  said: string;
  lit: boolean;
  line: number;
}

export interface Arc {
  title: string;
  beats: ArcBeat[];
  verdict: string;
  problems: { line: number; message: string }[];
}

export function parseArc(source: string): Arc {
  const out: Arc = { title: "", beats: [], verdict: "", problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (out.beats.length === 0 && !out.title) {
      const title = titleOf(t);
      if (title !== null) {
        out.title = title;
        continue;
      }
    }
    if (/^=>(\s|$)/.test(t)) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [main = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const m = /^(.*\S)\s*:\s*(\S.*)$/.exec(main.replace(/^[-*]\s+/, ""));
    const amt = m ? readAmount(m[2] as string) : null;
    if (!m || !amt) {
      out.problems.push({ line, message: m ? `"${m[2]}" is not a number: give each beat a height, such as 3 or 7.5` : `write a beat as  Beat: height  ("${t}" has no number after a colon)` });
      continue;
    }
    out.beats.push({ name: m[1] as string, note: note.join(" | "), value: amt.value, said: m[2] as string, lit, line });
  }
  return out;
}

/** The drawing is 1000 by 300 units, stretched to the box; the floor and the top keep some room. */
const VW = 1000;
const VH = 300;
const FLOOR = 30;
const TOP = 50;

/** Where each beat's dot stands, in drawing units: evenly along, and up by its share of the range. */
export function arcPoints(a: Arc): { x: number; y: number }[] {
  const vals = a.beats.map((b) => b.value);
  const lo = Math.min(...vals);
  const span = Math.max(...vals) - lo;
  const n = a.beats.length;
  const r = (v: number) => Math.round(v * 100) / 100;
  return a.beats.map((b, i) => ({ x: r(((i + 0.5) / n) * VW), y: r(VH - FLOOR - (span ? (b.value - lo) / span : 0.5) * (VH - FLOOR - TOP)) }));
}

/** A smooth curve through the points that never bends past them (monotone between each pair). */
export function arcPath(p: { x: number; y: number }[]): string {
  if (p.length < 2) return "";
  const r = (v: number) => Math.round(v * 100) / 100;
  const dx = p.slice(1).map((q, i) => q.x - (p[i] as { x: number }).x);
  const m = p.slice(1).map((q, i) => (q.y - (p[i] as { y: number }).y) / (dx[i] as number));
  const t = p.map((_, i) => {
    if (i === 0) return m[0] as number;
    if (i === p.length - 1) return m[i - 1] as number;
    const a = m[i - 1] as number;
    const b = m[i] as number;
    if (a * b <= 0) return 0;
    const da = dx[i - 1] as number;
    const db = dx[i] as number;
    return (3 * (da + db)) / ((2 * db + da) / a + (db + 2 * da) / b);
  });
  let d = `M${r((p[0] as { x: number }).x)} ${r((p[0] as { y: number }).y)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i] as { x: number; y: number };
    const b = p[i + 1] as { x: number; y: number };
    const third = (dx[i] as number) / 3;
    d += `C${r(a.x + third)} ${r(a.y + (t[i] as number) * third)} ${r(b.x - third)} ${r(b.y - (t[i + 1] as number) * third)} ${r(b.x)} ${r(b.y)}`;
  }
  return d;
}

export function drawArc(doc: Document, element: Element, a: Arc): void {
  element.textContent = "";
  if (a.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, a.title));
  const n = a.beats.length;
  if (n) {
    const pts = arcPoints(a);
    const vals = a.beats.map((b) => b.value);
    const top = a.beats[vals.indexOf(Math.max(...vals))] as ArcBeat;
    const label = a.title || `A curve over ${n} beats, highest at ${top.name}`;
    const box = h(doc, "div", { class: `selfp-ar-box${a.beats.some((b) => b.lit) ? " has-lit" : ""}`, role: "group", "aria-label": label });
    const plot = h(doc, "div", { class: "selfp-ar-plot" });
    const svg = s(doc, "svg", { class: "selfp-ar-svg", viewBox: `0 0 ${VW} ${VH}`, preserveAspectRatio: "none", "aria-hidden": "true" });
    pts.forEach((p, i) => svg.appendChild(s(doc, "line", { class: `selfp-ar-drop${a.beats[i]?.lit ? " is-lit" : ""}`, x1: p.x, x2: p.x, y1: p.y, y2: VH, "vector-effect": "non-scaling-stroke" })));
    const d = arcPath(pts);
    if (d) {
      const first = pts[0] as { x: number };
      const last = pts[n - 1] as { x: number };
      svg.appendChild(s(doc, "path", { class: "selfp-ar-fill", d: `${d}L${last.x} ${VH}L${first.x} ${VH}Z` }));
      svg.appendChild(s(doc, "path", { class: "selfp-ar-line", d, "vector-effect": "non-scaling-stroke" }));
    }
    plot.appendChild(svg);
    const most = Math.max(...vals);
    const least = Math.min(...vals);
    a.beats.forEach((b, i) => {
      const p = pts[i] as { x: number; y: number };
      const mark = n > 2 && most !== least ? (b.value === most ? ", the highest" : b.value === least ? ", the lowest" : "") : "";
      plot.appendChild(h(doc, "span", {
        class: `selfp-ar-dot${b.lit ? " is-lit" : ""}`,
        style: `left:${(p.x / VW) * 100}%;top:${Math.round((p.y / VH) * 10000) / 100}%`,
        tabindex: "0",
        role: "img",
        "aria-label": `${b.name}: ${b.said}${mark}${b.note ? `. ${b.note}` : ""}`,
        "data-v": b.said,
      }));
    });
    box.appendChild(plot);
    // Each name sits in a slot centred under its dot. With many beats, or long names, the names
    // take two rows by turns, so each has twice the room and neighbours never meet.
    const stagger = n >= 6 || (n >= 4 && a.beats.some((b) => b.name.length > 18));
    const names = h(doc, "div", { class: `selfp-ar-names${stagger ? " is-staggered" : ""}`, style: `grid-template-columns:repeat(${2 * n},minmax(0,1fr))`, "aria-hidden": "true" });
    a.beats.forEach((b, i) => {
      const from = stagger ? Math.max(1, 2 * i) : 2 * i + 1;
      const to = stagger ? Math.min(2 * n + 1, 2 * i + 4) : 2 * i + 3;
      const cell = h(doc, "div", { class: `selfp-ar-name${b.lit ? " is-lit" : ""}`, style: `grid-column:${from} / ${to};grid-row:${stagger ? (i % 2) + 1 : 1}` }, h(doc, "span", { class: "selfp-ar-word" }, b.name));
      if (b.note) cell.appendChild(h(doc, "span", { class: "selfp-ar-note" }, b.note));
      names.appendChild(cell);
    });
    box.appendChild(names);
    element.appendChild(box);
  }
  if (a.verdict) element.appendChild(h(doc, "p", { class: "selfp-ar-verdict" }, a.verdict));
  if (a.problems.length) {
    const p = a.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${a.problems.length > 1 ? ` (${a.problems.length - 1} more)` : ""}`));
  }
}

export function createArcClient(): ClientPlugin {
  return {
    name: "arc",
    hydrate(element) {
      const a = parseArc(sourceOf(element));
      // No beat with a height: this is not an arc, and the text stays as it was written.
      if (a.beats.length === 0) return;
      const doc = prepare(element, "arc");
      element.setAttribute("contenteditable", "false");
      drawArc(doc, element, a);
    },
  };
}
