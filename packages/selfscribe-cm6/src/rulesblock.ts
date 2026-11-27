// Where the rules block is (01 §1, D2, D3), kept in a StateField so the editing features can
// ask "is this position inside the rules block?" in O(1) on every keystroke. The field only
// rescans when an edit touches the block (or the head of a document that has none).

import { type EditorState, RangeSetBuilder, StateField, type Text, type Transaction } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

/** The rules block: fence lines and the lines between them. Offsets are UTF-16. */
export interface RulesRange {
  /** Start of the opening fence line. */
  from: number;
  /** End of the closing fence line. */
  to: number;
  /** Start of the first line after the opening fence. */
  bodyFrom: number;
  /** Start of the closing fence line (the body ends right before it). */
  bodyTo: number;
}

const OPEN = /^~~~[ \t]+selfscribe[ \t]*$/i;
const CLOSE = /^~~~[ \t]*$/;

/** Finds the rules block of `doc` (D2); null when there is none or it is unclosed within `maxLines` (D3). */
export function findRulesBlock(doc: Text, maxLines = 5000): RulesRange | null {
  let n = 1;
  while (n <= doc.lines) {
    let text = doc.line(n).text;
    if (n === 1 && text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    if (!/^\s*$/.test(text)) break;
    n++;
  }
  if (n > doc.lines) return null;
  const open = doc.line(n);
  const openText = n === 1 && open.text.charCodeAt(0) === 0xfeff ? open.text.slice(1) : open.text;
  if (!OPEN.test(openText)) return null;
  const last = Math.min(doc.lines, n + maxLines);
  for (let i = n + 1; i <= last; i++) {
    const line = doc.line(i);
    if (CLOSE.test(line.text)) return { from: open.from, to: line.to, bodyFrom: open.to + 1, bodyTo: line.from };
  }
  return null;
}

/** End of the first non-blank line: edits after it cannot create a rules block. */
function headEnd(doc: Text): number {
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    if (!/^\s*$/.test(line.text)) return line.to;
  }
  return doc.length;
}

function touches(tr: Transaction, limit: number): boolean {
  let hit = false;
  tr.changes.iterChangedRanges((fromA) => {
    if (fromA <= limit) hit = true;
  });
  return hit;
}

/** The rules block of the current text, or null. */
export const rulesBlockField = StateField.define<RulesRange | null>({
  create: (state) => findRulesBlock(state.doc),
  update(range, tr) {
    if (!tr.docChanged) return range;
    const limit = range ? range.to + 1 : headEnd(tr.startState.doc) + 1;
    if (touches(tr, limit)) return findRulesBlock(tr.state.doc);
    if (!range) return null;
    const m = (p: number) => tr.changes.mapPos(p);
    const next = { from: m(range.from), to: m(range.to), bodyFrom: m(range.bodyFrom), bodyTo: m(range.bodyTo) };
    return next.from === range.from && next.to === range.to && next.bodyFrom === range.bodyFrom && next.bodyTo === range.bodyTo ? range : next;
  },
});

/** The rules block of `state` (null when absent or when the field is not installed). */
export function rulesBlock(state: EditorState): RulesRange | null {
  const r = state.field(rulesBlockField, false);
  return r === undefined ? findRulesBlock(state.doc) : r;
}

/** True when `pos` is on a line between the fences (not on the fence lines). */
export function inRulesBody(state: EditorState, pos: number): boolean {
  const r = rulesBlock(state);
  return r !== null && pos >= r.bodyFrom && pos < r.bodyTo;
}

/** True when `pos` is anywhere in the rules block, fences included. */
export function inRulesBlock(state: EditorState, pos: number): boolean {
  const r = rulesBlock(state);
  return r !== null && pos >= r.from && pos <= r.to;
}

/**
 * The document text up to the end of the rules block (so line numbers stay those of the
 * document), or '' without one. Used for slot-character inference (`set slot`).
 */
export function rulesBlockText(state: EditorState): string {
  const r = rulesBlock(state);
  return r ? state.doc.sliceString(0, r.to) : '';
}

// Rules are not prose: no spellcheck squiggles under `inline` or `->`.
const NO_SPELL = { spellcheck: 'false' };
const LINE = Decoration.line({ class: 'self-rb-line', attributes: NO_SPELL });
const FIRST = Decoration.line({ class: 'self-rb-line self-rb-first', attributes: NO_SPELL });
const LAST = Decoration.line({ class: 'self-rb-line self-rb-last', attributes: NO_SPELL });

function rulesLineDecos(view: EditorView): DecorationSet {
  const range = rulesBlock(view.state);
  if (!range) return Decoration.none;
  const doc = view.state.doc;
  const b = new RangeSetBuilder<Decoration>();
  let last = -1;
  for (const vr of view.visibleRanges) {
    const from = Math.max(vr.from, range.from);
    const to = Math.min(vr.to, range.to);
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      if (line.from > last) {
        b.add(line.from, line.from, line.from === range.from ? FIRST : line.to === range.to ? LAST : LINE);
        last = line.from;
      }
      pos = line.to + 1;
    }
  }
  return b.finish();
}

/** Line classes for the rules block (`self-rb-line`, `self-rb-first`, `self-rb-last`), visible lines only. */
export const rulesBlockLines = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = rulesLineDecos(view);
    }
    update(u: ViewUpdate): void {
      if (u.viewportChanged || u.state.field(rulesBlockField, false) !== u.startState.field(rulesBlockField, false)) {
        this.decorations = rulesLineDecos(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);
