// Rule-driven block tools (v1.4 W, D95): turn lines into any line or block rule of the
// document, duplicate, delete and move blocks. The choices are the slash menu's items (the
// document's own rules, grouped by kind); everything is a plain text change.
//
// "Turn into" reads each line's content through the line rule that matches it (so `## Title`,
// `- Title` and `// ! Title` all have the content `Title`), unwraps a block rule's opener and
// closer when the lines are exactly one such block, and writes the content back through the
// chosen rule's skeleton. Digit slots count up (`1.`, `2.`, `3.`).

import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import { type CompiledRule, compileRules, contentSlots, lineSubject, matchElems, matchLineRule } from './pattern.js';
import { rulesBlockText } from './rulesblock.js';
import { slashItems, type SlashItem } from './slash.js';
import { resultField } from './state.js';

/** A target for "turn into": a slash item (a rule of the document) or plain text. */
export type TurnTarget = SlashItem | 'plain';

function compiledOf(state: EditorState): CompiledRule[] {
  const result = state.field(resultField, false);
  return result ? compileRules(result.rules, rulesBlockText(state)) : [];
}

/** The "turn into" choices of a document: its line and block rules (the slash menu's items). */
export function turnIntoItems(state: EditorState): SlashItem[] {
  const result = state.field(resultField, false);
  return result ? slashItems(result.rules, rulesBlockText(state)) : [];
}

/** Whole lines covering `[from, to)`: the first line's start and the last line's end. */
export function lineSpan(state: EditorState, from: number, to: number): { from: number; to: number } {
  const a = state.doc.lineAt(Math.min(from, state.doc.length));
  const endPos = to > from ? to - 1 : to;
  const b = state.doc.lineAt(Math.max(a.from, Math.min(endPos, state.doc.length)));
  return { from: a.from, to: b.to };
}

/** The content of one line: what its line rule's content slot holds, else the line itself. */
export function lineContent(rules: readonly CompiledRule[], text: string): string {
  const { subject } = lineSubject(text);
  const hit = matchLineRule(rules, subject);
  if (!hit) return subject;
  const lits = hit.rule.pattern.open.some((e) => e.kind === 'lit' && e.text.trim() !== '');
  if (!lits) return subject;
  const n = contentSlots(hit.rule)[0];
  return n === undefined ? subject : (hit.match.slots.get(n) ?? subject).trim();
}

/** The inner lines when `lines` are exactly one block rule's opener, body and closer. */
function unwrapBlock(rules: readonly CompiledRule[], lines: string[]): string[] | null {
  if (lines.length < 2) return null;
  const first = lineSubject(lines[0] as string).subject;
  const last = lineSubject(lines[lines.length - 1] as string).subject;
  for (const r of rules) {
    if (r.rule.where !== 'block' || !r.pattern.close) continue;
    // A bare opener (a fence without its language) matches with its slot empty.
    const opens = matchElems(r.pattern.open, first) ?? matchElems(r.pattern.open, `${first} `);
    if (opens && matchElems(r.pattern.close, last)) return lines.slice(1, -1);
  }
  return null;
}

/** The new text of `lines` turned into `target`. */
export function turnText(rules: readonly CompiledRule[], lines: readonly string[], target: TurnTarget): string {
  const inner = unwrapBlock(rules, [...lines]);
  const contents = inner ?? lines.map((l) => lineContent(rules, l));
  if (target === 'plain') return contents.join('\n');
  const before = target.text.slice(0, target.caret);
  const after = target.text.slice(target.caret);
  // A block skeleton is `open\n\nclose` with the caret on the empty line: the lines go there.
  if (target.kind === 'block') return `${before}${contents.join('\n')}${after}`;
  const numbered = /\d+/.test(before);
  let n = 0;
  return contents
    .map((c) => {
      if (c.trim() === '') return '';
      n++;
      const prefix = numbered ? before.replace(/\d+/, String(n)) : before;
      return `${prefix}${c.trim()}${after}`;
    })
    .join('\n');
}

/** Turns the lines of `[from, to)` into `target` (a rule of the document, or plain text). */
export function turnInto(state: EditorState, from: number, to: number, target: TurnTarget): TransactionSpec | null {
  const span = lineSpan(state, from, to);
  const lines = state.sliceDoc(span.from, span.to).split('\n');
  const insert = turnText(compiledOf(state), lines, target);
  if (insert === state.sliceDoc(span.from, span.to)) return null;
  return { changes: { from: span.from, to: span.to, insert }, selection: EditorSelection.cursor(span.from + insert.length), userEvent: 'input.turn', scrollIntoView: true };
}

