/**
 * `approvals`: who prepared, reviewed and approved a document, and who has signed.
 *
 *   ```approvals
 *   Prepared by: Ana Ruiz | Finance lead | 3 March 2026
 *   Reviewed by: Ben Marsh | Operations | 5 March 2026
 *   Approved by: Chloe Adeyemi | Managing director
 *   Approved by: | Chair of the board
 *   ```
 *
 * Each line is `Role: Name | title | date`. A name and a date is signed; a name with no date is
 * awaiting a signature, with a line to sign on; no name is an open slot, with lines for the
 * name, the signature and the date. A status word can stand for the date: `declined` or
 * `withdrawn` (with a date after it if you like), `signed`, or `awaiting`. The cells sit side by
 * side, up to four across; a line that says `stacked` sets them as rows of a table. Under them a
 * line says how many have signed. `>` before a role lights it, and a `# Title` line first is a
 * caption. Everything is drawn in thin rules, so it prints and can be signed with a pen.
 *
 * Without the plugin the block is its own text: a list of roles, names and dates.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { readDate } from "./spans.js";
import { linesOf, titleOf } from "./tones.js";

export type ApprovalState = "signed" | "waiting" | "open" | "declined" | "withdrawn";

export interface Approval {
  role: string;
  name: string;
  title: string;
  /** The date as written, or "". */
  date: string;
  state: ApprovalState;
  lit: boolean;
  line: number;
}

export interface Approvals {
  title: string;
  stacked: boolean;
  rows: Approval[];
  problems: { line: number; message: string }[];
}

const STATUS: [RegExp, ApprovalState][] = [
  [/^(declined|rejected|refused)\b/i, "declined"],
  [/^withdrawn\b/i, "withdrawn"],
  [/^(signed|approved|agreed)\b/i, "signed"],
  [/^(awaiting|pending|waiting)\b/i, "waiting"],
];

/** A date as people write it on a form: `3 March 2026`, `2026-03-03`, `3/3/2026`, `5th March`. It has a number in it. */
export const isDate = (text: string): boolean => /\d/.test(text) && (/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(text.trim()) || readDate(text, 0, 2000) !== null);

