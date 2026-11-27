/**
 * `fill`: boxes to write in, as at the head of a printed record, and lines of tick boxes.
 *
 *   ```fill
 *   # Visit details
 *   Record no.: THJ-IVR-01
 *   > Date of visit: | dd / mm / yyyy
 *   Client and site:: Northgate Storage, Mill Road
 *   Serial no.:
 *   Rated load: 3,500 kg
 *   Notes:: | 3 lines
 *   Outcome: [ ] Fine to keep using  [ ] Fine to use, with actions  [ ] Not to be used until fixed
 *   ```
 *
 * One box a line, `Label: value | hint`. A value is printed in the box; no value leaves it blank
 * to write in, with the hint (a date pattern, a unit) small and grey inside it. One colon is a
 * box that shares its row with others; two colons (`::`) a box the full width. `| 3 lines`
 * makes a box taller (three colons is three lines across the full width, four colons six).
 * `[ ]` and `[x]` are tick boxes with their words, side by side; words before the first box are
 * the question. A line with no colon is a small heading for the boxes under it, and a line
 * `3 across` sets how many boxes share a row. A label in quotes may hold a colon of its own,
 * and colons with no label make a box with none. `___` in a label, a heading or a tick option
 * is a blank to write on (`[ ] Other: ___`). A line `right` (or `centre`) says where boxes sit
 * when they do not fill the row, and `stacked` sets tick options one under another, each
 * question in full-size type. `>` before a label lights that box, and a
 * `# Title` line first is a caption. Thin rules and no tints, so it prints and takes a pen.
 *
 * Notes and long options:
 *
 *   stacked
 *   Who may lower the lift by hand?          a question: ends in ? or :, no boxes, options under it
 *     Think of the key as well as the training.      a note under the question
 *   [ ] Anyone on site                       an option on its own line, part of the question
 *   [ ] A trained person
 *     - who holds the lowering key           a list under that option
 *     - who has signed the log
 *   Serial no.:
 *     On the plate inside the door.          a note under the box's label
 *
 * A line indented two or more spaces further than the line above it (a tab is two spaces)
 * carries that line on: under a box it is a note under the label, under a tick line a paragraph,
 * or a list when it starts with `- ` or `1. `, drawn in ordinary small type under the option or
 * question it follows. Lines next to each other make one paragraph; a blank line starts another.
 * A line with tick boxes is never a note. In `stacked` mode a question line followed by lines
 * that are only `[ ] words` takes those as its options, one a line, each with notes of its own.
 * A line `landscape` sets `data-self-page="landscape"` on the block, for the print rules to turn
 * that page sideways; on screen nothing changes.
 *
 * Without the plugin the block is its own text: a list of labels, some with values.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { addNote, BOX, drawNotes, drawTicks, pageOf, placeTicks, plainNotes, plainOf, richText, ticksOf, type Note, type Tick } from "./paper-text.js";
import { linesOf, titleOf } from "./tones.js";
import { bodyStart, insertAt, keepSource, markSlot, rawLines, spanOf, type Slot } from "./slots.js";

// Tick boxes are read and drawn the same way in `sheet`; their code lives with the other shared reading.
export { drawTicks, ticksOf, type Tick };
/** `src`: where the label and the value are in the source, for typing into them where drawn (slots.ts). */
export interface FillBox { kind: "box"; label: string; value: string; hint: string; wide: boolean; lines: number; lit: boolean; notes: Note[]; line: number; src?: { label?: Slot; value?: Slot } }
/** `ownLines`: a question whose options were written one a line under it; its notes come before them. */
export interface FillTicks { kind: "ticks"; label: string; options: Tick[]; lit: boolean; notes: Note[]; ownLines: boolean; line: number; src?: { label?: Slot } }
export interface FillGroup { heading: string; items: (FillBox | FillTicks)[]; line: number; src?: Slot }
export interface Fill {
  title: string;
  titleSrc?: Slot;
  /** How many boxes share a row, or 0 for as many as fit. */
  across: number;
  /** `right` or `centre`: where the boxes sit when they do not fill the row (a lone box for initials). */
  align: "" | "right" | "centre";
  /** Tick options one under another, each question in full-size type: a questionnaire. */
  stacked: boolean;
  /** Printed on a page turned sideways (the export's print rules read `data-self-page`). */
  landscape: boolean;
  /** The boxes before any heading are a group with no heading. */
  groups: FillGroup[];
  problems: { line: number; message: string }[];
}

