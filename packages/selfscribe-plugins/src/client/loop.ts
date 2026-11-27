/**
 * `loop`: a cycle of stages that comes back to its start.
 *
 *   ```loop
 *   # The water cycle
 *   Evaporation | the sun lifts water from the sea
 *   Condensation | it cools into cloud
 *   > Rain | it falls
 *   Run-off | rivers carry it back
 *   ```
 *
 * One stage a line, `Name | note`, drawn round a ring clockwise from the top, each leading to
 * the next and the last back to the first. `>` before a name lights it. The `# Title` sits in
 * the middle of the ring, unless a line `centre: words` puts something else there.
 *
 * Cause loops: write links as `More roads -> more driving +`, ending in `+` when more of the
 * first brings more of the second and `-` when it brings less. The ring follows the links, puts
 * the sign on each arrow, and says in the middle whether the loop reinforces itself (an even
 * number of `-`) or balances itself (an odd number).
 *
 * Without the plugin the block is its own text: the stages in order.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export type LoopSign = "+" | "-" | "";

export interface LoopStage {
  name: string;
  note: string;
  lit: boolean;
  line: number;
}

export interface Loop {
  title: string;
  centre: string;
  cause: boolean;
  stages: LoopStage[];
  /** The sign on the arrow from each stage to the next (the last to the first). */
  signs: LoopSign[];
  /** False when a cause loop does not come back to where it began. */
  closed: boolean;
  verdict: "reinforcing" | "balancing" | "";
  problems: { line: number; message: string }[];
}

const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function parseLoop(source: string): Loop {
  const out: Loop = { title: "", centre: "", cause: false, stages: [], signs: [], closed: true, verdict: "", problems: [] };
  const rows: { text: string; line: number; lit: boolean }[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.title && !rows.length && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    const c = /^(centre|center|middle)\s*:\s*(.*)$/i.exec(t);
    if (c) {
      out.centre = (c[2] as string).trim();
      continue;
    }
    const lit = /^>\s+/.test(t);
    rows.push({ text: (lit ? t.replace(/^>\s+/, "") : t).replace(/^(\d+[.)]|[-*])\s+/, ""), line, lit });
  }
  out.cause = rows.some((r) => /->|→/.test(r.text));
  if (!out.cause) {
    for (const r of rows) {
      const [name = "", ...note] = cellsOf(r.text);
      if (name) out.stages.push({ name, note: note.join(" | "), lit: r.lit, line: r.line });
    }
    out.signs = out.stages.map(() => "");
    return out;
  }
  // Cause loops: follow the links from the first, each stage named as its own line begins.
  const links: { from: string; to: string; sign: LoopSign; note: string; lit: boolean; line: number; used: boolean }[] = [];
  const names = new Map<string, string>();
  for (const r of rows) {
    const [main = "", ...note] = cellsOf(r.text);
    const m = /^(.*?\S)\s*(?:->|→)\s*(.*?)(?:\s*\(?\s*([+\-−–])\s*\)?)?$/.exec(main);
    if (!m || !m[2]) {
      out.problems.push({ line: r.line, message: `write each link as  Cause -> effect +  ("${r.text}" has no arrow)` });
      continue;
    }
    const sign: LoopSign = m[3] === "+" ? "+" : m[3] ? "-" : "";
    if (!sign) out.problems.push({ line: r.line, message: `put + or - at the end of "${main}": + when more of the first brings more of the second, - when it brings less` });
    names.set(key(m[1] as string), m[1] as string);
    if (!names.has(key(m[2]))) names.set(key(m[2]), m[2]);
    links.push({ from: key(m[1] as string), to: key(m[2]), sign, note: note.join(" | "), lit: r.lit, line: r.line, used: false });
  }
  const first = links[0];
  if (!first) return out;
  const start = names.get(first.from) as string;
  for (let at = first.from, before = first; ; ) {
    if (out.stages.some((st) => key(st.name) === at)) {
      // Back to a stage in the middle, not to the start.
      out.closed = false;
      out.signs[out.signs.length - 1] = "";
      out.problems.push({ line: before.line, message: `"${names.get(before.from)} -> ${names.get(at)}" goes back to "${names.get(at)}", not to the start, "${start}"` });
      break;
    }
    const link = links.find((l) => l.from === at && !l.used);
    out.stages.push({ name: names.get(at) ?? at, note: link?.note ?? "", lit: link?.lit ?? false, line: link?.line ?? before.line });
    if (!link) {
      out.closed = false;
      out.signs.push("");
      out.problems.push({ line: before.line, message: `nothing leads from "${names.get(at)}" back to "${start}": add a line  ${names.get(at)} -> ${start} +` });
      break;
    }
    link.used = true;
    out.signs.push(link.sign);
    before = link;
    at = link.to;
    if (at === first.from) break;
  }
  for (const l of links.filter((x) => !x.used)) out.problems.push({ line: l.line, message: `"${names.get(l.from)} -> ${names.get(l.to)}" is off the loop: each stage leads to the next, and the last back to the first` });
  out.problems.sort((a, b) => a.line - b.line);
  if (out.closed && out.signs.every(Boolean)) out.verdict = out.signs.filter((x) => x === "-").length % 2 ? "balancing" : "reinforcing";
  return out;
}

