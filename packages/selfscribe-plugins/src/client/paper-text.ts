/**
 * The little markup the paper blocks (`fill`, `sheet`) read inside a label or a cell, so a form
 * can say what a Markdown table could: `**bold**`, a link `[words](https://…)`, a blank to write
 * on (`___`, three underscores or more), and a small second line after ` // `. Also what both
 * read the same way: a list kept in one setting (`A · B · C`), and notes (paragraphs and lists)
 * written on indented lines under a line.
 *
 * Everything goes in as text and elements, never as markup. A link is kept when it is a web or
 * mail address or a path to another document; one with any other scheme is its words alone.
 */

import { h } from "./dom.js";
import { markSlot, tickSpans, type Slot } from "./slots.js";

/** The first line and the small second one of `Title // a smaller line`. */
export function twoLines(text: string): [string, string] {
  const at = text.search(/\s\/\/\s/);
  return at < 0 ? [text.trim(), ""] : [text.slice(0, at).trim(), text.slice(at).replace(/^\s\/\/\s*/, "").trim()];
}

/** A web or mail address, or a path to another document (`notes.self`, `../forms/log.self#part`): anything with no scheme of its own. */
export const safeLink = (href: string): boolean => /^(https?:\/\/|mailto:)/i.test(href) || !/^[a-z][a-z0-9+.-]*:/i.test(href.trim());

// A link's address may hold spaces (`[the log](Lift Log Book.self)`), or sit in angle brackets as Markdown writes one that does.
const PIECE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(<?([^)<>]+?)>?\)|(_{3,})/g;

/**
 * `text` as words, bold, links and blanks to write on. `prefix` is the block's class prefix (`fl`, `sh`).
 * `at`: where `text` starts in the block's source, when known; its blanks are then parts to type into (slots.ts).
 */
