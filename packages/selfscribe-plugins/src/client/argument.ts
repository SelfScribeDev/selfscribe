/**
 * `argument`: a claim, the reasons for it and against it, the answers to those, and what follows.
 *
 *   ```argument
 *   # Should the launch move?
 *   We should move the launch to May
 *   because: The payments work will not be done in April | two engineers are out
 *   because: May has the trade fair
 *   but: Marketing has booked April
 *     however: the booking can be moved for £2k
 *   so: Move it, and pay the fee
 *   ```
 *
 * The first line is the claim. `because:` (or `for:`, `+`) is a reason for it, `but:` (or
 * `against:`, `-`) a reason against, and `so:` (or `therefore:`, `=>`) what follows. A line
 * indented under another answers it: `however:` (or `but:`, `-`) against it, `because:` (or
 * `+`, or nothing) in its support. `because`, `but`, `however` and `so` also work with no colon
 * (`But the booking is made`), except on the claim's own line. After ` | ` is a note. `>` lights a line, and a `# Title`
 * line first is a caption. A reason stands until an answer that itself stands is set against
 * it, and each side counts the reasons that stand.
 *
 * Without the plugin the block is its own text: the claim, then the reasons, one a line.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf } from "./tones.js";

export type Side = "for" | "against";

export interface Reason {
  text: string;
  note: string;
  /** For or against the claim; for an answer, for or against the line it answers. */
  side: Side;
  /** The word it was written with (`because`, `however`), or "" for an indented line with none. */
  word: string;
  answers: Reason[];
  lit: boolean;
  line: number;
}

export interface Argument {
  title: string;
  claim: string;
  pros: Reason[];
  cons: Reason[];
  conclusion: string[];
  problems: { line: number; message: string }[];
}

const FOR = /^(because|for|since|pro|\+)$/i;
const AGAINST = /^(but|against|however|though|although|yet|con|-)$/i;
const SO = /^(so|therefore|thus|hence|=>)$/i;

/** `because: text` as its word and its text, or null for a line with no word. `loose` also takes `But the booking…` with no colon. */
export function markOf(text: string, loose = false): { word: string; side: Side | "so"; text: string } | null {
  const m = /^([A-Za-z]+)\s*:\s*(.*)$/.exec(text) ?? /^(\+|-|=>)\s*(.*)$/.exec(text) ?? (loose ? /^(because|but|however|therefore|so|though|although)\s+(.*)$/i.exec(text) : null);
  const word = (m?.[1] ?? "").toLowerCase();
  if (!m || !(FOR.test(word) || AGAINST.test(word) || SO.test(word)) || (/^[+-]$/.test(word) && !/^[+-]\s/.test(text))) return null;
  return { word, side: SO.test(word) ? "so" : FOR.test(word) ? "for" : "against", text: (m[2] ?? "").trim() };
}

/** A reason stands until an answer against it stands. */
export const stands = (r: Reason): boolean => !r.answers.some((a) => a.side === "against" && stands(a));

export function parseArgument(source: string): Argument {
  const out: Argument = { title: "", claim: "", pros: [], cons: [], conclusion: [], problems: [] };
  const open: { indent: number; node: Reason }[] = [];
  let seenClaim = false;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!seenClaim && !out.title && titleOf(t) !== null) { out.title = titleOf(t) as string; continue; }
    const body = t.replace(/^>\s+/, "");
    const mark = markOf(body, seenClaim);
    if (!seenClaim) {
      seenClaim = true;
      if (!mark) { out.claim = body; continue; }
      out.problems.push({ line, message: `the first line is the claim itself, with no word before it ("${t}" starts with ${mark.word})` });
    }
    if (mark?.side === "so") { if (mark.text) out.conclusion.push(mark.text); continue; }
    const indent = text.length - text.trimStart().length;
    while (open.length && (open[open.length - 1] as { indent: number }).indent >= indent) open.pop();
    const parent = open[open.length - 1]?.node;
    if (!mark && !parent) {
      out.problems.push({ line, message: `start a reason with because: (for the claim), but: (against it) or so: (what follows), and "${t}" has none` });
      continue;
    }
    const [said = "", ...note] = cellsOf(mark ? mark.text : body);
    if (!said) continue;
    const node: Reason = { text: said, note: note.join(" | "), side: mark?.side === "against" ? "against" : "for", word: mark?.word ?? "", answers: [], lit: body !== t, line };
    if (parent) parent.answers.push(node);
    else (node.side === "for" ? out.pros : out.cons).push(node);
    open.push({ indent, node });
  }
  return out;
}

