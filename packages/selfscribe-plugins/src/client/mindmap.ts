/**
 * `mindmap` (v1.7): an indented list drawn as a map that branches left to right. Each line is
 * a node, and its indentation says whose child it is (list bullets are allowed and dropped):
 *
 *   Trip to Lisbon
 *     Pack
 *       Passport
 *     Book
 *
 * One top-level line is the root. With several, a `# Title` line (or "Mind map") joins them.
 * Clicking a node, or Enter on it, folds or unfolds its branch; that is view state only, so
 * nothing is written back. Labels are text nodes: nothing in the text becomes markup.
 */

import type { ClientPlugin } from "selfscribe/client";
import { errorCard, h, prepare, s, sourceOf } from "./dom.js";

export interface MindNode {
  text: string;
  children: MindNode[];
}

/** The tree of a mindmap block, or `null` when it has no nodes. */
export function parseMindmap(text: string): MindNode | null {
  let title = "";
  const tops: MindNode[] = [];
  // The open nodes, deepest last, with the indentation each was written at.
  const stack: { indent: number; node: MindNode }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === "" || raw.trim().startsWith("//")) continue;
    const m = /^([ \t]*)(?:[-*+]\s+)?(.*)$/.exec(raw);
    const lead = m?.[1] ?? "";
    const label = (m?.[2] ?? "").trim();
    if (lead === "" && /^#\s/.test(label) && tops.length === 0 && !title) {
      title = label.replace(/^#+\s*/, "");
      continue;
    }
    const indent = lead.replace(/\t/g, "    ").length;
    const node: MindNode = { text: label, children: [] };
    while (stack.length > 0 && (stack[stack.length - 1]?.indent ?? 0) >= indent) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.node.children.push(node);
    else tops.push(node);
    stack.push({ indent, node });
  }
  if (tops.length === 0) return title ? { text: title, children: [] } : null;
  if (tops.length === 1 && !title) return tops[0] ?? null;
  return { text: title || "Mind map", children: tops };
}

interface Placed {
  node: MindNode;
  path: string;
  depth: number;
  branch: number;
  x: number;
  y: number;
  w: number;
  label: string;
  folded: boolean;
  parent: Placed | null;
  kids: Placed[];
}

const ROW = 34;
const GAP = 44;
const MAX_CHARS = 36;
/** A width for a label without measuring (the page may not be laid out yet). */
const widthOf = (label: string, depth: number) => Math.round(label.length * (depth === 0 ? 8.4 : 7.2) + (depth === 0 ? 32 : 22));
const clip = (t: string) => (t.length > MAX_CHARS ? `${t.slice(0, MAX_CHARS - 1).trimEnd()}…` : t);

/** Positions of the visible nodes: leaves one row apart, parents centred on their children. */
export function layoutMindmap(root: MindNode, folded: ReadonlySet<string>): { nodes: Placed[]; width: number; height: number } {
  const all: Placed[] = [];
  let row = 0;
  const colWidth: number[] = [];
  const place = (node: MindNode, path: string, depth: number, branch: number, parent: Placed | null): Placed => {
    const label = clip(node.text);
    const p: Placed = { node, path, depth, branch, x: 0, y: 0, w: widthOf(label, depth), label, folded: folded.has(path) && node.children.length > 0, parent, kids: [] };
    all.push(p);
    colWidth[depth] = Math.max(colWidth[depth] ?? 0, p.w);
    if (node.children.length === 0 || p.folded) {
      p.y = row++ * ROW;
    } else {
      p.kids = node.children.map((c, i) => place(c, `${path}.${i}`, depth + 1, depth === 0 ? i : branch, p));
      p.y = ((p.kids[0]?.y ?? 0) + (p.kids[p.kids.length - 1]?.y ?? 0)) / 2;
    }
    return p;
  };
  place(root, "0", 0, 0, null);
  const colX: number[] = [];
  let x = 0;
  for (let d = 0; d < colWidth.length; d++) {
    colX[d] = x;
    x += (colWidth[d] ?? 0) + GAP;
  }
  for (const p of all) p.x = colX[p.depth] ?? 0;
  return { nodes: all, width: Math.max(1, x - GAP), height: Math.max(1, row) * ROW };
}