export function richText(doc: Document, text: string, prefix: string, at = -1): (Node | string)[] {
  const out: (Node | string)[] = [];
  let last = 0;
  for (const m of text.matchAll(PIECE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(h(doc, "b", undefined, m[1]));
    else if (m[2] !== undefined) out.push(safeLink(m[3] ?? "") ? h(doc, "a", { href: m[3], rel: "noopener noreferrer" }, m[2]) : m[2]);
    else {
      const gap = h(doc, "span", { class: `selfp-${prefix}-gap`, style: `--gap:${Math.min(24, Math.max(3, (m[4] ?? "").length))}`, role: "img", "aria-label": "blank to write in" });
      out.push(at >= 0 ? markSlot(gap, { from: at + m.index, to: at + m.index + m[0].length, blank: m[0] }) : gap);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** What a screen reader is told for `text`: its words, with the markup taken away. */
export function plainOf(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\(<?([^)<>]+?)>?\)/g, "$1")
    .replace(/_{3,}/g, "blank")
    .replace(/\s\/\/\s/g, ", ")
    .trim();
}

/**
 * The items of a list kept in one setting (`set checks Area clear · No oil leaks · Locks`
 * arrives as `Area clear · No oil leaks · Locks`): split at a middle dot, or at `;` when there
 * is none. Each item is kept as written. `problem` says in words what is missing when the list
 * is empty or a `{{name}}` in it was never filled in; `what` names where it was written and
 * `like` shows a good one.
 */
export function listOf(text: string, what: string, like: string): { items: string[]; problem: string } {
  const t = text.trim();
  if (t.includes("{{")) {
    const name = /\{\{\s*([^{}]+?)\s*\}\}/.exec(t)?.[1];
    const fix = name ? `set it in the document's settings (set ${name} A · B · C)` : "fill it in";
    return { items: [], problem: `the list ${name ? `{{${name}}}` : `"${t.slice(0, 40)}"`} after "${what}" was not filled in: ${fix}, or write the items here, like  ${like}` };
  }
  const items = t.split(t.includes("·") ? /\s*·\s*/ : /\s*;\s*/).map((s) => s.trim()).filter(Boolean);
  return { items, problem: items.length ? "" : `there is no list after "${what}": write its items split by a middle dot, like  ${like}` };
}

/** A paragraph or a list written on indented lines under a tick option, a question or a box. */
export type Note = { kind: "p"; text: string } | { kind: "list"; ordered: boolean; start: number; items: string[]; indent: number };

const ITEM = /^(?:[-*•]|(\d{1,3})[.)])\s+(\S.*)$/;

/**
 * Adds one indented line to the notes under a line. `- words` (or `* `, `• `) is an item of a
 * list with bullets and `1. words` (or `1) `) one of a numbered list; items of the same kind
 * make one list. Any other line joins the paragraph above it, or the list item above it when it
 * is indented further than that item. A blank line before a line (`gap`) starts a new paragraph.
 */
export function addNote(notes: Note[], text: string, indent: number, gap: boolean): void {
  const item = ITEM.exec(text);
  const last = notes[notes.length - 1];
  if (item) {
    const ordered = item[1] !== undefined;
    if (last?.kind === "list" && last.ordered === ordered) last.items.push(item[2] as string);
    else notes.push({ kind: "list", ordered, start: ordered ? Number(item[1]) : 1, items: [item[2] as string], indent });
  } else if (last?.kind === "list" && !gap && indent > last.indent) last.items[last.items.length - 1] += ` ${text}`;
  else if (last?.kind === "p" && !gap) last.text += ` ${text}`;
  else notes.push({ kind: "p", text });
}

/** Notes as paragraphs and lists in ordinary small type, in `<div class="selfp-PREFIX-CLS">`. */
export function drawNotes(doc: Document, prefix: string, notes: Note[], cls = "note"): HTMLElement {
  const words = (t: string) => richText(doc, t, prefix);
  return h(doc, "div", { class: `selfp-${prefix}-${cls}` }, ...notes.map((n) => (n.kind === "p" ? h(doc, "p", undefined, ...words(n.text)) : h(doc, n.ordered ? "ol" : "ul", { start: n.ordered && n.start !== 1 ? n.start : undefined }, ...n.items.map((t) => h(doc, "li", undefined, ...words(t)))))));
}

/** A tick box as written: `[ ]`, or `[x]` (or ✓) for a ticked one. */
export const BOX = /\[([ xX✓✔]?)\]/;

/** A tick option. `notes`: what was written on indented lines under an option on its own line (`fill`, `stacked`). */
export interface Tick {
  text: string;
  ticked: boolean;
  notes?: Note[];
  /** Where it is in the block's source, when known: a click on it writes `flip` there (slots.ts); its words start at `words`. */
  src?: { flip: Slot; words: number };
}

/** A line's tick boxes (`[ ] Yes  [x] No`) with the words before the first box, or null when it has none. */
export function ticksOf(text: string): { label: string; options: Tick[] } | null {
  const parts = text.split(new RegExp(BOX.source, "g"));
  if (parts.length < 3) return null;
  const options: Tick[] = [];
  for (let i = 1; i < parts.length; i += 2) options.push({ ticked: (parts[i] as string).trim() !== "", text: (parts[i + 1] as string).trim() });
  return { label: (parts[0] as string).trim().replace(/\s*:+$/, ""), options };
}

/**
 * Gives `options` (read from `raw[from..to)`, a line that starts at `lineStart` in the source)
 * their places in the source, so each can be ticked and its blanks filled in where drawn.
 */
export function placeTicks(options: Tick[], raw: string, lineStart: number, from = 0, to = raw.length): void {
  const spans = tickSpans(raw, from, to);
  if (spans.length !== options.length) return;
  spans.forEach((s, i) => {
    (options[i] as Tick).src = { flip: { from: lineStart + s.box[0], to: lineStart + s.box[1], flip: s.flip }, words: lineStart + s.words[0] };
  });
}

/** Printed tick boxes with their words, each told to a screen reader as ticked or not, and any notes under an option. */
export function drawTicks(doc: Document, prefix: string, options: Tick[]): HTMLElement {
  const wrap = h(doc, options.some((o) => o.notes?.length) ? "div" : "span", { class: `selfp-${prefix}-opts` });
  for (const o of options) {
    const say = `${o.text || "tick box"}, ${o.ticked ? "ticked" : "not ticked"}`;
    const opt = h(doc, "span", { class: `selfp-${prefix}-opt${o.ticked ? " is-ticked" : ""}`, role: "img", "aria-label": plainOf(say) }, h(doc, "span", { class: `selfp-${prefix}-tick`, "aria-hidden": "true" }, o.ticked ? "✓" : ""), o.text ? h(doc, "span", { class: `selfp-${prefix}-optt`, "aria-hidden": "true" }, ...richText(doc, o.text, prefix, o.src?.words ?? -1)) : null);
    wrap.appendChild(markSlot(opt, o.src?.flip));
    if (o.notes?.length) wrap.appendChild(drawNotes(doc, prefix, o.notes, "onote"));
  }
  return wrap;
}

/** A block on a page turned sideways: `data-self-page="landscape"` on its root, for the export's print rules. Nothing else. */
export function pageOf(element: Element, landscape: boolean): void {
  if (landscape) element.setAttribute("data-self-page", "landscape");
  else if (element.getAttribute("data-self-page") === "landscape") element.removeAttribute("data-self-page");
}

/** What a screen reader is told for notes. */
export const plainNotes = (notes: Note[]): string => notes.flatMap((n) => (n.kind === "p" ? [n.text] : n.items)).map(plainOf).join("; ");
