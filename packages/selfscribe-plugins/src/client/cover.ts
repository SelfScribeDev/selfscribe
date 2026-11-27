/**
 * `cover`: the title block at the head of a report or a proposal.
 *
 *   ```cover
 *   Harbour footbridge
 *   A proposal for the Harbour Trust
 *   Prepared by: Okafor & Lind
 *   Date: 3 March 2026
 *   Version: 1.2 | draft for comment
 *   Reference: HT-2026-014
 *   Confidential
 *   ```
 *
 * The first line is the title, and a second line with no colon is the subtitle. Each
 * `Label: value | note` line after them is a detail. A short line that starts with confidential,
 * draft, private, internal, public or final (`Draft for comment`) is a marking, shown as a
 * small ruled label. A line that says `centred` sets everything on the centre line with room
 * above and below, for a page of its own (in print it takes the whole first page when it is the
 * first thing in the document); `banner` sets the title on a tinted band with the details in a
 * row beneath. The title is set in the document's own heading font and colour.
 *
 * Without the plugin the block is its own text: a title, a subtitle and a list of details.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export type CoverLayout = "left" | "centred" | "banner";

export interface CoverDetail {
  label: string;
  value: string;
  note: string;
  line: number;
}

export interface Cover {
  title: string;
  subtitle: string;
  details: CoverDetail[];
  /** Markings as written: `Confidential`, `Draft for comment`. */
  markings: string[];
  layout: CoverLayout;
  problems: { line: number; message: string }[];
}

const LAYOUT: Record<string, CoverLayout> = { left: "left", centred: "centred", centered: "centred", centre: "centred", center: "centred", banner: "banner" };
const MARKING = /^(confidential|draft|private|internal|public|final)\b/i;
/** Markings that ask the reader to keep the document close, drawn in the danger colour. */
const GUARDED = /^(confidential|private)\b/i;

export function parseCover(source: string): Cover {
  const out: Cover = { title: "", subtitle: "", details: [], markings: [], layout: "left", problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const mode = LAYOUT[t.toLowerCase()];
    if (mode) {
      out.layout = mode;
      continue;
    }
    if (!out.title) {
      out.title = titleOf(t) ?? t;
      continue;
    }
    // A marking is short: one of the words, and at most three more.
    if (MARKING.test(t) && t.split(/\s+/).length <= 4 && !t.includes(":")) {
      out.markings.push(t);
      continue;
    }
    const m = /^([^:|]{1,40}?)\s*:\s+(\S.*)$/.exec(t);
    if (m) {
      const [value = "", ...note] = (m[2] as string).split(/\s*\|\s*/).map((c) => c.trim());
      out.details.push({ label: m[1] as string, value, note: note.filter(Boolean).join(", "), line });
      continue;
    }
    if (!out.subtitle && !out.details.length) {
      out.subtitle = t;
      continue;
    }
    out.problems.push({ line, message: `write a detail as  Label: value  ("${t}" has no colon)` });
  }
  return out;
}

export function drawCover(doc: Document, element: Element, c: Cover): void {
  element.textContent = "";
  element.setAttribute("data-cv-layout", c.layout);
  const many = c.details.length >= 4 ? " is-many" : "";
  const box = h(doc, "div", { class: `selfp-cv-box is-${c.layout}${many}`, role: "group", "aria-label": `Title page: ${c.title}` });
  const head = h(doc, "div", { class: "selfp-cv-head" });
  const names = h(doc, "div", { class: "selfp-cv-names" }, h(doc, "p", { class: "selfp-cv-title", role: "heading", "aria-level": "1" }, c.title));
  if (c.subtitle) names.appendChild(h(doc, "p", { class: "selfp-cv-sub" }, c.subtitle));
  head.appendChild(names);
  if (c.markings.length) {
    const marks = h(doc, "div", { class: "selfp-cv-marks" });
    for (const mk of c.markings) marks.appendChild(h(doc, "span", { class: `selfp-cv-mark${GUARDED.test(mk) ? " is-guarded" : ""}` }, mk));
    head.appendChild(marks);
  }
  box.appendChild(head);
  if (c.layout !== "banner") box.appendChild(h(doc, "i", { class: "selfp-cv-rule", "aria-hidden": "true" }));
  if (c.details.length) {
    const dl = h(doc, "dl", { class: "selfp-cv-details" });
    for (const d of c.details) {
      const dd = h(doc, "dd", undefined, d.value);
      if (d.note) dd.append(" ", h(doc, "span", { class: "selfp-cv-note" }, d.note));
      dl.appendChild(h(doc, "div", { class: "selfp-cv-d" }, h(doc, "dt", undefined, d.label), dd));
    }
    box.appendChild(dl);
  }
  element.appendChild(box);
  if (c.problems.length) {
    const first = c.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${c.problems.length > 1 ? ` (${c.problems.length - 1} more)` : ""}`));
  }
}

export function createCoverClient(): ClientPlugin {
  return {
    name: "cover",
    hydrate(element) {
      const c = parseCover(sourceOf(element));
      // No title: there is nothing to set, and the text stays as it was written.
      if (!c.title) return;
      const doc = prepare(element, "cover");
      element.setAttribute("contenteditable", "false");
      drawCover(doc, element, c);
    },
  };
}
