/**
 * `facts`: a panel of key facts, like the box at the side of an encyclopaedia page or the
 * summary at the top of a proposal.
 *
 *   ```facts
 *   # Harbour footbridge
 *   Client: Harbour Trust
 *   Location: Old Quay, Port Maren
 *   > Value: £1.8M
 *   Start: March 2026
 *   Finish: November 2026 | weather permitting
 *   Team
 *   Engineer: Okafor & Lind
 *   Contractor: Bexley Civil
 *   ```
 *
 * One fact a line, `Label: value`, with ` | note` after it for a small note under the value.
 * A line with no colon is a heading for the facts under it. `>` before a label lights that
 * fact. A line that says `across` lays the facts out as a strip of label-over-value cells, and
 * one that says `aside` makes the panel narrow and sets it to the right of the text on a wide
 * page. The `# Title` line is the panel's head. Values are shown as written: a web address or
 * an email stays plain text.
 *
 * Without the plugin the block is its own text: a list of labels and values.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export interface Fact { label: string; value: string; note: string; lit: boolean; line: number }
export interface FactGroup { heading: string; facts: Fact[]; line: number }
export interface Facts {
  title: string;
  across: boolean;
  aside: boolean;
  /** The facts before any heading are a group with no heading. */
  groups: FactGroup[];
  problems: { line: number; message: string }[];
}

export function parseFacts(source: string): Facts {
  const out: Facts = { title: "", across: false, aside: false, groups: [], problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = titleOf(t);
    if (title !== null && !out.title && out.groups.length === 0) {
      out.title = title;
      continue;
    }
    if (/^(across|aside)$/i.test(t)) {
      out[t.toLowerCase() as "across" | "aside"] = true;
      continue;
    }
    const lit = /^>\s+/.test(t);
    const body = lit ? t.replace(/^>\s+/, "") : t;
    // The first colon that is not part of a time (10:30) or a web address (https://).
    const m = /^(.*?)\s*:(?!\/\/|\d)\s*(.*)$/.exec(body);
    const [value = "", ...notes] = m ? (m[2] as string).split(/\s*\|\s*/).map((c) => c.trim()) : [];
    if (!m || (!value && !notes.length)) {
      // No colon, or nothing after it: a heading for the facts under it.
      const heading = (m ? (m[1] as string) : body).replace(/^#+\s*/, "").trim();
      if (heading) out.groups.push({ heading, facts: [], line });
      continue;
    }
    const label = (m[1] as string).trim();
    if (!label) {
      out.problems.push({ line, message: `write a fact as  Label: value  ("${t}" has no label)` });
      continue;
    }
    if (!out.groups.length) out.groups.push({ heading: "", facts: [], line });
    (out.groups[out.groups.length - 1] as FactGroup).facts.push({ label, value, note: notes.filter(Boolean).join(", "), lit, line });
  }
  for (const g of out.groups) {
    if (!g.facts.length) out.problems.push({ line: g.line, message: `"${g.heading}" has no facts under it: write each as  Label: value, or put a colon after a label` });
  }
  out.problems.sort((a, b) => a.line - b.line);
  out.groups = out.groups.filter((g) => g.facts.length);
  return out;
}

export function drawFacts(doc: Document, element: Element, f: Facts): void {
  element.textContent = "";
  element.classList.toggle("selfp-kf-aside", f.aside);
  const panel = h(doc, "div", { class: `selfp-kf-panel${f.across ? " is-across" : ""}`, role: "group", "aria-label": f.title || "Key facts" });
  if (f.title) panel.appendChild(h(doc, "div", { class: "selfp-cap selfp-kf-head", "aria-hidden": "true" }, f.title));
  const body = h(doc, "div", { class: "selfp-kf-body" });
  for (const g of f.groups) {
    const group = h(doc, "div", { class: "selfp-kf-group" });
    if (g.heading) group.appendChild(h(doc, "div", { class: "selfp-kf-gh", "aria-hidden": "true" }, g.heading));
    const dl = h(doc, "dl", { class: "selfp-kf-dl", "aria-label": g.heading || undefined });
    for (const fact of g.facts) {
      const dd = h(doc, "dd", undefined, h(doc, "span", { class: "selfp-kf-value" }, fact.value));
      if (fact.note) dd.appendChild(h(doc, "span", { class: "selfp-kf-note" }, fact.note));
      dl.appendChild(h(doc, "div", { class: `selfp-kf-fact${fact.lit ? " is-lit" : ""}` }, h(doc, "dt", undefined, fact.label), dd));
    }
    group.appendChild(dl);
    body.appendChild(group);
  }
  panel.appendChild(body);
  element.appendChild(panel);
  if (f.problems.length) {
    const first = f.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${f.problems.length > 1 ? ` (${f.problems.length - 1} more)` : ""}`));
  }
}

export function createFactsClient(): ClientPlugin {
  return {
    name: "facts",
    hydrate(element) {
      const f = parseFacts(sourceOf(element));
      // No `Label: value` line at all: not a panel of facts, and the text stays as it was written.
      if (f.groups.length === 0) return;
      const doc = prepare(element, "facts");
      element.setAttribute("contenteditable", "false");
      drawFacts(doc, element, f);
    },
  };
}
