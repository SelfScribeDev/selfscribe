/**
 * `uml`: nomnoml diagrams (an optional peer loaded on the first marked element). A few
 * directives set a calmer default look (the document's own directives come later and win);
 * the default colours are recoloured by the stylesheet so diagrams follow the theme.
 * `#import` is removed: a document never reads other files through a plugin.
 */

import { inertFragment, lazyPeer, type ClientPlugin } from "selfscribe/client";
import { errorCard, firstFamily, h, prepare, sourceOf, token } from "./dom.js";

interface Nomnoml {
  renderSvg(source: string, document?: Document): string;
}
type Load = () => Promise<unknown>;

const isNomnoml = (m: unknown): m is Nomnoml =>
  typeof m === "object" && m !== null && typeof (m as { renderSvg?: unknown }).renderSvg === "function";

const defaultLoad: Load = () => import("nomnoml");

/** Directives prepended to every diagram (their line count is subtracted from error lines). */
export function preamble(font: string): string[] {
  return [
    `#font: ${font}`,
    "#fontSize: 12",
    "#lineWidth: 1.25",
    "#padding: 9",
    "#spacing: 42",
    "#edgeMargin: 2",
    "#leading: 1.3",
    "#arrowSize: 0.8",
    "#bendSize: 0.35",
    "#edges: rounded",
    "#background: transparent",
    "#stroke: #33322E",
    "#fill: #eee8d5; #fdf6e3",
  ];
}

export function renderUml(nomnoml: Nomnoml, doc: Document, source: string, font: string): HTMLElement {
  const lines = preamble(font);
  const safe = source.replace(/^[ \t]*#import:.*$/gim, "");
  // nomnoml measures text on a canvas when given a document; without one it estimates.
  let canMeasure = false;
  try {
    canMeasure = doc.createElement("canvas").getContext("2d") !== null;
  } catch {
    canMeasure = false;
  }
  const svg = nomnoml.renderSvg(`${lines.join("\n")}\n${safe}`, canMeasure ? doc : undefined);
  const fragment = inertFragment(svg, doc);
  const root = fragment.querySelector("svg");
  if (!root) throw new Error("nomnoml returned no drawing.");
  for (const d of Array.from(root.querySelectorAll("desc"))) d.remove();
  const w = root.getAttribute("width");
  if (w) root.style.maxWidth = `${parseFloat(w)}px`;
  root.removeAttribute("width");
  root.removeAttribute("height");
  root.setAttribute("role", "img");
  root.setAttribute("aria-label", "UML diagram");
  return h(doc, "figure", { class: "selfp-figure selfp-diagram" }, h(doc, "div", { class: "selfp-canvas" }, root));
}

export function createUmlClient(load: Load = defaultLoad): ClientPlugin {
  const peer = lazyPeer("nomnoml", load, isNomnoml);
  return {
    name: "uml",
    async hydrate(element) {
      const doc = prepare(element, "uml");
      const source = sourceOf(element);
      const nomnoml = await peer();
      const font = firstFamily(token(element, "--font-ui", ""), "Helvetica");
      try {
        element.replaceChildren(renderUml(nomnoml, doc, source, font));
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error);
        const offset = preamble(font).length;
        let bad: number | undefined;
        const text = raw.replace(/line (\d+)/gi, (_, n: string) => {
          bad = Math.max(1, Number(n) - offset);
          return `line ${bad}`;
        });
        element.replaceChildren(errorCard(doc, "UML (nomnoml)", text.slice(0, 600), source, bad));
      }
    },
  };
}
