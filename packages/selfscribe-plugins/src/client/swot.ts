/**
 * `swot`: strengths, weaknesses, opportunities and threats, in the usual two by two.
 *
 *   ```swot
 *   # The bakery on Mill Street
 *   Strengths
 *   A loyal local customer base
 *   The only bakery open before seven
 *   Weaknesses
 *   One oven, no spare
 *   Opportunities
 *   The new estate, 400 homes
 *   Threats
 *   A supermarket bakery counter | opening in June
 *   ```
 *
 * The four words, on a line of their own (any case, one or many, with or without a colon),
 * are headings, and the lines under each are its points. The points may also follow the
 * heading on its own line, after a colon and split by semicolons: `Weaknesses: one oven; no
 * parking`. ` | note` after a point is a small note under it, and `>` before a point lights
 * it. A line that starts `=>` is the conclusion, set under the grid. A `# Title` line first is
 * a caption.
 *
 * Strengths and weaknesses are on top (inside the organisation), opportunities and threats
 * below (outside it); what helps is on the left and what hurts on the right. A heading left
 * out is drawn as an empty panel. Without the plugin the block is its own text: four short
 * lists under their headings.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf, tone } from "./tones.js";

export type SwotKey = "s" | "w" | "o" | "t";
export interface SwotPoint { text: string; note: string; lit: boolean; line: number }
export interface SwotPanel { key: SwotKey; name: string; hint: string; given: boolean; points: SwotPoint[] }
export interface Swot {
  title: string;
  /** Strengths, weaknesses, opportunities, threats: always four, in that order. */
  panels: SwotPanel[];
  conclusion: string[];
  problems: { line: number; message: string }[];
}

const PANELS: [SwotKey, string, string][] = [
  ["s", "Strengths", "inside, helps"],
  ["w", "Weaknesses", "inside, hurts"],
  ["o", "Opportunities", "outside, helps"],
  ["t", "Threats", "outside, hurts"],
];
/** Green and amber for what is inside, blue and red for what is outside. */
const COLOURS: Record<SwotKey, string> = { s: "var(--ui-success,#2e9d5b)", w: "var(--ui-warning,#c98a1a)", o: tone(0), t: "var(--ui-danger,#d64545)" };
const HEADING =/^(strengths?|weakness(?:es)?|opportunit(?:y|ies)|threats?)\s*(?::\s*(.*))?$/i;

/** One point: `> ` lights it, a list bullet is dropped, and ` | note` is its note. */
export function pointOf(raw: string, line: number): SwotPoint | null {
  let t = raw.trim().replace(/^[-*•]\s+/, "");
  const lit = /^>\s+/.test(t);
  t = t.replace(/^>\s+/, "").replace(/^[-*•]\s+/, "");
  const [text = "", ...note] = t.split(/\s*\|\s*/);
  return text ? { text, note: note.filter(Boolean).join(" | "), lit, line } : null;
}

export function parseSwot(source: string): Swot {
  const out: Swot = { title: "", panels: PANELS.map(([key, name, hint]) => ({ key, name, hint, given: false, points: [] })), conclusion: [], problems: [] };
  let at: SwotPanel | null = null;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = titleOf(t);
    if (title !== null && !out.title && !at) {
      out.title = title;
      continue;
    }
    if (/^=>/.test(t)) {
      if (t.replace(/^=>\s*/, "")) out.conclusion.push(t.replace(/^=>\s*/, ""));
      continue;
    }
    const head = HEADING.exec(t);
    if (head) {
      at = out.panels.find((p) => p.key === (head[1] as string).charAt(0).toLowerCase()) as SwotPanel;
      at.given = true;
      for (const part of (head[2] ?? "").split(/\s*;\s*/)) {
        const p = pointOf(part, line);
        if (p) at.points.push(p);
      }
      continue;
    }
    if (!at) {
      out.problems.push({ line, message: `"${t}" comes before any heading: start with Strengths, Weaknesses, Opportunities or Threats on a line of its own, and put the points under it` });
      continue;
    }
    const p = pointOf(t, line);
    if (p) at.points.push(p);
  }
  return out;
}

export function drawSwot(doc: Document, element: Element, sw: Swot): void {
  element.textContent = "";
  if (sw.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, sw.title));
  const grid = h(doc, "div", { class: "selfp-sw-grid", role: "group", "aria-label": sw.title || "Strengths, weaknesses, opportunities and threats" });
  for (const p of sw.panels) {
    const n = p.points.length;
    const panel = h(doc, "div", { class: `selfp-sw-panel is-${p.key}${p.given ? "" : " is-empty"}`, role: "group", style: `--sw-c:${COLOURS[p.key]}`, "aria-label": `${p.name}, ${p.hint}: ${n ? `${n} ${n === 1 ? "point" : "points"}` : "none given"}` });
    panel.appendChild(h(doc, "div", { class: "selfp-sw-head" }, h(doc, "b", { class: "selfp-sw-name" }, p.name), h(doc, "span", { class: "selfp-sw-hint" }, p.hint)));
    if (n) {
      const list = h(doc, "ul", { class: "selfp-sw-list" });
      for (const pt of p.points) {
        const li = h(doc, "li", { class: pt.lit ? "is-lit" : undefined }, h(doc, "span", { class: "selfp-sw-text" }, pt.text));
        if (pt.note) li.appendChild(h(doc, "span", { class: "selfp-sw-note" }, pt.note));
        list.appendChild(li);
      }
      panel.appendChild(list);
    } else panel.appendChild(h(doc, "p", { class: "selfp-sw-none" }, "none given"));
    grid.appendChild(panel);
  }
  element.appendChild(grid);
  for (const c of sw.conclusion) element.appendChild(h(doc, "p", { class: "selfp-sw-so" }, c));
  if (sw.problems.length) {
    const first = sw.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${sw.problems.length > 1 ? ` (${sw.problems.length - 1} more)` : ""}`));
  }
}

export function createSwotClient(): ClientPlugin {
  return {
    name: "swot",
    hydrate(element) {
      const sw = parseSwot(sourceOf(element));
      // No heading at all: this is not a SWOT, and the text stays as it was written.
      if (!sw.panels.some((p) => p.given)) return;
      const doc = prepare(element, "swot");
      element.setAttribute("contenteditable", "false");
      drawSwot(doc, element, sw);
    },
  };
}
