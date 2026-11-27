/**
 * `callout`: notes, tips and warnings with an icon (D92). Two spellings reach it:
 *
 * - a block `::: KIND Title` … `:::` (the marker holds the rendered body, `kind` the opener's
 *   words); `::: KIND- Title` starts folded, `::: KIND+ Title` foldable and open;
 * - GitHub's `> [!NOTE]` as the first line of a quote (the marker holds `NOTE` and sits first
 *   in the `blockquote`, which becomes the callout).
 *
 * Without the plugin both stay readable: a block of text, or a quote whose first line is the
 * kind.
 */

import type { ClientPlugin } from "selfscribe/client";
import { ensureStyles } from "./styles.js";
import { SVG_NS } from "./dom.js";

interface Kind {
  label: string;
  tone: "info" | "success" | "accent" | "warning" | "danger" | "muted";
  icon: string[];
}

const I = {
  info: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M12 16v-4", "M12 8h.01"],
  tip: ["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5", "M9 18h6", "M10 22h4"],
  check: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "m9 12 2 2 4-4"],
  question: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17h.01"],
  warning: ["M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z", "M12 9v4", "M12 17h.01"],
  important: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z", "M12 7v4", "M12 15h.01"],
  danger: ["M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9Z", "M12 8v4", "M12 16h.01"],
  bug: ["m8 2 1.9 1.9", "M14.1 3.9 16 2", "M9 7.1v-1a3 3 0 1 1 6 0v1", "M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6", "M12 20v-9", "M6.5 13H3", "M21 13h-3.5"],
  example: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  quote: ["M3 21c3 0 7-1 7-8V5c0-1.2-.8-2-2-2H4c-1.3 0-2 .8-2 2v6c0 1.3.8 2 2 2h3c0 4-2 5-4 5Z", "M14 21c3 0 7-1 7-8V5c0-1.2-.8-2-2-2h-4c-1.3 0-2 .8-2 2v6c0 1.3.8 2 2 2h3c0 4-2 5-4 5Z"],
  chevron: ["m6 9 6 6 6-6"],
};

/** Kinds and their aliases (Docusaurus, Obsidian and GitHub names). */
export const KINDS: Readonly<Record<string, Kind>> = {
  note: { label: "Note", tone: "info", icon: I.info },
  info: { label: "Info", tone: "info", icon: I.info },
  abstract: { label: "Summary", tone: "info", icon: I.example },
  summary: { label: "Summary", tone: "info", icon: I.example },
  tip: { label: "Tip", tone: "success", icon: I.tip },
  hint: { label: "Hint", tone: "success", icon: I.tip },
  success: { label: "Success", tone: "success", icon: I.check },
  done: { label: "Done", tone: "success", icon: I.check },
  question: { label: "Question", tone: "accent", icon: I.question },
  faq: { label: "FAQ", tone: "accent", icon: I.question },
  important: { label: "Important", tone: "accent", icon: I.important },
  example: { label: "Example", tone: "accent", icon: I.example },
  warning: { label: "Warning", tone: "warning", icon: I.warning },
  caution: { label: "Caution", tone: "warning", icon: I.warning },
  attention: { label: "Attention", tone: "warning", icon: I.warning },
  danger: { label: "Danger", tone: "danger", icon: I.danger },
  error: { label: "Error", tone: "danger", icon: I.danger },
  failure: { label: "Failure", tone: "danger", icon: I.danger },
  bug: { label: "Bug", tone: "danger", icon: I.bug },
  quote: { label: "Quote", tone: "muted", icon: I.quote },
  cite: { label: "Quote", tone: "muted", icon: I.quote },
};

function icon(doc: Document, paths: readonly string[], cls: string): SVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: cls })) {
    svg.setAttribute(k, v);
  }
  for (const d of paths) {
    const p = doc.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

/** `KIND[+-] Title words` → kind key, fold state and title. */
export function parseKind(words: string): { key: string; kind: Kind; fold: "open" | "closed" | null; title: string } {
  const m = /^\s*([A-Za-z][\w-]*?)([+-])?(?:\s+([\s\S]*))?$/.exec(words) ?? [];
  const raw = (m[1] ?? "note").toLowerCase();
  const kind = KINDS[raw] ?? { label: raw.charAt(0).toUpperCase() + raw.slice(1), tone: "info" as const, icon: I.info };
  const fold = m[2] === "-" ? "closed" : m[2] === "+" ? "open" : null;
  const title = (m[3] ?? "").trim();
  return { key: raw, kind, fold, title };
}

let calloutCount = 0;

/** Turns `box` into a callout: classes, a heading row, and a body holding `content`. */
function decorate(box: HTMLElement, words: string, content: Node[]): void {
  const doc = box.ownerDocument;
  const { key, kind, fold, title } = parseKind(words);
  box.classList.add("selfp-callout", `selfp-tone-${kind.tone}`, `selfp-callout-${key}`);
  box.setAttribute("role", "note");
  const id = `selfp-callout-${++calloutCount}`;
  const head = doc.createElement(fold ? "button" : "div");
  head.className = "selfp-callout-head";
  head.appendChild(icon(doc, kind.icon, "selfp-callout-icon"));
  const label = doc.createElement("span");
  label.className = "selfp-callout-title";
  label.textContent = title || kind.label;
  head.appendChild(label);
  const body = doc.createElement("div");
  body.className = "selfp-callout-body";
  body.id = id;
  body.append(...content);
  if (fold) {
    head.setAttribute("type", "button");
    head.appendChild(icon(doc, I.chevron, "selfp-callout-chevron"));
    const set = (open: boolean) => {
      head.setAttribute("aria-expanded", String(open));
      body.hidden = !open;
      box.classList.toggle("selfp-callout-closed", !open);
    };
    head.setAttribute("aria-controls", id);
    set(fold === "open");
    head.addEventListener("click", (e) => {
      e.preventDefault();
      set(head.getAttribute("aria-expanded") !== "true");
    });
  }
  box.replaceChildren(head, body);
}

export function createCalloutClient(): ClientPlugin {
  return {
    name: "callout",
    hydrate(element) {
      ensureStyles(element.ownerDocument, element);
      const el = element as HTMLElement;
      const quote = el.parentElement;
      if (quote && quote.tagName === "BLOCKQUOTE" && quote.firstElementChild === el) {
        // GitHub: `> [!NOTE]` then the quote's lines.
        const words = (el.textContent ?? "").trim();
        el.remove();
        const rest = Array.from(quote.childNodes);
        decorate(quote, words, rest);
        el.hidden = true;
        quote.prepend(el);
        return;
      }
      const words = el.getAttribute("kind") ?? (el.getAttribute("data-kind") || "note");
      el.classList.add("selfp");
      decorate(el, words, Array.from(el.childNodes));
    },
  };
}
