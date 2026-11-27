/**
 * `highlight`: the client half that colours code blocks (D84). It claims `pre > code` (and
 * `[data-self-plugin=highlight]` markers), replaces the code element's children with token
 * spans whose text is the code unchanged, and adds a bar with the language and a Copy
 * button. Highlighting is synchronous once this module is loaded, so a block is coloured in
 * the frame it is mounted.
 */

import type { ClientPlugin, HydrateContext } from "selfscribe/client";
import type { PluginSettings } from "../../types.js";
import { blockLabel, highlightHtml, parseInfo } from "./index.js";
import { ensureHighlightStyles } from "./styles.js";

const SVG = "http://www.w3.org/2000/svg";

/** Line numbers from the setting: `on`, `off`, or `long` (12 lines or more). */
export const LONG_BLOCK = 12;

function svgIcon(doc: Document, cls: string, paths: string[]): SVGElement {
  const svg = doc.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", cls);
  for (const d of paths) {
    const p = doc.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

async function copyText(doc: Document, text: string): Promise<boolean> {
  const nav = doc.defaultView?.navigator;
  try {
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall back below
  }
  try {
    const ta = doc.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    doc.body.appendChild(ta);
    ta.select();
    const ok = doc.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** The bar: a label drawn by CSS (no text nodes, so the block's text is still the code) and Copy. */
function bar(doc: Document, label: string, titled: boolean, copy: boolean, text: string): HTMLElement {
  const el = doc.createElement("div");
  el.className = "selfhl-bar";
  el.setAttribute("data-self-interactive", "");
  el.setAttribute("contenteditable", "false");
  el.setAttribute("data-label", label);
  if (titled) el.setAttribute("data-title", "");
  if (copy) {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "selfhl-copy";
    b.setAttribute("aria-label", "Copy code");
    b.title = "Copy code";
    b.append(
      svgIcon(doc, "selfhl-clip", ["M8 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z", "M9 2h6v4H9z"]),
      svgIcon(doc, "selfhl-ok", ["M20 6 9 17l-5-5"]),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    b.addEventListener("mousedown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void copyText(doc, text).then((ok) => {
        b.setAttribute("data-state", ok ? "done" : "failed");
        b.setAttribute("aria-label", ok ? "Copied" : "Copy code");
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(() => {
          b.removeAttribute("data-state");
          b.setAttribute("aria-label", "Copy code");
        }, 1600);
      });
    });
    el.appendChild(b);
  }
  return el;
}

/** Highlights one `code` element inside its `pre` (or builds them for a marker). */
export function highlightElement(element: Element, settings: PluginSettings = {}): void {
  const doc = element.ownerDocument;
  let code: Element;
  let pre: Element;
  if (element.tagName === "CODE" && element.parentElement?.tagName === "PRE") {
    code = element;
    pre = element.parentElement;
  } else {
    // A `-> highlight` marker: draw it as a code block.
    const text = element.textContent ?? "";
    pre = doc.createElement("pre");
    code = doc.createElement("code");
    const lang = element.getAttribute("lang");
    if (lang) code.setAttribute("lang", lang);
    code.textContent = text;
    pre.appendChild(code);
    element.replaceChildren(pre);
  }
  ensureHighlightStyles(element);
  const text = code.textContent ?? "";
  const info = parseInfo(code.getAttribute("lang") ?? "");
  const mode = typeof settings["numbers"] === "string" ? settings["numbers"] : "off";
  const count = text.replace(/\n$/, "").split("\n").length;
  const lines = info.lines ?? (mode === "on" || (mode === "long" && count >= LONG_BLOCK));
  const html = highlightHtml(text, info.lang, { lines, marked: info.marked });
  code.classList.add("selfhl");
  if (html !== null) code.innerHTML = html;
  pre.classList.add("selfhl-pre");
  pre.classList.toggle("selfhl-numbered", lines);
  const label = blockLabel(info);
  const copy = settings["copy"] !== false;
  pre.querySelector(":scope > .selfhl-bar")?.remove();
  if (label || copy) {
    pre.classList.toggle("selfhl-has-title", info.title !== null);
    pre.insertBefore(bar(doc, label, info.title !== null, copy, text), pre.firstChild);
  }
}

export function createHighlightClient(settings: PluginSettings = {}): ClientPlugin {
  return {
    name: "highlight",
    selector: "pre > code",
    hint: "<pre><code",
    hydrate(element: Element, _ctx: HydrateContext) {
      highlightElement(element, settings);
    },
  };
}
