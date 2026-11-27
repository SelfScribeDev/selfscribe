/**
 * `spoiler`: `||hidden text||` covered until the reader clicks it or presses Enter (D92).
 * The text is in the page all along (it is the document's); only its look changes. Block
 * details use the `details` element with a summary (D86) and need no client.
 */

import type { ClientPlugin } from "selfscribe/client";
import { ensureStyles } from "./styles.js";

export function createSpoilerClient(): ClientPlugin {
  return {
    name: "spoiler",
    hydrate(element) {
      ensureStyles(element.ownerDocument, element);
      const el = element as HTMLElement;
      el.classList.add("selfp-spoiler");
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.setAttribute("aria-pressed", "false");
      el.setAttribute("aria-label", "Spoiler: press to reveal");
      el.setAttribute("data-self-interactive", "");
      el.setAttribute("contenteditable", "false");
      const toggle = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        const shown = el.getAttribute("aria-pressed") !== "true";
        el.setAttribute("aria-pressed", String(shown));
        el.classList.toggle("selfp-spoiler-shown", shown);
        if (shown) el.removeAttribute("aria-label");
        else el.setAttribute("aria-label", "Spoiler: press to reveal");
      };
      el.addEventListener("click", toggle);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") toggle(e);
      });
    },
  };
}