export function parseApprovals(source: string): Approvals {
  const out: Approvals = { title: "", stacked: false, rows: [], problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const caption = !out.title && !out.rows.length ? titleOf(t) : null;
    if (caption !== null) {
      out.title = caption;
      continue;
    }
    if (/^(stacked|table|rows)$/i.test(t)) {
      out.stacked = true;
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s*(.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    if (!m || m[1]?.includes("|")) {
      out.problems.push({ line, message: `write a sign-off as  Approved by: Name | title | date  ("${t}" has no colon after the role)` });
      continue;
    }
    const [name = "", ...cells] = (m[2] as string).split(/\s*\|\s*/).map((c) => c.trim());
    const row: Approval = { role: m[1] as string, name, title: "", date: "", state: "open", lit, line };
    let status: ApprovalState | null = null;
    for (const c of cells.filter(Boolean)) {
      const st = STATUS.find(([re]) => re.test(c));
      const after = st ? c.replace(st[0], "").replace(/^[\s,:]+/, "") : "";
      if (st && (!after || isDate(after))) {
        status = st[1];
        if (after) row.date = after;
      } else if (isDate(c) && !row.date) row.date = c;
      else if (!row.title) row.title = c;
      else out.problems.push({ line, message: `"${c}" is not a date or a status: write  ${row.role}: Name | title | 3 March 2026` });
    }
    if (!name && (row.date || status === "signed")) out.problems.push({ line, message: `"${row.role}" is signed but has no name: put the name before the first bar` });
    row.state = status && (name || status === "withdrawn" || status === "declined") ? status : row.date && name ? "signed" : name ? "waiting" : "open";
    out.rows.push(row);
  }
  return out;
}

/** `2 of 4 signed`, with any declined or withdrawn after it; a withdrawn slot is not counted. */
export function summaryOf(a: Approvals): string {
  const count = (s: ApprovalState) => a.rows.filter((r) => r.state === s).length;
  const out = `${count("signed")} of ${a.rows.length - count("withdrawn")} signed`;
  return [out, count("declined") ? `${count("declined")} declined` : "", count("withdrawn") ? `${count("withdrawn")} withdrawn` : ""].filter(Boolean).join(", ");
}

const STATE_WORDS: Record<ApprovalState, string> = { signed: "signed", waiting: "awaiting signature", open: "to be filled in and signed", declined: "declined", withdrawn: "withdrawn" };

/** A ruled line to write on, with a small word under it. */
const ruled = (doc: Document, under: string, kind: string): HTMLElement =>
  h(doc, "span", { class: `selfp-ap-sign is-${kind}` }, h(doc, "span", { class: "selfp-ap-rule", "aria-hidden": "true" }), h(doc, "span", { class: "selfp-ap-under" }, under));

/** The mark and words of a settled state: a tick and the date, or a cross and the status. */
function settled(doc: Document, r: Approval): HTMLElement | null {
  if (r.state !== "signed" && r.state !== "declined" && r.state !== "withdrawn") return null;
  const word = r.state === "signed" ? (r.date ? "" : "Signed") : r.state === "declined" ? "Declined" : "Withdrawn";
  return h(doc, "span", { class: "selfp-ap-state" }, h(doc, "span", { class: "selfp-ap-mark", "aria-hidden": "true" }, r.state === "signed" ? "✓" : "✕"), [word, r.date].filter(Boolean).join(" "));
}

const labelOf = (r: Approval): string => [`${r.role}: ${r.name || "no name yet"}`, r.title, `${STATE_WORDS[r.state]}${r.date ? ` ${r.date}` : ""}`].filter(Boolean).join(", ");

function drawCell(doc: Document, r: Approval): HTMLElement {
  const cell = h(doc, "div", { class: `selfp-ap-cell is-${r.state}${r.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": labelOf(r) });
  const body = h(doc, "div", { class: "selfp-ap-body", "aria-hidden": "true" });
  cell.append(h(doc, "div", { class: "selfp-ap-role", "aria-hidden": "true" }, r.role), body);
  if (r.state === "open") {
    body.append(ruled(doc, r.title || "name", "name"), ruled(doc, "signature", "signature"), ruled(doc, "date", "date"));
    return cell;
  }
  body.appendChild(h(doc, "span", { class: "selfp-ap-name" }, r.name));
  if (r.title) body.appendChild(h(doc, "span", { class: "selfp-ap-title" }, r.title));
  const done = settled(doc, r);
  if (done) body.appendChild(done);
  else body.append(h(doc, "span", { class: "selfp-ap-wait" }, "awaiting"), ruled(doc, "signature", "signature"), ruled(doc, "date", "date"));
  return cell;
}

function drawTable(doc: Document, a: Approvals): HTMLElement {
  const wrap = h(doc, "div", { class: "selfp-ap-wrap", role: "region", tabindex: "0", "aria-label": a.title || "Sign-off" });
  const table = h(doc, "table", { class: "selfp-ap-table" });
  table.appendChild(h(doc, "thead", undefined, h(doc, "tr", undefined, ...["Role", "Name", "Signature", "Date"].map((w) => h(doc, "th", { scope: "col" }, w)))));
  const body = h(doc, "tbody");
  // Each row's own bottom rule is the line to sign on, so an empty cell is left empty.
  for (const r of a.rows) {
    const tr = h(doc, "tr", { class: `is-${r.state}${r.lit ? " is-lit" : ""}` });
    const who = h(doc, "td", undefined, r.name ? h(doc, "span", { class: "selfp-ap-name" }, r.name) : "", r.title ? h(doc, "span", { class: "selfp-ap-title" }, r.title) : "");
    const mark = r.state === "signed" || r.state === "declined" || r.state === "withdrawn";
    const sign = h(doc, "td", undefined, mark ? h(doc, "span", { class: "selfp-ap-state" }, h(doc, "span", { class: "selfp-ap-mark", "aria-hidden": "true" }, r.state === "signed" ? "✓" : "✕"), r.state) : "");
    tr.append(h(doc, "th", { scope: "row", class: "selfp-ap-role" }, r.role), who, sign, h(doc, "td", { class: "selfp-ap-date" }, r.date));
    body.appendChild(tr);
  }
  table.appendChild(body);
  wrap.appendChild(table);
  return wrap;
}

export function drawApprovals(doc: Document, element: Element, a: Approvals): void {
  element.textContent = "";
  if (a.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, a.title));
  if (a.rows.length) {
    if (a.stacked) element.appendChild(drawTable(doc, a));
    else {
      const n = a.rows.length;
      const grid = h(doc, "div", { class: "selfp-ap-grid", role: "list", "aria-label": a.title || "Sign-off", style: `--ap-n:${Math.min(n, 4)};--ap-m:${Math.min(n, 2)}` });
      for (const r of a.rows) grid.appendChild(drawCell(doc, r));
      element.appendChild(grid);
    }
    // A sheet nobody is named on yet is a form to sign with a pen: a count of none says nothing.
    if (a.rows.some((r) => r.state !== "open")) element.appendChild(h(doc, "p", { class: "selfp-ap-sum" }, `${summaryOf(a)}.`));
  }
  if (a.problems.length) {
    const first = a.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${a.problems.length > 1 ? ` (${a.problems.length - 1} more)` : ""}`));
  }
}

export function createApprovalsClient(): ClientPlugin {
  return {
    name: "approvals",
    hydrate(element) {
      const a = parseApprovals(sourceOf(element));
      // No roles: this is not a sign-off, and the text stays as it was written.
      if (a.rows.length === 0) return;
      const doc = prepare(element, "approvals");
      element.setAttribute("contenteditable", "false");
      drawApprovals(doc, element, a);
    },
  };
}