export function createMindmapClient(): ClientPlugin {
  return {
    name: "mindmap",
    hydrate(element) {
      const doc = prepare(element, "mindmap");
      const src = sourceOf(element);
      const tree = parseMindmap(src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      if (!tree) {
        element.replaceChildren(errorCard(doc, "Mind map", "Write one idea per line, and indent a line to make it a branch of the one above.", src));
        return;
      }
      const folded = new Set<string>();
      let focusPath = "0";
      const canvas = h(doc, "div", { class: "selfp-canvas selfp-mm-canvas" });
      const figure = h(doc, "figure", { class: "selfp-figure selfp-mm" }, canvas);

      const draw = (): void => {
        const { nodes, width, height } = layoutMindmap(tree, folded);
        const pad = 6;
        const svg = s(doc, "svg", { class: "selfp-mm-svg", viewBox: `${-pad} ${-ROW / 2 - pad} ${width + pad * 2} ${height + pad * 2}`, width: width + pad * 2, height: height + pad * 2, role: "group", "aria-label": `Mind map: ${tree.text}` });
        const edges = s(doc, "g", { class: "selfp-mm-edges", "aria-hidden": "true" });
        const boxes = s(doc, "g", { class: "selfp-mm-nodes" });
        for (const p of nodes) {
          const tone = `selfp-mm-b${(p.branch % 6) + 1}`;
          if (p.parent) {
            const x1 = p.parent.x + p.parent.w;
            const y1 = p.parent.y;
            const mid = (x1 + p.x) / 2;
            edges.appendChild(s(doc, "path", { class: `selfp-mm-edge ${tone}`, d: `M${x1} ${y1} C${mid} ${y1} ${mid} ${p.y} ${p.x} ${p.y}` }));
          }
          const hasKids = p.node.children.length > 0;
          const g = s(doc, "g", {
            class: `selfp-mm-node selfp-mm-d${Math.min(p.depth, 2)} ${tone}${p.folded ? " is-folded" : ""}`,
            transform: `translate(${p.x} ${p.y})`,
            tabindex: p.path === focusPath ? 0 : -1,
            role: hasKids ? "button" : "img",
            "aria-label": p.node.text,
            "aria-expanded": hasKids ? String(!p.folded) : undefined,
            "data-path": p.path,
          });
          if (p.label !== p.node.text) g.appendChild(s(doc, "title", {}, p.node.text));
          const hgt = p.depth === 0 ? 30 : 24;
          g.appendChild(s(doc, "rect", { class: "selfp-mm-box", x: 0, y: -hgt / 2, width: p.w, height: hgt, rx: hgt / 2 }));
          g.appendChild(s(doc, "text", { class: "selfp-mm-label", x: p.w / 2, y: 0, "text-anchor": "middle", "dominant-baseline": "central" }, p.label));
          if (p.folded) {
            const n = String(count(p.node));
            g.appendChild(s(doc, "circle", { class: "selfp-mm-badge", cx: p.w + 11, cy: 0, r: 9 }));
            g.appendChild(s(doc, "text", { class: "selfp-mm-badge-n", x: p.w + 11, y: 0, "text-anchor": "middle", "dominant-baseline": "central" }, n.length > 2 ? "99" : n));
          }
          boxes.appendChild(g);
        }
        svg.append(edges, boxes);
        canvas.replaceChildren(svg);
      };

      const nodeOf = (t: EventTarget | null): SVGGElement | null => ((t as Element | null)?.closest?.(".selfp-mm-node") as SVGGElement | null) ?? null;
      const focus = (path: string): void => {
        focusPath = path;
        draw();
        (canvas.querySelector(`[data-path="${path}"]`) as SVGGElement | null)?.focus();
      };
      const toggle = (path: string): void => {
        if (!childrenAt(tree, path)?.length) return;
        if (folded.has(path)) folded.delete(path);
        else folded.add(path);
        focus(path);
      };
      canvas.addEventListener("click", (e) => {
        const g = nodeOf(e.target);
        if (g) toggle(g.getAttribute("data-path") ?? "");
      });
      canvas.addEventListener("keydown", (e) => {
        const k = e as KeyboardEvent;
        const g = nodeOf(k.target);
        if (!g) return;
        const path = g.getAttribute("data-path") ?? "0";
        const parts = path.split(".");
        const last = Number(parts[parts.length - 1]);
        const parent = parts.slice(0, -1).join(".");
        const siblings = parent ? (childrenAt(tree, parent)?.length ?? 0) : 1;
        let next: string | null = null;
        if (k.key === "Enter" || k.key === " ") {
          toggle(path);
          k.preventDefault();
          return;
        }
        if (k.key === "ArrowLeft" && parent) next = parent;
        else if (k.key === "ArrowRight" && childrenAt(tree, path)?.length) {
          if (folded.has(path)) folded.delete(path);
          next = `${path}.0`;
        } else if (k.key === "ArrowDown" && parent && last + 1 < siblings) next = `${parent}.${last + 1}`;
        else if (k.key === "ArrowUp" && parent && last > 0) next = `${parent}.${last - 1}`;
        else return;
        k.preventDefault();
        focus(next);
      });
      draw();
      element.replaceChildren(figure);
    },
  };
}

/** The children of the node at `path` (`0.2.1`). */
function childrenAt(root: MindNode, path: string): MindNode[] | undefined {
  let node: MindNode | undefined = root;
  for (const i of path.split(".").slice(1)) node = node?.children[Number(i)];
  return node?.children;
}

/** How many nodes hang below `node`. */
function count(node: MindNode): number {
  return node.children.reduce((n, c) => n + 1 + count(c), 0);
}