const COLON_LINES = [1, 1, 1, 3, 6];
/** A hint that is a unit (`kg`, `mm`, `°C`) sits at the right of the box; a pattern at the left. */
export const isUnit = (hint: string): boolean => /^[^\s\d/]{1,5}$/.test(hint);

export function parseFill(source: string): Fill {
  const out: Fill = { title: "", across: 0, align: "", stacked: false, landscape: false, groups: [], problems: [] };
  const group = (): FillGroup => {
    if (!out.groups.length) out.groups.push({ heading: "", items: [], line: 0 });
    return out.groups[out.groups.length - 1] as FillGroup;
  };
  const lines = linesOf(source);
  // The lines as written, for where each label and value is (typing into them where drawn).
  const raws = rawLines(source);
  const rawOf = (line: number): { text: string; start: number } => raws[line - 1] ?? { text: "", start: -1 };
  /** `[a, b)` of a line as a slot of the source. */
  const at = (line: number, span: [number, number] | null): Slot | undefined => {
    const r = rawOf(line);
    return span && r.start >= 0 ? { from: r.start + span[0], to: r.start + span[1] } : undefined;
  };
  const MODE = /^(?:(?:to|on) the )?(right|centre|center|stacked)$/i;
  const stacked = lines.some((l) => /^stacked$/i.test(l.text.trim()));
  // A line indented under `head` (two spaces further or more) carries it on; one with tick boxes never does.
  const indentOf = (s: string): number => s.length - s.trimStart().length;
  const carries = (s: string, head: { indent: number }): boolean => indentOf(s) >= head.indent + 2 && !BOX.test(s);
  const optionOnly = (s: string): boolean => ticksOf(s.trim())?.label === "";
  let head: { indent: number; notes: Note[] } | null = null;
  // A question in `stacked` mode, taking the option lines under it.
  let question: FillTicks | null = null;
  let prev = 0;
  for (const [i, { text, line }] of lines.entries()) {
    const t = text.trim();
    const indent = indentOf(text);
    const gap = line > prev + 1;
    prev = line;
    if (question && optionOnly(t)) {
      const options = (ticksOf(t) as { options: Tick[] }).options;
      placeTicks(options, rawOf(line).text, rawOf(line).start);
      question.options.push(...options);
      head = { indent, notes: ((options[options.length - 1] as Tick).notes = []) };
      continue;
    }
    if (head && carries(text, head)) {
      addNote(head.notes, t, indent, gap);
      continue;
    }
    head = question = null;
    const caption = !out.title && !out.groups.length ? titleOf(t) : null;
    if (caption !== null) {
      out.title = caption;
      out.titleSrc = at(line, spanOf(rawOf(line).text, caption, bodyStart(rawOf(line).text, false) + 1));
      continue;
    }
    const across = /^([1-6])\s+(?:across|a row|to a row)$/i.exec(t);
    if (across) {
      out.across = Number(across[1]);
      continue;
    }
    if (/^landscape$/i.test(t)) {
      out.landscape = true;
      continue;
    }
    const where = MODE.exec(t);
    if (where) {
      const w = (where[1] as string).toLowerCase();
      if (w === "stacked") out.stacked = true;
      else out.align = w === "right" ? "right" : "centre";
      continue;
    }
    const lit = /^>\s+/.test(t);
    const body = lit ? t.replace(/^>\s+/, "") : t;
    const raw = rawOf(line).text;
    const bs = bodyStart(raw, lit);
    // The body as written (no tab inside it): offsets in it are offsets in the line from `bs`.
    const same = raw.slice(bs, bs + body.length) === body;
    // `stacked`: a line ending in ? or : with no boxes, and next (past its notes) a line that is only options.
    const next = stacked && /[?:]$/.test(body) && !BOX.test(body) ? lines.slice(i + 1).find((l) => !carries(l.text, { indent })) : undefined;
    if (next && optionOnly(next.text)) {
      question = { kind: "ticks", label: body.replace(/\s*:+$/, ""), options: [], lit, notes: [], ownLines: true, line };
      if (same) question.src = { label: at(line, spanOf(raw, question.label, bs)) };
      group().items.push(question);
      head = { indent, notes: question.notes };
      continue;
    }
    const ticks = ticksOf(body);
    if (ticks) {
      const item: FillTicks = { kind: "ticks", ...ticks, lit, notes: [], ownLines: false, line };
      if (same) {
        placeTicks(item.options, raw, rawOf(line).start, bs);
        item.src = { label: at(line, spanOf(raw, item.label, bs)) };
      }
      group().items.push(item);
      head = { indent, notes: item.notes };
      continue;
    }
    // The first run of colons that is not part of a time (10:30) or a web address (https://).
    // A label in quotes may hold a colon of its own: "Repair: what was done": .
    const m = /^"([^"]+)"\s*(:+)\s*(.*)$/.exec(body) ?? /^(.*?)\s*(:+)(?!\/\/|\d)\s*(.*)$/.exec(body);
    if (!m) {
      const heading = body.replace(/^#+\s*/, "").trim();
      if (heading) out.groups.push({ heading, items: [], line, src: same ? at(line, spanOf(raw, heading, bs)) : undefined });
      continue;
    }
    const label = (m[1] as string).trim();
    // No label before the colons is a box with none: `:: | 4 lines`.
    if (label.includes("|")) {
      out.problems.push({ line, message: `write a box as  Label: value | hint, with a space after the colon ("${t}")` });
      continue;
    }
    const colons = Math.min(4, (m[2] as string).length);
    const [value = "", ...cells] = (m[3] as string).split(/\s*\|\s*/).map((c) => c.trim());
    const box: FillBox = { kind: "box", label, value, hint: "", wide: colons > 1, lines: COLON_LINES[colons] as number, lit, notes: [], line };
    head = { indent, notes: box.notes };
    const hints: string[] = [];
    for (const c of cells.filter(Boolean)) {
      const n = /^(\d{1,3})\s*lines?(?:\s+tall)?$/i.exec(c);
      if (!n) hints.push(c);
      else if (Number(n[1]) >= 1 && Number(n[1]) <= 30) box.lines = Number(n[1]);
      else out.problems.push({ line, message: `"${label}" asks for ${n[1]} lines: give it 1 to 30` });
    }
    box.hint = hints.join(", ");
    if (same) box.src = boxSlots(raw, rawOf(line).start, bs, body, m, label, value);
    group().items.push(box);
  }
  for (const g of out.groups) {
    if (!g.items.length) out.problems.push({ line: g.line, message: `"${g.heading}" has nothing under it: put a colon after a label to make a box to write in (${g.heading}:)` });
  }
  out.problems.sort((a, b) => a.line - b.line);
  out.groups = out.groups.filter((g) => g.items.length);
  return out;
}

