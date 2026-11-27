/**
 * A concept block's own stylesheet, added the first time the block is used on a page (and in
 * the shadow root it is drawn in, when there is one). The shared stylesheet holds what every
 * plugin needs; a block's own rules are not paid for by pages that never draw it.
 */

import type { ClientPlugin } from "selfscribe/client";
import { fillFields } from "./fields.js";

const idOf = (name: string): string => `selfscribe-plugins-block-${name}`;

/**
 * On paper, for every block alike: a block is kept whole on one page where it fits, its caption
 * stays with it, and it stays with the sentence that introduces it (so a heading and its
 * sentence are not left at the foot of a page while the picture goes to the next).
 */
export const printRules = (name: string): string =>
  `@media print{.selfp-${name}{break-inside:avoid;break-before:avoid}.selfp-${name} .selfp-cap{break-after:avoid}}`;

export function ensureBlockStyle(el: Element, name: string, css: string): void {
  const doc = el.ownerDocument;
  const id = idOf(name);
  const add = (parent: ParentNode & Node): void => {
    const style = doc.createElement("style");
    style.id = id;
    // The mark an exported page and the app's preview collect plugin styles by.
    style.setAttribute("data-selfscribe-plugins", name);
    style.textContent = css + printRules(name);
    parent.appendChild(style);
  };
  if (!doc.getElementById(id)) add(doc.head ?? doc.documentElement);
  const root = el.getRootNode();
  if (root !== doc && root.nodeType === 11 && !(root as ShadowRoot).querySelector(`style#${id}`)) add(root as ShadowRoot);
}

/** `client`, with its stylesheet put in place before it draws. */
export function styled(name: string, css: string, client: ClientPlugin): ClientPlugin {
  return {
    ...client,
    hydrate(element, ctx) {
      ensureBlockStyle(element, name, css);
      // The document's own values (`{{name}}`) are in the text before the block reads it.
      fillFields(element);
      return client.hydrate(element, ctx);
    },
  };
}
