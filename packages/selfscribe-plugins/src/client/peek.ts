/**
 * Previews on hover and focus for the engine's cross-references (D87-D89, D92): footnote
 * references, citations and equation references carry their target's text in `title`
 * (so static pages have a native tooltip). The client moves it into a small popover that
 * follows the theme, works with the keyboard (focus shows it, Escape hides it) and, for
 * equations, typesets the formula with KaTeX when the `math` plugin's peer is there.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h } from "./dom.js";
import { ensureStyles } from "./styles.js";

const POP_ID = "selfp-peek";
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let current: Element | null = null;

type Kind = "footnote" | "citation" | "equation";

function popover(doc: Document): HTMLElement {
  let pop = doc.getElementById(POP_ID);
  if (!pop) {
    pop = h(doc, "div", { id: POP_ID, class: "selfp selfp-peek", role: "tooltip", hidden: true });
    pop.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    pop.addEventListener("mouseleave", () => hide(doc));
    doc.body.appendChild(pop);
    doc.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hide(doc);
    });
  }
  return pop;
}

function hide(doc: Document, now = false): void {
  clearTimeout(hideTimer);
  const run = () => {
    const pop = doc.getElementById(POP_ID);
    if (pop) pop.hidden = true;
    current?.removeAttribute("aria-describedby");
    current = null;
  };
  if (now) run();
  else hideTimer = setTimeout(run, 120);
}

async function typeset(target: HTMLElement, tex: string): Promise<void> {
  try {
    const katex = (await import("katex")) as unknown as { default?: { renderToString: (s: string, o: object) => string }; renderToString?: (s: string, o: object) => string };
    const render = katex.default?.renderToString ?? katex.renderToString;
    if (!render) return;
    target.innerHTML = render(tex, { displayMode: true, throwOnError: false, output: "mathml" });
  } catch {
    // KaTeX is optional: the TeX source stays.
  }
}

function show(anchor: HTMLElement, kind: Kind, texts: string[]): void {
  const doc = anchor.ownerDocument;
  const pop = popover(doc);
  clearTimeout(hideTimer);
  pop.replaceChildren();
  pop.className = `selfp selfp-peek selfp-peek-${kind}`;
  for (const t of texts) {
    const row = h(doc, "div", { class: "selfp-peek-row" }, t);
    pop.appendChild(row);
    if (kind === "equation") {
      row.classList.add("selfp-peek-tex");
      void typeset(row, t);
    }
  }
  pop.hidden = false;
  current = anchor;
  anchor.setAttribute("aria-describedby", POP_ID);
  const r = anchor.getBoundingClientRect();
  const view = doc.defaultView;
  const vw = view?.innerWidth ?? 1024;
  const vh = view?.innerHeight ?? 768;
  pop.style.maxWidth = `${Math.min(420, vw - 24)}px`;
  const pw = pop.offsetWidth || 320;
  const ph = pop.offsetHeight || 60;
  const left = Math.max(12, Math.min(r.left + r.width / 2 - pw / 2, vw - pw - 12));
  const below = r.bottom + 8 + ph < vh || r.top < ph + 16;
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(below ? r.bottom + 8 : r.top - ph - 8)}px`;
}

/** The previews of one element: `[anchor, text]` for each link with a title. */
function wire(element: Element, kind: Kind): void {
  const links = element.tagName === "A" ? [element] : Array.from(element.querySelectorAll("a[title]"));
  for (const link of links) {
    const text = link.getAttribute("title");
    if (!text) continue;
    link.removeAttribute("title");
    link.setAttribute("data-selfp-peek", text);
    const a = link as HTMLElement;
    const open = () => show(a, kind, [text]);
    a.addEventListener("mouseenter", open);
    a.addEventListener("focus", open);
    a.addEventListener("mouseleave", () => hide(a.ownerDocument));
    a.addEventListener("blur", () => hide(a.ownerDocument));
  }
}

/** The client half for footnote references, citations or equation references. */
export function createPeekClient(name: "footnote" | "citation" | "equation"): ClientPlugin {
  return {
    name,
    hydrate(element) {
      ensureStyles(element.ownerDocument, element);
      wire(element, name);
    },
  };
}

/** Test hook: hides the popover now. */
export function hidePeek(doc: Document): void {
  hide(doc, true);
}
