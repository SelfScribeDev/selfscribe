/**
 * `causes`: a fishbone. One effect, and its causes in groups.
 *
 *   ```causes
 *   # Why orders ship late
 *   Orders ship late
 *   People: new starters not trained, one packer on Mondays
 *   Process: orders printed twice a day
 *   Supplier: boxes arrive Thursday
 *   Systems: stock count wrong
 *   ```
 *
 * The first line is the effect. Each line after it is `Group: cause, cause` (split at `;`
 * instead when the line has one), or a group's name alone with its causes indented under it,
 * one a line. `>` before a group or a cause lights it. A `# Title` line first is a caption.
 *
 * Drawn as a fishbone: a spine to the effect at the right, the groups as slanted bones above
 * and below it, each cause a short line on its bone. With more than six groups, a cause longer
 * than 28 characters, a group name longer than 24, or a drawing wider than 900 units, the
 * fishbone would be too small to read, and the groups are cards around the effect instead.
 * On a screen narrower than 520 px the cards are always used.
 *
 * Without the plugin the block is its own text: the effect, then each group and its causes.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf, tone } from "./tones.js";

export interface CauseGroup {
  name: string;
  causes: { text: string; lit: boolean }[];
  lit: boolean;
  line: number;
}

export interface Causes {
  title: string;
  effect: string;
  groups: CauseGroup[];
  problems: { line: number; message: string }[];
}

const lit = (t: string) => ({ text: t.replace(/^>\s+/, ""), lit: /^>\s+/.test(t) });

export function parseCauses(source: string): Causes {
  const out: Causes = { title: "", effect: "", groups: [], problems: [] };
  let at = 0;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const indent = text.length - text.trimStart().length;
    if (!out.effect && !out.title && titleOf(t) !== null) { out.title = titleOf(t) as string; continue; }
    if (!out.effect) { out.effect = t.replace(/^>\s+/, ""); continue; }
    // A line indented further than the group line above it is one of its causes.
    const group = out.groups[out.groups.length - 1];
    if (group && indent > at) {
      group.causes.push(lit(t.replace(/^[-*•]\s+/, "")));
      continue;
    }
    at = indent;
    const m = /^(.*?\S)\s*:\s*(.*)$/.exec(t);
    const head = lit(m ? (m[1] as string) : t);
    const list = (m?.[2] ?? "").split(/;/.test(m?.[2] ?? "") ? /\s*;\s*/ : /\s*,\s*/).filter(Boolean);
    out.groups.push({ name: head.text, causes: list.map(lit), lit: head.lit, line });
  }
  for (const g of out.groups) if (!g.causes.length) out.problems.push({ line: g.line, message: `"${g.name}" has no causes: write  ${g.name}: a cause, another cause` });
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

const FONT = 12;
const LABEL = 13;
const ROW = 22;
const SLANT = 0.5;
const PAD = 12;
/** A label's width, estimated (nothing is measured). */
const wide = (text: string, size: number, bold = false) => text.length * size * (bold ? 0.6 : 0.56);

/** Breaks the effect into lines of about `max` characters. */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export interface Fishbone {
  width: number;
  height: number;
  spine: number;
  tail: number;
  bones: { x: number; tipX: number; tipY: number; labelY: number; causes: { x1: number; x2: number; y: number }[] }[];
  effect: { x: number; y: number; w: number; h: number; lines: string[] };
}

/** Where everything goes, worked out from the text alone; null when a fishbone would be too small to read. */
export function layoutFishbone(c: Causes): Fishbone | null {
  const n = c.groups.length;
  if (n === 0 || n > 6 || c.groups.some((g) => g.name.length > 24 || g.causes.some((k) => k.text.length > 28))) return null;
  // Every bone is as long as the longest needs, so the two rows line up.
  const tall = Math.max(1, ...c.groups.map((g) => g.causes.length)) * ROW + 16;
  const rise = (k: number) => tall - 12 - k * ROW;
  const col = (j: number) => c.groups.slice(2 * j, 2 * j + 2);
  const label = (j: number) => Math.max(0, ...col(j).map((g) => wide(g.name, LABEL, true)));
  const xs: number[] = [];
  for (let j = 0; j < Math.ceil(n / 2); j++) {
    // A bone sits far enough right of the one before that its causes' words clear that bone.
    if (j === 0) xs.push(PAD + Math.max(tall * SLANT + label(0) / 2, ...col(0).flatMap((g) => g.causes.map((k, i) => rise(i) * SLANT + wide(k.text, FONT) + 18))));
    else xs.push((xs[j - 1] as number) + Math.max(70, (label(j) + label(j - 1)) / 2 + 16, ...col(j).flatMap((g) => g.causes.map((k) => wide(k.text, FONT) + 28))));
  }
  const lines = wrap(c.effect, 22);
  const ew = Math.max(...lines.map((l) => wide(l, 14, true))) + 26;
  const eh = lines.length * 18 + 16;
  const ex = (xs[xs.length - 1] as number) + 30;
  const spine = Math.max(PAD + 22 + tall, PAD + eh / 2);
  const width = Math.ceil(ex + ew + PAD);
  if (width > 900) return null;
  const bones = c.groups.map((g, i) => {
    const [x, up] = [xs[Math.floor(i / 2)] as number, i % 2 === 0];
    const side = up ? -1 : 1;
    const causes = g.causes.map((k, at) => ({ x1: x - rise(at) * SLANT - wide(k.text, FONT) - 16, x2: x - rise(at) * SLANT, y: spine + side * rise(at) }));
    return { x, tipX: x - tall * SLANT, tipY: spine + side * tall, labelY: up ? spine - tall - 8 : spine + tall + 17, causes };
  });
  const height = Math.ceil(spine + Math.max(n > 1 ? tall + 24 : 0, eh / 2) + PAD);
  return { width, height, spine, tail: Math.max(PAD, (xs[0] as number) - tall * SLANT - 14), bones, effect: { x: ex, y: spine - eh / 2, w: ew, h: eh, lines } };
}

