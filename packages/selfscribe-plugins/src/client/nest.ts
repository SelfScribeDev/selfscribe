/**
 * `nest`: what is inside what. An indented outline drawn as boxes inside boxes.
 *
 *   ```nest
 *   Your laptop
 *     Browser
 *       Tab | one page
 *       Extension
 *     Editor
 *   The data centre
 *     Load balancer
 *     App servers | three of them
 *   ```
 *
 * Indent a line to put it inside the line above. Everything after ` | ` is a small note.
 * A thing with nothing inside it is a tile; a thing that holds others is a box with its name
 * on top and its contents side by side, wrapping where the page ends. A `# Title` line first
 * is a caption.
 *
 * Without the plugin the block is its own text: an indented list.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export interface NestNode {
  name: string;
  note: string;
  kids: NestNode[];
  line: number;
}

export interface Nest {
  title: string;
  roots: NestNode[];
}

export function parseNest(source: string): Nest {
  const out: Nest = { title: "", roots: [] };
  // The open boxes, outermost first, each with the indent of its own line.
  const open: { indent: number; node: NestNode }[] = [];
  for (const { text, line } of linesOf(source)) {
    if (out.roots.length === 0 && !out.title) {
      const title = titleOf(text.trim());
      if (title !== null) {
        out.title = title;
        continue;
      }
    }
    const indent = text.length - text.trimStart().length;
    const [name = "", ...note] = cellsOf(text.trim().replace(/^[-*]\s+/, ""));
    if (!name) continue;
    const node: NestNode = { name, note: note.join(" | "), kids: [], line };
    while (open.length && (open[open.length - 1] as { indent: number }).indent >= indent) open.pop();
    const parent = open[open.length - 1]?.node;
    (parent ? parent.kids : out.roots).push(node);
    open.push({ indent, node });
  }
  return out;
}

/** How many things a box holds, itself not counted. */
export const countNest = (n: NestNode): number => n.kids.reduce((sum, k) => sum + 1 + countNest(k), 0);

function drawNode(doc: Document, n: NestNode, depth: number): HTMLElement {
  const said = `${n.name}${n.note ? `, ${n.note}` : ""}`;
  if (n.kids.length === 0) {
    const leaf = h(doc, "div", { class: "selfp-ns-leaf", role: "treeitem", "aria-label": said });
    leaf.appendChild(h(doc, "span", { class: "selfp-ns-name", "aria-hidden": "true" }, n.name));
    if (n.note) leaf.appendChild(h(doc, "span", { class: "selfp-ns-note", "aria-hidden": "true" }, n.note));
    return leaf;
  }
  const box = h(doc, "div", { class: "selfp-ns-box", role: "treeitem", "aria-label": `${said}, holding ${countNest(n)}`, "data-depth": Math.min(depth, 3) });
  const head = h(doc, "div", { class: "selfp-ns-head", "aria-hidden": "true" });
  head.appendChild(h(doc, "b", { class: "selfp-ns-name" }, n.name));
  if (n.note) head.appendChild(h(doc, "span", { class: "selfp-ns-note" }, n.note));
  box.appendChild(head);
  const kids = h(doc, "div", { class: "selfp-ns-kids", role: "group" });
  for (const k of n.kids) kids.appendChild(drawNode(doc, k, depth + 1));
  box.appendChild(kids);
  return box;
}

export function drawNest(doc: Document, element: Element, nest: Nest): void {
  element.textContent = "";
  if (nest.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, nest.title));
  const root = h(doc, "div", { class: "selfp-ns-root", role: "tree", "aria-label": nest.title || "What is inside what" });
  nest.roots.forEach((n, i) => {
    const el = drawNode(doc, n, 0);
    el.setAttribute("style", `--ns-c:${tone(i)}`);
    root.appendChild(el);
  });
  element.appendChild(root);
}

export function createNestClient(): ClientPlugin {
  return {
    name: "nest",
    hydrate(element) {
      const nest = parseNest(sourceOf(element));
      if (nest.roots.length === 0) return;
      const doc = prepare(element, "nest");
      element.setAttribute("contenteditable", "false");
      drawNest(doc, element, nest);
    },
  };
}
