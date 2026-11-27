/**
 * Element builders, with nothing behind them (no stylesheet, no other module): text always
 * goes in as text, never as markup. `dom.ts` hands them on with the rest of the DOM helpers;
 * code that must stay small on its own (the TikZ renderer) takes them from here.
 */

export const SVG_NS = "http://www.w3.org/2000/svg";

export type Attrs = Record<string, string | number | boolean | undefined | null>;
export type Child = Node | string | null | undefined | false;

function setAttrs(el: Element, attrs: Attrs | undefined): void {
  if (!attrs) return;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    el.setAttribute(k, v === true ? "" : String(v));
  }
}

function append(el: Element, children: Child[]): void {
  const doc = el.ownerDocument;
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === "string" ? doc.createTextNode(c) : c);
  }
}

/** `<tag attrs>children</tag>` in `doc`; strings become text nodes. */
export function h(doc: Document, tag: string, attrs?: Attrs, ...children: Child[]): HTMLElement {
  const el = doc.createElement(tag);
  setAttrs(el, attrs);
  append(el, children);
  return el;
}

/** An SVG element. */
export function s(doc: Document, tag: string, attrs?: Attrs, ...children: Child[]): SVGElement {
  const el = doc.createElementNS(SVG_NS, tag) as SVGElement;
  setAttrs(el, attrs);
  append(el, children);
  return el;
}