const WORDS: Record<string, string> = { "+": "and", "-": "but" };

function card(doc: Document, r: Reason, answer: boolean): HTMLElement {
  const up = stands(r);
  const said = `${answer && r.word ? `${WORDS[r.word] ?? r.word}: ` : ""}${r.text}${r.note ? `, ${r.note}` : ""}${up ? "" : ", answered"}`;
  const el = h(doc, answer ? "li" : "div", { class: `selfp-arg-${answer ? "answer" : "card"} is-${r.side}${up ? "" : " is-answered"}${r.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": said });
  const words = h(doc, "p", { class: "selfp-arg-text", "aria-hidden": "true" });
  if (answer && r.word) words.appendChild(h(doc, "span", { class: "selfp-arg-word" }, WORDS[r.word] ?? r.word));
  words.appendChild(doc.createTextNode(r.text));
  el.appendChild(words);
  if (r.note) el.appendChild(h(doc, "p", { class: "selfp-arg-note", "aria-hidden": "true" }, r.note));
  if (!answer && !up) el.appendChild(h(doc, "span", { class: "selfp-arg-tag", "aria-hidden": "true" }, "answered"));
  if (r.answers.length) {
    const list = h(doc, "ul", { class: "selfp-arg-answers", role: "list" });
    for (const a of r.answers) list.appendChild(card(doc, a, true));
    el.appendChild(list);
  }
  return el;
}

/** How many of a side's reasons stand, in words. */
export function countOf(reasons: Reason[]): string {
  const open = reasons.filter(stands).length;
  if (!reasons.length) return "none given";
  return open === 0 ? "all answered" : open === reasons.length ? `${open} unanswered` : `${open} of ${reasons.length} unanswered`;
}

export function drawArgument(doc: Document, element: Element, a: Argument): void {
  element.textContent = "";
  if (a.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, a.title));
  const box = h(doc, "div", { class: "selfp-arg-box", role: "group", "aria-label": a.claim ? `The claim: ${a.claim}` : a.title || "An argument" });
  if (a.claim) box.appendChild(h(doc, "p", { class: "selfp-arg-claim" }, a.claim));
  const cols = h(doc, "div", { class: "selfp-arg-cols" });
  for (const [side, reasons, name] of [["for", a.pros, "For"], ["against", a.cons, "Against"]] as const) {
    const count = countOf(reasons);
    const col = h(doc, "div", { class: `selfp-arg-col is-${side}`, role: "list", "aria-label": `${name}: ${reasons.length} ${reasons.length === 1 ? "reason" : "reasons"}, ${count}` });
    col.appendChild(h(doc, "div", { class: "selfp-arg-head", "aria-hidden": "true" }, h(doc, "b", undefined, name), h(doc, "span", { class: "selfp-arg-count" }, count)));
    for (const r of reasons) col.appendChild(card(doc, r, false));
    cols.appendChild(col);
  }
  box.appendChild(cols);
  if (a.conclusion.length) {
    const so = h(doc, "div", { class: "selfp-arg-so" }, h(doc, "span", { class: "selfp-arg-sohead" }, "So"));
    for (const c of a.conclusion) so.appendChild(h(doc, "p", undefined, c));
    box.appendChild(so);
  }
  element.appendChild(box);
  if (a.problems.length) {
    const first = a.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${a.problems.length > 1 ? ` (${a.problems.length - 1} more)` : ""}`));
  }
}

export function createArgumentClient(): ClientPlugin {
  return {
    name: "argument",
    hydrate(element) {
      const a = parseArgument(sourceOf(element));
      // No reason and no conclusion: this is not an argument, and the text stays as it was written.
      if (a.pros.length + a.cons.length + a.conclusion.length === 0) return;
      const doc = prepare(element, "argument");
      element.setAttribute("contenteditable", "false");
      drawArgument(doc, element, a);
    },
  };
}
