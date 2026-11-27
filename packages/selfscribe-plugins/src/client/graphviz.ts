/**
 * `graphviz`: DOT to SVG with Graphviz compiled to WebAssembly (`@viz-js/viz`, an optional
 * peer loaded on the first marked element). The SVG goes through the inert sanitizer; the
 * default black-on-white drawing is recoloured by the stylesheet (attribute selectors), so
 * it follows the theme live while explicit colours in the DOT are kept.
 */

import { inertFragment, lazyPeer, type ClientPlugin } from "selfscribe/client";
import { errorCard, firstFamily, h, prepare, sourceOf, token } from "./dom.js";

export interface VizInstance {
  renderString(src: string, options?: Record<string, unknown>): string;
}
interface VizModule {
  instance(): Promise<VizInstance>;
}

type Load = () => Promise<unknown>;

const isViz = (m: unknown): m is VizModule =>
  typeof m === "object" && m !== null && typeof (m as { instance?: unknown }).instance === "function";

let shared: { load: Load; get: () => Promise<VizInstance> } | null = null;

function vizFor(load: Load): () => Promise<VizInstance> {
  if (shared?.load === load) return shared.get;
  const peer = lazyPeer("@viz-js/viz", load, isViz);
  let viz: Promise<VizInstance> | undefined;
  const get = () => (viz ??= peer().then((m) => m.instance()));
  shared = { load, get };
  return get;
}

const defaultLoad: Load = () => import("@viz-js/viz");

/** Graphviz's error text, without the noise. */
function message(error: unknown): { text: string; line?: number } {
  const raw = error instanceof Error ? error.message : String(error);
  const line = /line (\d+)/i.exec(raw);
  return { text: raw.replace(/^Error:\s*/i, "").trim().slice(0, 600) || "Graphviz could not lay out this graph.", line: line ? Number(line[1]) : undefined };
}

export function renderDot(viz: VizInstance, doc: Document, source: string, font: string, engine = "dot"): HTMLElement {
  const svg = viz.renderString(source, {
    format: "svg",
    engine,
    graphAttributes: { fontname: font, bgcolor: "transparent", pad: "0.15", nodesep: "0.35", ranksep: "0.45" },
    nodeAttributes: { fontname: font, fontsize: "12", margin: "0.16,0.07" },
    edgeAttributes: { fontname: font, fontsize: "11", arrowsize: "0.75" },
  });
  const fragment = inertFragment(svg, doc);
  const root = fragment.querySelector("svg");
  if (!root) throw new Error("Graphviz returned no drawing.");
  // Scale with the column: keep the natural size as the maximum.
  const w = root.getAttribute("width");
  if (w) root.style.maxWidth = /pt$/.test(w) ? `${(parseFloat(w) * 4) / 3}px` : w;
  root.removeAttribute("width");
  root.removeAttribute("height");
  root.setAttribute("role", "img");
  root.setAttribute("aria-label", "Graph");
  for (const t of Array.from(root.querySelectorAll("title"))) {
    // Graphviz writes node ids as titles; keep them as tooltips only on nodes and edges.
    if ((t.parentNode as Node | null) === root || t.parentElement?.getAttribute("id") === "graph0") t.remove();
  }
  inkOnFills(root, doc);
  return h(doc, "figure", { class: "selfp-figure selfp-diagram" }, h(doc, "div", { class: "selfp-canvas" }, root));
}

/** `#rrggbb` of a CSS colour name or value, or null (a canvas reads names like `lightblue`). */
function hexOf(colour: string, doc: Document): string | null {
  const c = colour.trim().toLowerCase();
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(c)) return c.slice(0, 7);
  if (/^#[0-9a-f]{3}$/.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  try {
    const g = doc.createElement("canvas").getContext("2d");
    if (!g) return null;
    g.fillStyle = "#010203";
    g.fillStyle = c;
    const v = String(g.fillStyle);
    return v === "#010203" || !/^#[0-9a-f]{6}$/i.test(v) ? null : v.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Text keeps the theme's colour except on a shape the DOT fills itself (`fillcolor`): there
 * the theme's light text on a light box (or dark on dark) would vanish, so its text gets dark
 * or light ink by the fill's brightness. Explicit `fontcolor`s are left alone.
 */
export function inkOnFills(root: Element, doc: Document): void {
  for (const g of Array.from(root.querySelectorAll("g.node, g.cluster"))) {
    // A node with a link (URL=) has its shape and text inside an <a>: look below it too.
    const shape = g.querySelector("polygon[fill], path[fill], ellipse[fill], rect[fill]");
    const fill = shape?.getAttribute("fill") ?? "";
    if (!fill || /^(none|transparent|white|#ffffff|#fff)$/i.test(fill)) continue;
    const hex = hexOf(fill, doc);
    if (!hex) continue;
    const [r, gg, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
    const light = 0.2126 * r + 0.7152 * gg + 0.0722 * b > 0.55;
    for (const t of Array.from(g.querySelectorAll("text"))) {
      const f = t.getAttribute("fill");
      if (!f || /^(black|#000000)$/i.test(f)) t.setAttribute("fill", light ? "#1c1b22" : "#f4f3f8");
    }
  }
}

export function createGraphvizClient(load: Load = defaultLoad, engine = "dot"): ClientPlugin {
  const viz = vizFor(load);
  return {
    name: "graphviz",
    async hydrate(element) {
      const doc = prepare(element, "graphviz");
      const source = sourceOf(element);
      const instance = await viz();
      const font = firstFamily(token(element, "--font-ui", ""), "Helvetica");
      try {
        element.replaceChildren(renderDot(instance, doc, source, `${font},Helvetica,Arial,sans-serif`, engine));
      } catch (error) {
        const m = message(error);
        element.replaceChildren(errorCard(doc, "Graphviz", m.text, source, m.line));
      }
    },
  };
}
