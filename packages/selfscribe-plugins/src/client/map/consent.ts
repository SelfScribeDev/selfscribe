/**
 * Asking before street pictures load (D74, D219): one small button on the map, its host in the
 * label and the tip; the sentence beside it only where the map has room for it. Shared by the
 * `map` block and a data view drawn `as map`, so both ask the same way.
 */

import { h } from "../dom.js";

/** The button and the sentence for a consent card; `show` runs when the reader presses it. */
export function consentParts(doc: Document, host: string, show: () => void): Node[] {
  const b = h(
    doc,
    "button",
    { type: "button", class: "selfp-map-consent-btn", "aria-label": `Show the street map from ${host}`, title: `Show the street map: pictures from ${host}, loaded only when you ask` },
    "Show the street map",
  );
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    show();
  });
  return [b, h(doc, "span", { class: "selfp-map-consent-more" }, `From ${host}. Nothing is loaded until you ask.`)];
}