/** How wide a stage's box is (of the ring's width) and how far round the ring sits, in a 400 by 300 box. */
export function ringOf(n: number): { width: number; rx: number; ry: number } {
  const width = n <= 4 ? 30 : n <= 6 ? 24 : n <= 8 ? 20 : 17;
  return { width, rx: 196 - width * 2, ry: 96 };
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Where stage (or arrow) `k` of `n` sits, clockwise from the top: in viewBox units. */
export function placeStage(k: number, n: number): [number, number] {
  const { rx, ry } = ringOf(n);
  const a = (2 * Math.PI * k) / n;
  return [r2(200 + rx * Math.sin(a)), r2(150 - ry * Math.cos(a))];
}

const SIGN_WORD: Record<string, string> = { "+": "which raises", "-": "which lowers", "": "then" };

export function drawLoop(doc: Document, element: Element, lp: Loop): void {
  element.textContent = "";
  const n = lp.stages.length;
  const { width, rx, ry } = ringOf(n);
  if (lp.centre && lp.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, lp.title));
  const box = h(doc, "div", { class: `selfp-lp-box${n > 6 ? " is-many" : ""}`, role: "figure", style: `--lp-w:${width}%`, "aria-label": `${lp.title || lp.centre || "A loop"}: ${n} stages that come back to the start` });
  const svg = s(doc, "svg", { class: "selfp-lp-arrows", viewBox: "0 0 400 300", "aria-hidden": "true" });
  for (let k = 0; k < n; k++) {
    // The ring from this stage to the next, under the boxes, with the arrow head halfway.
    const [x1, y1] = placeStage(k, n);
    const [x2, y2] = placeStage(k + 1, n);
    svg.appendChild(s(doc, "path", { class: `selfp-lp-ring${!lp.closed && k === n - 1 ? " is-open" : ""}`, d: `M${x1} ${y1}A${rx} ${ry} 0 0 1 ${x2} ${y2}` }));
    const a = (2 * Math.PI * (k + 0.5)) / n;
    const [px, py] = placeStage(k + 0.5, n);
    const len = Math.hypot(rx * Math.cos(a), ry * Math.sin(a));
    const [tx, ty] = [(rx * Math.cos(a)) / len, (ry * Math.sin(a)) / len];
    svg.appendChild(s(doc, "path", { class: "selfp-lp-head", d: `M${r2(px + tx * 6)} ${r2(py + ty * 6)}L${r2(px - tx * 5 - ty * 5)} ${r2(py - ty * 5 + tx * 5)}L${r2(px - tx * 5 + ty * 5)} ${r2(py - ty * 5 - tx * 5)}Z` }));
    const sign = lp.signs[k];
    if (sign) {
      const [sx, sy] = [r2(px + Math.sin(a) * 15), r2(py - Math.cos(a) * 15)];
      svg.append(s(doc, "circle", { class: `selfp-lp-sign is-${sign === "+" ? "plus" : "minus"}`, cx: sx, cy: sy, r: 7.5 }), s(doc, "text", { class: "selfp-lp-signtext", x: sx, y: r2(sy + 3.8), "text-anchor": "middle" }, sign === "+" ? "+" : "−"));
    }
  }
  box.appendChild(svg);
  const middle = lp.centre || lp.title;
  if (middle || lp.verdict) {
    const c = h(doc, "div", { class: "selfp-lp-centre" });
    if (middle) c.appendChild(h(doc, "b", undefined, middle));
    if (lp.verdict) c.appendChild(h(doc, "span", { class: `selfp-lp-verdict is-${lp.verdict}` }, lp.verdict === "reinforcing" ? "Reinforcing loop: each turn adds to the last" : "Balancing loop: each turn pulls it back"));
    box.appendChild(c);
  }
  const list = h(doc, "ol", { class: `selfp-lp-list${lp.stages.some((st) => st.lit) ? " has-lit" : ""}`, role: "list" });
  lp.stages.forEach((st, k) => {
    const [x, y] = placeStage(k, n);
    const next = lp.stages[(k + 1) % n] as LoopStage;
    const sign = lp.signs[k] ?? "";
    const last = k === n - 1;
    const after = last ? (lp.closed ? `↻ back to ${next.name}${sign ? ` ${sign === "+" ? "+" : "−"}` : ""}` : "") : `↓${sign ? ` ${sign === "+" ? "+" : "−"}` : ""}`;
    const li = h(doc, "li", {
      class: `selfp-lp-stage${st.lit ? " is-lit" : ""}`,
      style: `--lp-c:${tone(k)};left:${r2(x / 4)}%;top:${r2(y / 3)}%`,
      "data-after": after,
      "aria-label": `${k + 1} of ${n}: ${st.name}${st.note ? `, ${st.note}` : ""}${last && !lp.closed ? "" : `, ${SIGN_WORD[sign]} ${next.name}`}`,
    });
    li.appendChild(h(doc, "b", { class: "selfp-lp-name", "aria-hidden": "true" }, st.name));
    if (st.note) li.appendChild(h(doc, "span", { class: "selfp-lp-note", "aria-hidden": "true" }, st.note));
    list.appendChild(li);
  });
  box.appendChild(list);
  element.appendChild(box);
  if (lp.problems.length) {
    const first = lp.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${lp.problems.length > 1 ? ` (${lp.problems.length - 1} more)` : ""}`));
  }
}

export function createLoopClient(): ClientPlugin {
  return {
    name: "loop",
    hydrate(element) {
      const lp = parseLoop(sourceOf(element));
      // One stage, or none, is not a loop: the text stays as it was written.
      if (lp.stages.length < 2) return;
      const doc = prepare(element, "loop");
      element.setAttribute("contenteditable", "false");
      drawLoop(doc, element, lp);
    },
  };
}
