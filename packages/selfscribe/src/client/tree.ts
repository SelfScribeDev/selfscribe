/**
 * Builds DOM from the element tree (D114) with `createElement` and `setAttribute`: no HTML
 * string ever reaches `innerHTML`, so pages with a strict CSP or a review that forbids it (an
 * Obsidian plugin) can show Selfscribe output. SVG and MathML get their namespaces. As a second
 * guard on top of the engine's own sanitising, `on…` attributes are dropped, URLs in `href`,
 * `src`, `action`, `formaction` and `xlink:href` must not be `javascript:`, `vbscript:` or
 * `data:` (pictures keep `data:image/…`), and a `<script>` is kept only as data
 * (`application/json`, `application/ld+json`), which a browser never runs.
 */

import type { TreeNode } from "../types.js";

const SVG = "http://www.w3.org/2000/svg";
const MATHML = "http://www.w3.org/1998/Math/MathML";
const XLINK = "http://www.w3.org/1999/xlink";
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "xlink:href", "poster", "cite"]);

export interface BuildOptions {
  /** Leave out `<style>` elements (a host that places the CSS itself, e.g. adoptedStyleSheets). */
  styles?: boolean;
  /** Called for each element before it is added; return false to leave it (and its children) out. */
  filter?(tag: string, attrs: Record<string, string>): boolean;
}

/** False for script URLs, and for `data:` other than a picture in a picture's attribute. */
function safeUrl(value: string, tag: string): boolean {
  // Browsers ignore control characters and spaces inside a scheme.
  const v = value.replace(/[\u0000-\u0020]/g, "").toLowerCase();
  if (v.startsWith("javascript:") || v.startsWith("vbscript:")) return false;
  if (v.startsWith("data:")) return ["img", "source", "image", "video"].includes(tag) && v.startsWith("data:image/");
  return true;
}

function build(node: TreeNode, doc: Document, ns: string | null, opts: BuildOptions): Node | null {
  if (typeof node === "string") return doc.createTextNode(node);
  const [tag, attrs, ...children] = node;
  const lower = tag.toLowerCase();
  if (lower === "script" && !/^application\/(ld\+)?json$/i.test(attrs.type ?? "")) return null;
  if (lower === "style" && opts.styles === false) return null;
  if (opts.filter && !opts.filter(tag, attrs)) return null;
  const space = lower === "svg" ? SVG : lower === "math" ? MATHML : ns;
  const el = space ? doc.createElementNS(space, tag) : doc.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (/^on/i.test(name)) continue;
    if (URL_ATTRS.has(name.toLowerCase()) && !safeUrl(value, lower)) continue;
    try {
      if (name.startsWith("xlink:")) el.setAttributeNS(XLINK, name, value);
      else el.setAttribute(name, value);
    } catch {
      // An attribute name the DOM refuses: left out.
    }
  }
  // Inside SVG a foreignObject holds HTML again.
  const inner = space === SVG && lower === "foreignobject" ? null : space;
  const target = lower === "template" ? (el as HTMLTemplateElement).content : el;
  for (const c of children) {
    const child = build(c, doc, inner, opts);
    if (child) target.appendChild(child);
  }
  return el;
}

/** The nodes as a fragment of `doc` (default: the current document). */
export function buildDom(nodes: readonly TreeNode[], doc: Document = document, options: BuildOptions = {}): DocumentFragment {
  const frag = doc.createDocumentFragment();
  for (const n of nodes) {
    const node = build(n, doc, null, options);
    if (node) frag.appendChild(node);
  }
  return frag;
}