/** The separator between blocks around `[from, to)`: what the document uses there, else a blank line. */
function separatorAfter(state: EditorState, to: number): string {
  const rest = state.sliceDoc(to, Math.min(state.doc.length, to + 8));
  const m = /^\r?\n(?:[ \t]*\r?\n)*/.exec(rest);
  return m && m[0].length > 0 ? m[0] : '\n\n';
}

/** Duplicates the block `[from, to)` below itself. */
export function duplicateBlock(state: EditorState, from: number, to: number): TransactionSpec {
  const span = lineSpan(state, from, to);
  const text = state.sliceDoc(span.from, span.to);
  const sep = separatorAfter(state, span.to);
  const at = span.to + sep.length + text.length;
  return { changes: { from: span.to, insert: `${sep}${text}` }, selection: EditorSelection.cursor(at), userEvent: 'input.duplicate', scrollIntoView: true };
}

/** Deletes the block `[from, to)` with the blank lines after it. */
export function deleteBlock(state: EditorState, from: number, to: number): TransactionSpec {
  const span = lineSpan(state, from, to);
  const rest = state.sliceDoc(span.to);
  if (/^\s*$/.test(rest) && span.from > 0) {
    // The last block: take the blank lines before it instead, keeping the final line break.
    const b = /(?:\r?\n[ \t]*)+$/.exec(state.sliceDoc(0, span.from));
    const from = span.from - (b?.[0].length ?? 0);
    return { changes: { from, to: span.to }, selection: EditorSelection.cursor(from), userEvent: 'delete.block' };
  }
  const m = /^(?:\r?\n[ \t]*)+/.exec(rest);
  const end = span.to + (m?.[0].length ?? 0);
  return { changes: { from: span.from, to: end }, selection: EditorSelection.cursor(span.from), userEvent: 'delete.block' };
}

/**
 * Moves block `[from, to)` above the previous block or below the next one. `blocks` are the
 * document's block spans in order (the engine result's).
 */
export function moveBlock(state: EditorState, from: number, to: number, dir: -1 | 1, blocks: readonly { from: number; to: number }[]): TransactionSpec | null {
  const me = lineSpan(state, from, to);
  // The block whose lines overlap ours.
  const i = blocks.findIndex((b) => b.from <= me.to && b.to >= me.from);
  const other = blocks[i + dir];
  if (i < 0 || !other) return null;
  const them = lineSpan(state, other.from, other.to);
  const [a, b] = dir < 0 ? [them, me] : [me, them];
  if (a.to > b.from) return null;
  const first = state.sliceDoc(a.from, a.to);
  const between = state.sliceDoc(a.to, b.from);
  const second = state.sliceDoc(b.from, b.to);
  const insert = `${second}${between}${first}`;
  const caret = dir < 0 ? a.from : a.from + second.length + between.length;
  return { changes: { from: a.from, to: b.to, insert }, selection: EditorSelection.cursor(caret), userEvent: 'move.block', scrollIntoView: true };
}

/**
 * Moves the block at `[from, to)` before or after another block (drag and drop, v1.5 X9): its
 * lines leave with the blank lines after them (before them, for the last block) and arrive with
 * a blank line between them and the target. Null when the target overlaps the block.
 */
export function moveBlockTo(state: EditorState, from: number, to: number, target: { from: number; to: number }, place: 'before' | 'after'): TransactionSpec | null {
  const me = lineSpan(state, from, to);
  const them = lineSpan(state, target.from, target.to);
  if (them.from < me.to && them.to > me.from) return null;
  const doc = state.doc;
  const text = doc.sliceString(me.from, me.to);
  let start = me.from;
  let end = me.to;
  while (end < doc.length && doc.sliceString(end, end + 1) === '\n') end++;
  if (end >= doc.length) {
    end = me.to;
    while (start > 0 && doc.sliceString(start - 1, start) === '\n') start--;
  }
  const at = place === 'before' ? them.from : them.to;
  if (at > start && at < end) return null;
  const insert = place === 'before' ? `${text}\n\n` : `\n\n${text}`;
  const parts = [
    { from: start, to: end },
    { from: at, insert },
  ].sort((x, y) => x.from - y.from || ('insert' in x ? -1 : 1));
  const changes = state.changes(parts);
  const landed = changes.mapPos(at, place === 'before' ? -1 : 1) + (place === 'after' ? 2 : 0);
  return { changes, selection: EditorSelection.cursor(Math.min(landed, changes.newLength)), userEvent: 'move.block', scrollIntoView: true };
}
