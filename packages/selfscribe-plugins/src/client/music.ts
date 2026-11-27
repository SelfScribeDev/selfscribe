/**
 * `music`: ABC notation engraved with abcjs (an optional peer loaded on the first marked
 * element). abcjs measures text while drawing, so each tune is drawn into an invisible
 * scratch box attached to the page; the result is copied through the inert sanitizer.
 * Playback is off: abcjs' synthesiser fetches sound fonts from the network.
 */

import { inertFragment, lazyPeer, type ClientPlugin } from "selfscribe/client";
import { errorCard, h, layoutWidth, prepare, sourceOf } from "./dom.js";

interface TuneObject {
  lines?: unknown[];
  warnings?: string[];
}
interface Abcjs {
  renderAbc(target: HTMLElement | HTMLElement[], code: string, params?: Record<string, unknown>): TuneObject[];
}
type Load = () => Promise<unknown>;

const isAbcjs = (m: unknown): m is Abcjs =>
  typeof m === "object" && m !== null && typeof (m as { renderAbc?: unknown }).renderAbc === "function";

const defaultLoad: Load = () => import("abcjs");

/** Splits a block into tunes at `X:` lines (a block without one is a single tune). */
export function splitTunes(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const tunes: string[][] = [];
  let cur: string[] = [];
  for (const line of lines) {
    if (/^X:/.test(line) && cur.some((l) => l.trim() !== "")) {
      tunes.push(cur);
      cur = [];
    }
    cur.push(line);
  }
  if (cur.some((l) => l.trim() !== "")) tunes.push(cur);
  return tunes.map((t) => t.join("\n"));
}

function stripWarning(w: string): string {
  // abcjs formats warnings as HTML with the offending character in a span.
  const tmp = w.replace(/<[^>]*>/g, "");
  return tmp.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
}

export function renderMusic(abcjs: Abcjs, doc: Document, source: string, width: number): HTMLElement {
  const tunes = splitTunes(source);
  const scratch = h(doc, "div", {
    "aria-hidden": "true",
    style: `position:absolute;left:-10000px;top:0;visibility:hidden;width:${Math.round(width)}px`,
  });
  (doc.body ?? doc.documentElement).appendChild(scratch);
  const targets = tunes.map(() => scratch.appendChild(h(doc, "div")));
  let result: TuneObject[];
  try {
    result = abcjs.renderAbc(
      targets.length > 0 ? targets : [scratch.appendChild(h(doc, "div"))],
      source,
      {
        add_classes: true,
        foregroundColor: "currentColor",
        responsive: "resize",
        staffwidth: Math.max(280, Math.min(760, width - 24)),
        paddingtop: 6,
        paddingbottom: 6,
        paddingleft: 4,
        paddingright: 4,
        wrap: { minSpacing: 1.6, maxSpacing: 2.7, preferredMeasuresPerLine: 4 },
        format: { titlefont: "\"Source Serif 4 Variable\", Georgia, serif 19", subtitlefont: "Georgia 14", composerfont: "Georgia italic 12" },
      },
    );
    const figure = h(doc, "figure", { class: "selfp-figure selfp-score" });
    const drawn = targets.filter((t) => t.querySelector("svg"));
    if (drawn.length === 0) throw new Error("abcjs drew nothing: is there a K: (key) line and some notes?");
    for (const t of drawn) {
      const frag = inertFragment(t.innerHTML, doc);
      const svg = frag.querySelector("svg");
      if (svg) {
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", "Sheet music");
        // abcjs' responsive mode positions the SVG absolutely inside a padded wrapper;
        // keep the viewBox and let the SVG flow instead.
        const vw = Number(svg.getAttribute("width")) || 0;
        const vh = Number(svg.getAttribute("height")) || 0;
        if (!svg.getAttribute("viewBox") && vw > 0 && vh > 0) svg.setAttribute("viewBox", `0 0 ${vw} ${vh}`);
        svg.removeAttribute("style");
        svg.removeAttribute("width");
        svg.removeAttribute("height");
        svg.style.width = "100%";
        svg.style.height = "auto";
        figure.appendChild(h(doc, "div", { class: "selfp-canvas selfp-score-page" }, svg));
      }
    }
    const warnings = result.flatMap((r) => r.warnings ?? []).map(stripWarning).filter(Boolean);
    if (warnings.length > 0) {
      const list = h(doc, "ul");
      for (const w of warnings.slice(0, 8)) list.appendChild(h(doc, "li", undefined, w));
      figure.appendChild(
        h(
          doc,
          "details",
          { class: "selfp-warnings" },
          h(doc, "summary", undefined, warnings.length === 1 ? "1 notation warning" : `${warnings.length} notation warnings`),
          list,
        ),
      );
    }
    return figure;
  } finally {
    scratch.remove();
  }
}

export function createMusicClient(load: Load = defaultLoad): ClientPlugin {
  const peer = lazyPeer("abcjs", load, isAbcjs);
  return {
    name: "music",
    async hydrate(element) {
      const doc = prepare(element, "music");
      const source = sourceOf(element);
      const abcjs = await peer();
      // The laid-out width, not the width on screen: a card's picture of the page is the page
      // scaled down, and the tune must be engraved for the page's column, not the card's.
      const width = layoutWidth(element) || 680;
      try {
        element.replaceChildren(renderMusic(abcjs, doc, source, width));
      } catch (error) {
        element.replaceChildren(errorCard(doc, "Music (ABC)", error instanceof Error ? error.message : String(error), source));
      }
    },
  };
}
