/**
 * Parts of a drawn block that the editor's Write view lets you type into or tick where they are
 * drawn: a box on a form, a cell of a ruled table, a blank `___`, a tick box.
 *
 * A plugin marks such a part with where its text is in the source the plugin read (the block's
 * body as `sourceOf` gave it), in UTF-16 offsets:
 *
 *   data-self-src="FROM TO"   the text there now (FROM = TO: nothing written yet, text goes in at FROM)
 *   data-self-pre / -post     written around the text when the part had none (" " after a colon)
 *   data-self-blank           written back when the text is emptied again (`___`)
 *   data-self-flip            a tick box: a click writes this in place of FROM..TO
 *
 * and keeps the source it read on the element (`keepSource`), so the host can find those lines
 * in the document, even when the block's first line is a fence of the document's own.
 * Without a host that reads them, the attributes do nothing.
 */

/** A part to type into or tick: offsets into the block's source as the plugin read it. */
export interface Slot {
  from: number;
  to: number;
  pre?: string;
  post?: string;
  blank?: string;
  flip?: string;
}

/** The property a drawn block keeps its source in (read by the host, `sourceKept`). */
export const SOURCE_KEY = "selfSource";

/** Keeps the source `element` was drawn from, for the host to map its parts back. */
export function keepSource(element: Element, source: string): void {
  (element as unknown as Record<string, unknown>)[SOURCE_KEY] = source;
}

/** The source a drawn block kept, or null. */
export function sourceKept(element: Element): string | null {
  const v = (element as unknown as Record<string, unknown>)[SOURCE_KEY];
  return typeof v === "string" ? v : null;
}

/** Marks `el` as a part to type into or tick. Nothing for no slot. */
export function markSlot<E extends Element>(el: E, slot: Slot | null | undefined): E {
  if (!slot || !(slot.from >= 0) || slot.to < slot.from) return el;
  el.setAttribute("data-self-src", `${slot.from} ${slot.to}`);
  if (slot.pre) el.setAttribute("data-self-pre", slot.pre);
  if (slot.post) el.setAttribute("data-self-post", slot.post);
  if (slot.blank !== undefined) el.setAttribute("data-self-blank", slot.blank);
  if (slot.flip !== undefined) el.setAttribute("data-self-flip", slot.flip);
  return el;
}

/** The source's lines as written, each with its offset (index = line number - 1). */
export function rawLines(source: string): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = [];
  let start = 0;
  for (const part of source.split("\n")) {
    out.push({ text: part.replace(/\r$/, ""), start });
    start += part.length + 1;
  }
  return out;
}

/** Where the words of a line begin: past its indent, and past `> ` when the line is lit. */
export function bodyStart(raw: string, lit: boolean): number {
  let at = raw.length - raw.trimStart().length;
  if (lit) {
    const m = /^>\s+/.exec(raw.slice(at));
    if (m) at += m[0].length;
  }
  return at;
}

/** The span of `text` in `raw` at or after `from` (trimmed of spaces), or null. */
export function spanOf(raw: string, text: string, from = 0): [number, number] | null {
  const t = text.trim();
  if (!t) return null;
  const at = raw.indexOf(t, from);
  return at < 0 ? null : [at, at + t.length];
}

/**
 * The tick boxes of a line and the words after each: `[ ] Yes  [x] No`. Offsets in the line.
 * `flip` is the box as it reads ticked or not, the other way round.
 */
export function tickSpans(raw: string, from = 0, to = raw.length): { box: [number, number]; flip: string; words: [number, number] }[] {
  const out: { box: [number, number]; flip: string; words: [number, number] }[] = [];
  const re = /\[([ xX✓✔]?)\]/g;
  re.lastIndex = from;
  const boxes: RegExpExecArray[] = [];
  for (let m = re.exec(raw); m && m.index < to; m = re.exec(raw)) boxes.push(m);
  boxes.forEach((m, i) => {
    const end = i + 1 < boxes.length ? (boxes[i + 1] as RegExpExecArray).index : to;
    const a = m.index + m[0].length;
    const words = raw.slice(a, end);
    const lead = words.length - words.trimStart().length;
    const w0 = a + lead;
    const w1 = Math.max(w0, a + words.trimEnd().length);
    out.push({ box: [m.index, m.index + m[0].length], flip: (m[1] ?? "").trim() ? "[ ]" : "[x]", words: [w0, w1] });
  });
  return out;
}

/**
 * The slot for typing at `at` in `raw` where nothing is written yet: a space is put between the
 * text and a bar or colon right next to it, so `Serial no.:` takes `Serial no.: 42`.
 */
export function insertAt(raw: string, at: number, lineStart: number): { from: number; to: number; pre?: string; post?: string; blank: string } {
  const before = raw[at - 1];
  const after = raw[at];
  return {
    from: lineStart + at,
    to: lineStart + at,
    pre: before !== undefined && !/\s/.test(before) ? " " : undefined,
    post: after !== undefined && !/\s/.test(after) ? " " : undefined,
    blank: "",
  };
}

/** Offsets of the blanks (`___`) of `text`, which starts at `at` in the source. */
export function gapSlots(text: string, at: number): Slot[] {
  const out: Slot[] = [];
  for (const m of text.matchAll(/_{3,}/g)) out.push({ from: at + (m.index ?? 0), to: at + (m.index ?? 0) + m[0].length, blank: m[0] });
  return out;
}