function drawBone(doc: Document, c: Causes, f: Fishbone, said: string): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-cau-svg", viewBox: `0 0 ${f.width} ${f.height}`, width: "100%", role: "img", "aria-label": said, style: `max-width:${f.width}px` });
  const e = f.effect;
  svg.append(
    s(doc, "line", { class: "selfp-cau-spine", x1: f.tail, y1: f.spine, x2: e.x - 8, y2: f.spine }),
    s(doc, "path", { class: "selfp-cau-head", d: `M${e.x - 11} ${f.spine - 5.5}L${e.x - 1} ${f.spine}L${e.x - 11} ${f.spine + 5.5}Z` }),
  );
  f.bones.forEach((b, i) => {
    const g = c.groups[i] as CauseGroup;
    const bone = s(doc, "g", { class: `selfp-cau-bone${g.lit ? " is-lit" : ""}`, style: `--cau-c:${tone(i)}` });
    bone.appendChild(s(doc, "line", { class: "selfp-cau-rib", x1: b.x, y1: f.spine, x2: b.tipX, y2: b.tipY }));
    bone.appendChild(s(doc, "text", { class: "selfp-cau-label", x: b.tipX, y: b.labelY, "text-anchor": "middle" }, g.name));
    b.causes.forEach((k, at) => {
      const cause = g.causes[at] as { text: string; lit: boolean };
      bone.appendChild(s(doc, "line", { class: "selfp-cau-tick", x1: k.x1, y1: k.y, x2: k.x2, y2: k.y }));
      bone.appendChild(s(doc, "text", { class: `selfp-cau-cause${cause.lit ? " is-lit" : ""}`, x: k.x2 - 12, y: k.y - 4, "text-anchor": "end" }, cause.text));
    });
    svg.appendChild(bone);
  });
  svg.appendChild(s(doc, "rect", { class: "selfp-cau-box", x: e.x, y: e.y, width: e.w, height: e.h, rx: 9 }));
  const words = s(doc, "text", { class: "selfp-cau-etext", "text-anchor": "middle" });
  e.lines.forEach((l, i) => words.appendChild(s(doc, "tspan", { x: e.x + e.w / 2, y: e.y + 22 + i * 18 }, l)));
  svg.appendChild(words);
  return svg;
}

function drawCards(doc: Document, c: Causes): HTMLElement {
  const grid = h(doc, "div", { class: "selfp-cau-grid" });
  const row = (top: boolean) => {
    const cards = h(doc, "div", { class: `selfp-cau-cards ${top ? "is-top" : "is-bottom"}`, role: "list" });
    c.groups.forEach((g, i) => {
      if ((i % 2 === 0) !== top) return;
      const card = h(doc, "div", { class: `selfp-cau-card${g.lit ? " is-lit" : ""}`, role: "listitem", style: `--cau-c:${tone(i)}`, "aria-label": `${g.name}: ${g.causes.map((k) => k.text).join(", ") || "no causes"}` });
      card.appendChild(h(doc, "b", { class: "selfp-cau-name", "aria-hidden": "true" }, g.name));
      const list = h(doc, "ul", { class: "selfp-cau-list", "aria-hidden": "true" });
      for (const k of g.causes) list.appendChild(h(doc, "li", { class: k.lit ? "is-lit" : undefined }, k.text));
      card.appendChild(list);
      cards.appendChild(card);
    });
    return cards;
  };
  grid.append(row(true), h(doc, "div", { class: "selfp-cau-effect", role: "note", "aria-label": `The effect: ${c.effect}` }, c.effect), row(false));
  return grid;
}

export function drawCauses(doc: Document, element: Element, c: Causes): void {
  element.textContent = "";
  if (c.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, c.title));
  const f = layoutFishbone(c);
  const said = `${c.effect}. Its causes: ${c.groups.map((g) => `${g.name}: ${g.causes.map((k) => k.text).join(", ") || "none given"}`).join("; ")}.`;
  // The fishbone where it can be read; the cards always, shown on a phone or when the fishbone cannot be.
  const root = h(doc, "div", { class: `selfp-cau-root${f ? " is-bone" : ""}` });
  if (f) root.appendChild(h(doc, "div", { class: "selfp-cau-fish" }, drawBone(doc, c, f, said)));
  root.appendChild(drawCards(doc, c));
  element.appendChild(root);
  if (c.problems.length) {
    const first = c.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${c.problems.length > 1 ? ` (${c.problems.length - 1} more)` : ""}`));
  }
}

export function createCausesClient(): ClientPlugin {
  return {
    name: "causes",
    hydrate(element) {
      const c = parseCauses(sourceOf(element));
      // No effect, or no group with a cause in it: the text stays as it was written.
      if (!c.effect || !c.groups.some((g) => g.causes.length)) return;
      const doc = prepare(element, "causes");
      element.setAttribute("contenteditable", "false");
      drawCauses(doc, element, c);
    },
  };
}
