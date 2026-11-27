/**
 * Defence in depth for 04 §4 ("no document can trigger a network fetch"): markup produced
 * by a third-party renderer from document text is parsed inertly (inside a `<template>`)
 * and stripped of anything that would load a resource before it reaches the page.
 */

const LOADING_ELEMENTS = "script,iframe,frame,object,embed,link,meta,base,img,image,video,audio,source,track,picture,feImage";
const URL_ATTRS = ["src", "srcset", "href", "xlink:href", "poster", "background", "data", "action", "formaction"];
const CSS_IMPORT = /@import[^;]*;?/gi;
const CSS_URL = /url\((?![\s'"]*#)[^)]*\)/gi;

/** Parse `html` without loading anything and return a fragment safe to insert. */
export function inertFragment(html: string, doc: Document): DocumentFragment {
  const template = doc.createElement("template");
  template.innerHTML = html;
  const fragment = template.content;
  stripExternalRefs(fragment);
  return fragment;
}

/** Remove resource-loading elements, external URL attributes, and CSS imports and URLs. */
export function stripExternalRefs(root: ParentNode): void {
  for (const el of Array.from(root.querySelectorAll(LOADING_ELEMENTS))) el.remove();
  for (const el of Array.from(root.querySelectorAll("*"))) {
    const isLink = el.localName === "a";
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
      } else if (URL_ATTRS.includes(name)) {
        const value = attr.value.trim();
        if (!value.startsWith("#") && !(isLink && isSafeLink(value))) el.removeAttribute(attr.name);
      } else if (name === "style") {
        el.setAttribute(attr.name, cleanCss(attr.value));
      }
    }
    if (el.localName === "style") el.textContent = cleanCss(el.textContent ?? "");
  }
}

function isSafeLink(value: string): boolean {
  // A link is followed only on a user's click; keep ordinary ones, drop script/data schemes.
  return !/^\s*(javascript|data|vbscript):/i.test(value);
}

function cleanCss(css: string): string {
  return css.replace(CSS_IMPORT, "").replace(CSS_URL, "none");
}