/**
 * Where a box's label and value are on its line (`raw`, starting at `start` in the source; the
 * box's words from `bs`), as read by `m` from `body`. An empty value is a place to type: after
 * the colons, or before ` | hint`.
 */
function boxSlots(raw: string, start: number, bs: number, body: string, m: RegExpExecArray, label: string, value: string): { label?: Slot; value?: Slot } {
  const restAt = body.length - (m[3] as string).length;
  let colonsEnd = restAt;
  while (colonsEnd > 0 && /\s/.test(body[colonsEnd - 1] as string)) colonsEnd--;
  const out: { label?: Slot; value?: Slot } = {};
  const l = label ? spanOf(raw, label, bs) : null;
  if (l) out.label = { from: start + l[0], to: start + l[1] };
  if (value) out.value = { from: start + bs + restAt, to: start + bs + restAt + value.length };
  else out.value = insertAt(raw, bs + ((m[3] as string) ? restAt : colonsEnd), start);
  return out;
}

function drawBox(doc: Document, b: FillBox): HTMLElement {
  const say = plainOf(`${b.label || "Box"}: ${b.value || "blank, to write in"}${b.hint ? `, ${b.hint}` : ""}${b.lines > 1 ? `, ${b.lines} lines` : ""}`) + (b.notes.length ? `. ${plainNotes(b.notes)}` : "");
  const cls = `selfp-fl-box${b.wide ? " is-wide" : ""}${b.value ? "" : " is-blank"}${b.lit ? " is-lit" : ""}`;
  const box = h(doc, "div", { class: cls, role: "listitem", "aria-label": say, style: b.lines > 1 ? `--fl-l:${b.lines}` : undefined });
  const write = markSlot(h(doc, "div", { class: "selfp-fl-write", "aria-hidden": "true" }), b.src?.value);
  if (b.value) write.appendChild(h(doc, "span", { class: "selfp-fl-value" }, b.value));
  if (b.hint) write.appendChild(h(doc, "span", { class: `selfp-fl-hint${isUnit(b.hint) ? " is-unit" : ""}` }, b.hint));
  if (b.label) box.appendChild(markSlot(h(doc, "div", { class: "selfp-fl-label", "aria-hidden": "true" }, ...richText(doc, b.label, "fl", b.src?.label?.from ?? -1)), b.src?.label));
  // A note under the label, told to a screen reader with the box.
  if (b.notes.length) box.appendChild(drawNotes(doc, "fl", b.notes)).setAttribute("aria-hidden", "true");
  box.appendChild(write);
  return box;
}

