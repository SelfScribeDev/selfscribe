/**
 * `cases`: a decision table. Which conditions lead to which outcome, one case a line: who is
 * eligible, what something costs, what a policy says.
 *
 *   ```cases
 *   # Who gets free delivery
 *   | Member | Order over £40 | => Delivery
 *   yes | any | free
 *   no | yes | free
 *   no | no | £3.50
 *   ```
 *
 * The first line names the conditions, each after a bar, and after `=>` the outcome or
 * outcomes (without `=>` the last column is the outcome). Each line after is one case, its
 * cells in the same order; `=>` may stand before a case's outcome too. `yes` and `no` (also
 * `y`, `n`, `true`, `false`) become a tick and a cross, `any`, `-` or an empty cell a quiet
 * dash, and anything else is shown as written. `>` before a case lights it. A `# Title` line
 * first is a caption.
 *
 * Cases are numbered. A case with the wrong number of cells, and two cases with the same
 * conditions but different outcomes, are named under the table. Without the plugin the block
 * is its own text: a small table of cases.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export type CaseKind = "yes" | "no" | "any" | "text";
export interface CaseValue { text: string; kind: CaseKind }
export interface CaseRow {
  when: CaseValue[];
  then: CaseValue[];
  lit: boolean;
  line: number;
}
export interface Cases {
  title: string;
  conditions: string[];
  outcomes: string[];
  rows: CaseRow[];
  /** Pairs of case numbers (from 1) with the same conditions and different outcomes. */
  clashes: [number, number][];
  problems: { line: number; message: string }[];
}

const bars = (t: string): string[] => t.replace(/^\|\s*/, "").replace(/\s*\|$/, "").split(/\s*\|\s*/).map((c) => c.trim());

export function valueOf(raw: string): CaseValue {
  const text = raw.trim();
  const low = text.toLowerCase();
  if (/^(yes|y|true|✓|✔)$/.test(low)) return { text, kind: "yes" };
  if (/^(no|n|false|✗|✘)$/.test(low)) return { text, kind: "no" };
  if (/^(any|anything|either|-|–|—|\*|)$/.test(low)) return { text, kind: "any" };
  return { text, kind: "text" };
}

const keyOf = (vs: CaseValue[]): string => vs.map((v) => (v.kind === "text" ? `=${v.text.toLowerCase()}` : v.kind)).join("|");

export function parseCases(source: string): Cases {
  const out: Cases = { title: "", conditions: [], outcomes: [], rows: [], clashes: [], problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.conditions.length && !out.outcomes.length) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
      if (!t.startsWith("|")) {
        out.problems.push({ line, message: "name the conditions first, each after a bar, and the outcome after =>:  | Member | Order over £40 | => Delivery" });
        continue;
      }
      const [left = "", ...right] = t.split(/\s*=>\s*/);
      if (right.length) {
        out.conditions = bars(left).filter(Boolean);
        out.outcomes = bars(right.join(" ")).filter(Boolean);
      } else {
        const all = bars(t).filter(Boolean);
        out.conditions = all.slice(0, -1);
        out.outcomes = all.slice(-1);
      }
      continue;
    }
    const lit = /^>\s+/.test(t);
    const body = lit ? t.replace(/^>\s+/, "") : t;
    const nc = out.conditions.length;
    const no = out.outcomes.length;
    const [left = "", ...right] = body.split(/\s*=>\s*/);
    const all = right.length ? [...bars(left), ...bars(right.join(" "))] : bars(body);
    const when = right.length ? bars(left) : all.slice(0, nc);
    const then = right.length ? bars(right.join(" ")) : all.slice(nc);
    const n = out.rows.length + 1;
    if (when.length !== nc || then.length !== no) {
      out.problems.push({ line, message: `case ${n} has ${all.length} cells, and the first line names ${nc + no} columns (${nc} ${nc === 1 ? "condition" : "conditions"} and ${no} ${no === 1 ? "outcome" : "outcomes"}): write one cell for each, with any where it does not matter` });
    }
    out.rows.push({
      when: out.conditions.map((_, i) => valueOf(when[i] ?? "")),
      then: out.outcomes.map((_, i) => (then[i] === undefined ? { text: "", kind: "text" as const } : valueOf(then[i] as string))),
      lit,
      line,
    });
  }
  out.rows.forEach((r, j) => {
    const i = out.rows.findIndex((o, k) => k < j && keyOf(o.when) === keyOf(r.when) && keyOf(o.then) !== keyOf(r.then));
    if (i < 0) return;
    out.clashes.push([i + 1, j + 1]);
    out.problems.push({ line: r.line, message: `cases ${i + 1} and ${j + 1} have the same conditions but different outcomes, so one of them can never apply` });
  });
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

const SAY: Record<CaseKind, string> = { yes: "yes", no: "no", any: "any", text: "" };

function cell(doc: Document, v: CaseValue, then: boolean, first: boolean): HTMLElement {
  const td = h(doc, "td", { class: [then ? "is-then" : "", first ? "is-first-then" : "", `is-${v.kind}`].filter(Boolean).join(" ") });
  if (v.kind === "text") td.textContent = v.text;
  else td.appendChild(h(doc, "span", { class: "selfp-cs-mark", role: "img", "aria-label": SAY[v.kind], title: v.kind === "any" ? "any" : undefined }));
  return td;
}

export function drawCases(doc: Document, element: Element, c: Cases): void {
  element.textContent = "";
  if (c.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, c.title));
  if (c.rows.length) {
    const wrap = h(doc, "div", { class: "selfp-cs-wrap", role: "region", tabindex: "0", "aria-label": c.title || `${c.rows.length} cases: ${c.conditions.join(", ")} lead to ${c.outcomes.join(", ")}` });
    const table = h(doc, "table", { class: "selfp-cs-table" });
    const head = h(doc, "tr");
    head.appendChild(h(doc, "th", { scope: "col", class: "selfp-cs-num" }, h(doc, "span", { class: "selfp-cs-hide" }, "Case")));
    for (const name of c.conditions) head.appendChild(h(doc, "th", { scope: "col" }, name));
    c.outcomes.forEach((name, i) => head.appendChild(h(doc, "th", { scope: "col", class: `is-then${i === 0 ? " is-first-then" : ""}` }, name)));
    table.appendChild(h(doc, "thead", undefined, head));
    const clashing = new Set(c.clashes.flat());
    const body = h(doc, "tbody");
    c.rows.forEach((r, k) => {
      const tr = h(doc, "tr", { class: [r.lit ? "is-lit" : "", clashing.has(k + 1) ? "is-clash" : ""].filter(Boolean).join(" ") || undefined });
      tr.appendChild(h(doc, "th", { scope: "row", class: "selfp-cs-num" }, String(k + 1)));
      for (const v of r.when) tr.appendChild(cell(doc, v, false, false));
      r.then.forEach((v, i) => tr.appendChild(cell(doc, v, true, i === 0)));
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    element.appendChild(wrap);
  }
  if (c.problems.length) {
    const first = c.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${c.problems.length > 1 ? ` (${c.problems.length - 1} more)` : ""}`));
  }
}

export function createCasesClient(): ClientPlugin {
  return {
    name: "cases",
    hydrate(element) {
      const c = parseCases(sourceOf(element));
      // No columns named, or no cases: this is not a decision table, and the text stays as it was.
      if (c.conditions.length + c.outcomes.length < 2 || c.rows.length === 0) return;
      const doc = prepare(element, "cases");
      element.setAttribute("contenteditable", "false");
      drawCases(doc, element, c);
    },
  };
}
