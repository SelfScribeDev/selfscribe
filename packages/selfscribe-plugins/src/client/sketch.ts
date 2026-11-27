/**
 * `sketch` (D248): a drawing by hand kept as lines of text (`sketch-parse.ts`): pen strokes,
 * lines, arrows, boxes, ovals, sticky notes and words. Where the host can change the text it
 * is drawn on in place (`sketch-editor.ts`); elsewhere (a gallery, a published page, print) it
 * is a picture. With `set mode=signature` the block is a line to sign on.
 */

import type { ClientPlugin, HydrateContext } from "selfscribe/client";
import { editsFor, errorCard, h, prepare, s, sourceOf } from "./dom.js";
import { boxOf, NOTE_W, parseSketch, wrap, type Pt, type Sketch, type SketchItem } from "./sketch-parse.js";
import { hydrateSketchEditor } from "./sketch-editor.js";

/** Every sketch's own text, kept after drawing replaces it. */
export const sketchBodies = new WeakMap<Element, string>();

/** A drawn line as a smooth path: through the middles of its points, curving at each point. */
export function penPath(pts: readonly Pt[]): string {
  const p0 = pts[0];
  if (!p0) return "";
  if (pts.length === 1) return `M${p0.x} ${p0.y}l0.01 0`;
  if (pts.length === 2) return `M${p0.x} ${p0.y}L${(pts[1] as Pt).x} ${(pts[1] as Pt).y}`;
  let d = `M${p0.x} ${p0.y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i] as Pt;
    const b = pts[i + 1] as Pt;
    d += `Q${a.x} ${a.y} ${(a.x + b.x) / 2} ${(a.y + b.y) / 2}`;
  }
  const last = pts[pts.length - 1] as Pt;
  return `${d}L${last.x} ${last.y}`;
}

/** One thing as SVG, with its place in the list on it (`data-i`). */
export function drawItem(doc: Document, it: SketchItem, i: number): SVGElement {
  const g = s(doc, "g", { class: `selfp-sk-item is-${it.kind} selfp-sk-${it.tone}`, "data-i": i });
  if (it.kind === "pen") {
    g.appendChild(s(doc, "path", { d: penPath(it.pts), class: "selfp-sk-stroke", "stroke-width": it.width }));
  } else if (it.kind === "line" || it.kind === "arrow") {
    g.appendChild(s(doc, "path", { d: `M${it.a.x} ${it.a.y}L${it.b.x} ${it.b.y}`, class: "selfp-sk-stroke", "stroke-width": it.width }));
    if (it.kind === "arrow") {
      // The head: two short lines back from the end, turned 28 degrees each way.
      const ang = Math.atan2(it.b.y - it.a.y, it.b.x - it.a.x);
      const len = 8 + it.width * 2.2;
      const tip = (t: number) => `${(it.b.x - len * Math.cos(ang + t)).toFixed(1)} ${(it.b.y - len * Math.sin(ang + t)).toFixed(1)}`;
      g.appendChild(s(doc, "path", { d: `M${tip(0.49)}L${it.b.x} ${it.b.y}L${tip(-0.49)}`, class: "selfp-sk-stroke", "stroke-width": it.width }));
    }
  } else if (it.kind === "box" || it.kind === "oval") {
    g.appendChild(
      it.kind === "box"
        ? s(doc, "rect", { x: it.at.x, y: it.at.y, width: it.w, height: it.h, rx: 6, class: "selfp-sk-shape", "stroke-width": it.width })
        : s(doc, "ellipse", { cx: it.at.x + it.w / 2, cy: it.at.y + it.h / 2, rx: it.w / 2, ry: it.h / 2, class: "selfp-sk-shape", "stroke-width": it.width }),
    );
    if (it.text) g.appendChild(words(doc, wrap(it.text, Math.max(4, Math.floor(it.w / 9))), it.at.x + it.w / 2, it.at.y + it.h / 2, 15, 19, true));
  } else if (it.kind === "note") {
    const b = boxOf(it);
    g.appendChild(s(doc, "rect", { x: b.x, y: b.y, width: NOTE_W, height: b.h, rx: 3, class: "selfp-sk-paper" }));
    g.appendChild(words(doc, wrap(it.text, 19), b.x + 12, b.y + 24, 14, 19, false));
  } else {
    g.appendChild(words(doc, it.text.split("\n"), it.at.x, it.at.y, 18, 24, false));
  }
  return g;
}

/** Lines of words: from a first baseline, or (centred) about a middle. */
function words(doc: Document, lines: string[], x: number, y: number, size: number, lead: number, centred: boolean): SVGElement {
  const t = s(doc, "text", { class: "selfp-sk-words", "font-size": size, ...(centred ? { "text-anchor": "middle" } : {}) });
  const top = centred ? y - ((lines.length - 1) * lead) / 2 + size * 0.35 : y;
  lines.forEach((line, k) => t.appendChild(s(doc, "tspan", { x, y: top + k * lead }, line)));
  return t;
}

/** A signature's date as people write it (`21 Nov 2026`), or as written when it is not a date. */
export function signedOn(written: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(written);
  if (!m) return written;
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : written;
}

/** The picture of a sketch: its things, and for a signature the line to sign on. */
export function sketchSvg(doc: Document, sk: Sketch): SVGSVGElement {
  const svg = s(doc, "svg", { class: `selfp-sk-svg${sk.mode === "signature" ? " is-signature" : ""}`, viewBox: `0 0 ${sk.w} ${sk.h}`, width: sk.w, height: sk.h, role: "img" }) as SVGSVGElement;
  const label = sk.mode === "signature" ? (sk.items.length ? `Signature${sk.name ? ` of ${sk.name}` : ""}${sk.signed ? `, signed ${signedOn(sk.signed)}` : ""}` : `A place to sign${sk.name ? ` for ${sk.name}` : ""}, not signed yet`) : `A sketch of ${sk.items.length} ${sk.items.length === 1 ? "thing" : "things"}`;
  svg.setAttribute("aria-label", label);
  if (sk.mode === "signature") {
    const y = sk.h - 34;
    svg.appendChild(s(doc, "path", { d: `M24 ${y}H${sk.w - 24}`, class: "selfp-sk-rule" }));
    svg.appendChild(s(doc, "path", { d: `M30 ${y - 22}l12 12m0 -12l-12 12`, class: "selfp-sk-rule is-cross" }));
    const under = [sk.name, sk.signed ? `Signed ${signedOn(sk.signed)}` : ""].filter(Boolean).join(" · ");
    if (under) svg.appendChild(s(doc, "text", { x: 24, y: sk.h - 12, class: "selfp-sk-under", "font-size": 12 }, under));
  }
  const items = s(doc, "g", { class: "selfp-sk-items" });
  sk.items.forEach((it, i) => items.appendChild(drawItem(doc, it, i)));
  svg.appendChild(items);
  return svg;
}

/** The sketch as a reader sees it, drawn into `element`: the picture and any problem under it. */
export function drawSketch(doc: Document, element: Element, src: string): HTMLElement {
  const { sketch, errors } = parseSketch(src);
  const figure = h(doc, "figure", { class: `selfp-figure selfp-sk${sketch.mode === "signature" ? " is-signature" : ""}` }, h(doc, "div", { class: "selfp-sk-paperwrap" }, sketchSvg(doc, sketch)));
  element.replaceChildren(figure);
  const bad = errors[0];
  if (bad) {
    const more = errors.length > 1 ? ` There ${errors.length === 2 ? "is 1 more problem" : `are ${errors.length - 1} more problems`} after it.` : "";
    element.appendChild(errorCard(doc, "Sketch", `Line ${bad.line}: ${bad.message}.${more}`, src, bad.line));
  }
  return figure;
}

export function createSketchClient(): ClientPlugin {
  return {
    name: "sketch",
    hydrate(element, ctx?: HydrateContext) {
      const doc = prepare(element, "sketch");
      const src = sketchBodies.get(element) ?? sourceOf(element);
      sketchBodies.set(element, src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      const still = !!element.closest("[data-self-static]");
      if (ctx && editsFor(element, ctx) && !still) hydrateSketchEditor(doc, element, src, ctx);
      else drawSketch(doc, element, src);
    },
  };
}