function drawTickLine(doc: Document, t: FillTicks): HTMLElement {
  const row = h(doc, "div", { class: `selfp-fl-ticks${t.lit ? " is-lit" : ""}${t.ownLines ? " is-own" : ""}`, role: "listitem", "aria-label": plainOf(t.label) || "Tick one or more" });
  if (t.label) row.appendChild(markSlot(h(doc, "span", { class: "selfp-fl-q", "aria-hidden": "true" }, ...richText(doc, t.label, "fl", t.src?.label?.from ?? -1)), t.src?.label));
  // Notes in the order they were written: a question's before its options on their own lines, a line's after it.
  const notes = t.notes.length ? drawNotes(doc, "fl", t.notes) : null;
  if (notes && t.ownLines) row.appendChild(notes);
  row.appendChild(drawTicks(doc, "fl", t.options));
  if (notes && !t.ownLines) row.appendChild(notes);
  return row;
}

export function drawFill(doc: Document, element: Element, f: Fill): void {
  element.textContent = "";
  pageOf(element, f.landscape);
  if (f.title) element.appendChild(markSlot(h(doc, "div", { class: "selfp-cap" }, f.title), f.titleSrc));
  const form = h(doc, "div", { class: `selfp-fl-form${f.align ? ` is-${f.align}` : ""}${f.stacked ? " is-stacked" : ""}`, role: "group", "aria-label": f.title || "Form to fill in" });
  for (const g of f.groups) {
    const sec = h(doc, "div", { class: "selfp-fl-group" });
    if (g.heading) sec.appendChild(markSlot(h(doc, "div", { class: "selfp-fl-gh", "aria-hidden": "true" }, ...richText(doc, g.heading, "fl", g.src?.from ?? -1)), g.src));
    const grid = h(doc, "div", { class: `selfp-fl-grid${f.across ? " is-across" : ""}`, role: "list", "aria-label": plainOf(g.heading) || undefined, style: f.across ? `--fl-n:${f.across}` : undefined });
    for (const it of g.items) grid.appendChild(it.kind === "box" ? drawBox(doc, it) : drawTickLine(doc, it));
    sec.appendChild(grid);
    form.appendChild(sec);
  }
  element.appendChild(form);
  if (f.problems.length) {
    const first = f.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${f.problems.length > 1 ? ` (${f.problems.length - 1} more)` : ""}`));
  }
}

export function createFillClient(): ClientPlugin {
  return {
    name: "fill",
    hydrate(element) {
      const source = sourceOf(element);
      const f = parseFill(source);
      // No box and no tick line: not a form, and the text stays as it was written.
      if (f.groups.length === 0) return;
      const doc = prepare(element, "fill");
      keepSource(element, source);
      element.setAttribute("contenteditable", "false");
      drawFill(doc, element, f);
    },
  };
}
