// Smart editing for line rules that build lists, quotes and tables (`group`, `nest`, `split`):
// Enter continues the line's prefix (digit slots count up), Enter on an empty item ends the
// list, Tab / Shift-Tab indent `nest` items by the document's `set indent`, Tab moves between
// the cells of a `split` row, and Backspace right after a bare prefix removes it. The prefixes
// come from the rules' own patterns, so a BBCode `[*] _` list or a `// ! _` comment list works
// exactly like Markdown's `- _`.

import { EditorSelection, EditorState, type Extension, Prec, type TransactionSpec } from '@codemirror/state';
import { type EditorView, keymap } from '@codemirror/view';
import type { Rule } from 'selfscribe';
import { type CompiledRule, type Match, type PatElem, compileRules, lineSubject, matchLineRule } from './pattern.js';
import { inspectAt } from './inspect.js';
import { inRulesBlock, rulesBlockText } from './rulesblock.js';
import { resultField } from './state.js';

/** A line matched by a line rule: its parts, as offsets into the line text. */
export interface ListLine {
  rule: CompiledRule;
  indent: string;
  /** Length of indentation plus the literal prefix up to the content slot. */
  prefixEnd: number;
  /** The prefix text as written on this line (`12. `). */
  prefix: string;
  /** The text after the content slot (a table row's closing ` |`), as written. */
  suffix: string;
  /** The content slot text. */
  content: string;
  match: Match;
}

/** Rules that smart editing applies to: `line` rules with `group`, `nest` or `split`. */
export function isListRule(rule: Rule): boolean {
  return rule.where === 'line' && rule.target !== 'hidden' && (rule.modifiers.group !== null || rule.modifiers.nest || rule.modifiers.split !== null);
}

function lastSlot(elems: PatElem[]): number {
  for (let i = elems.length - 1; i >= 0; i--) if ((elems[i] as PatElem).kind === 'slot') return i;
  return -1;
}

/**
 * Matches `text` (a whole line) against the rules. Returns the parts when the best line rule
 * is a list rule whose last slot is its only content slot.
 */
export function listLine(rules: readonly CompiledRule[], text: string): ListLine | null {
  const { indent, subject } = lineSubject(text);
  // The engine trims trailing spaces (D32); an empty item `- ` is still an item here.
  let hit = matchLineRule(rules, subject);
  if (!hit || !isListRule(hit.rule.rule)) {
    const untrimmed = text.slice(indent.length);
    if (untrimmed !== subject) {
      const again = matchLineRule(rules, untrimmed);
      if (again && isListRule(again.rule.rule)) hit = again;
    }
  }
  if (!hit || !isListRule(hit.rule.rule)) return null;
  const elems = hit.rule.pattern.open;
  const at = lastSlot(elems);
  if (at < 0) return null;
  const last = elems[at] as Extract<PatElem, { kind: 'slot' }>;
  let prefix = '';
  let digit = 0;
  for (let i = 0; i < at; i++) {
    const e = elems[i] as PatElem;
    if (e.kind === 'lit') prefix += e.text;
    else if (e.kind === 'digits') prefix += hit.match.digits[digit++] ?? '1';
    else return null; // several slots: not a simple prefix
  }
  const suffix = elems
    .slice(at + 1)
    .map((e) => (e.kind === 'lit' ? e.text : ''))
    .join('');
  const content = hit.match.slots.get(last.n) ?? '';
  return { rule: hit.rule, indent, prefixEnd: indent.length + prefix.length, prefix, suffix, content, match: hit.match };
}

/** The prefix for the next item after `line`: digits count up, a checked item continues unchecked. */
export function nextPrefix(rules: readonly CompiledRule[], line: ListLine): string {
  let rule = line.rule;
  const input = rule.rule.modifiers.input;
  if (input?.checked) {
    const sibling = rules.find(
      (r) =>
        r.rule.where === 'line' &&
        r.rule.modifiers.group === rule.rule.modifiers.group &&
        r.rule.modifiers.input?.kind === input.kind &&
        !r.rule.modifiers.input.checked,
    );
    if (sibling) rule = sibling;
  }
  let out = '';
  let digit = 0;
  const elems = rule.pattern.open;
  const at = lastSlot(elems);
  for (let i = 0; i < at; i++) {
    const e = elems[i] as PatElem;
    if (e.kind === 'lit') out += e.text;
    else if (e.kind === 'digits') {
      const d = rule === line.rule ? line.match.digits[digit] : undefined;
      digit++;
      out += d === undefined ? '1' : String(Number(d) + 1);
    }
  }
  return out;
}

/** The cells of a `split` row's content (split on the unescaped separator, D66.1). */
export function splitCells(content: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '\\' && i + 1 < content.length) {
      cur += content.slice(i, i + 2);
      i++;
    } else if (content.startsWith(sep, i)) {
      out.push(cur);
      cur = '';
      i += sep.length - 1;
    } else cur += content[i];
  }
  out.push(cur);
  return out;
}

/** An empty row with the same number of cells as `line`, and the caret offset in it. */
export function emptyRow(line: ListLine): { text: string; caret: number } {
  const split = line.rule.rule.modifiers.split;
  const n = split ? splitCells(line.content, split.sep).length : 1;
  const cells = Array.from({ length: n }, () => '').join(` ${split?.sep ?? '|'} `);
  return { text: `${line.indent}${line.prefix}${cells}${line.suffix}`, caret: line.indent.length + line.prefix.length };
}

function rulesOf(state: EditorState): CompiledRule[] | null {
  const result = state.field(resultField, false);
  if (!result) return null;
  if (inVerbatimBlock(state, state.selection.main.head)) return null;
  return compileRules(result.rules, rulesBlockText(state));
}

/** True when `pos` is inside a `verbatim` block rule's node (a code block), per the last result. */
export function inVerbatimBlock(state: EditorState, pos: number): boolean {
  const result = state.field(resultField, false);
  if (!result) return false;
  const hit = inspectAt(result, pos);
  return hit?.stack.some((n) => n.rule.where === 'block' && n.rule.modifiers.verbatim && n.from < pos && n.to > pos) ?? false;
}

/** Indent unit for `nest` rules: the document's `set indent` spaces (01 §2, default 2). */
export function indentOf(state: EditorState): number {
  const n = state.field(resultField, false)?.settings.indent ?? 2;
  return Number.isInteger(n) && n >= 1 && n <= 16 ? n : 2;
}

/** Enter: continue, split or end the list item at the caret. */
export function listEnter(state: EditorState): TransactionSpec | null {
  const sel = state.selection.main;
  if (!sel.empty || state.selection.ranges.length > 1 || inRulesBlock(state, sel.head)) return null;
  const rules = rulesOf(state);
  if (!rules) return null;
  const line = state.doc.lineAt(sel.head);
  const item = listLine(rules, line.text);
  if (!item) return null;
  const col = sel.head - line.from;
  if (col < item.prefixEnd) return null;
  const split = item.rule.rule.modifiers.split;
  if (item.content.trim() === '' || (split && splitCells(item.content, split.sep).every((c) => c.trim() === ''))) {
    // An empty item ends the list: nested items move out a level first.
    if (item.indent.length > 0 && item.rule.rule.modifiers.nest) return outdentLines(state, [line.number]);
    return { changes: { from: line.from, to: line.to, insert: '' }, selection: EditorSelection.cursor(line.from), userEvent: 'delete.list', scrollIntoView: true };
  }
  if (split || item.suffix) {
    // Rows with a closing literal (tables): Enter anywhere in the row adds an empty row below.
    const row = emptyRow(item);
    return {
      changes: { from: line.to, insert: `\n${row.text}` },
      selection: EditorSelection.cursor(line.to + 1 + row.caret),
      userEvent: 'input.list',
      scrollIntoView: true,
    };
  }
  const prefix = `${item.indent}${nextPrefix(rules, item)}`;
  const rest = state.sliceDoc(sel.head, line.to);
  // Trailing spaces before the caret stay behind; the moved text starts clean.
  return {
    changes: { from: sel.head, to: line.to, insert: `\n${prefix}${rest.trimStart()}` },
    selection: EditorSelection.cursor(sel.head + 1 + prefix.length),
    userEvent: 'input.list',
    scrollIntoView: true,
  };
}

/** Backspace right after a bare prefix (`- |`, `12. |`): removes the prefix. */
export function listBackspace(state: EditorState): TransactionSpec | null {
  const sel = state.selection.main;
  if (!sel.empty || state.selection.ranges.length > 1 || inRulesBlock(state, sel.head)) return null;
  const rules = rulesOf(state);
  if (!rules) return null;
  const line = state.doc.lineAt(sel.head);
  const item = listLine(rules, line.text);
  if (!item || item.rule.rule.modifiers.split) return null;
  if (sel.head - line.from !== item.prefixEnd) return null;
  const from = line.from + item.indent.length;
  return { changes: { from, to: line.from + item.prefixEnd, insert: '' }, selection: EditorSelection.cursor(from), userEvent: 'delete.list' };
}

function selectedLines(state: EditorState): number[] {
  const out = new Set<number>();
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number;
    let b = state.doc.lineAt(r.to).number;
    if (b > a && r.to === state.doc.line(b).from) b--;
    for (let n = a; n <= b; n++) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}

function outdentLines(state: EditorState, lines: number[]): TransactionSpec {
  const unit = indentOf(state);
  const changes = [];
  for (const n of lines) {
    const line = state.doc.line(n);
    const ws = /^[ \t]*/.exec(line.text)?.[0] ?? '';
    if (ws.length === 0) continue;
    const remove = ws[0] === '\t' ? 1 : Math.min(unit, ws.length - ws.trimStart().length, ws.search(/[^ ]|$/));
    if (remove > 0) changes.push({ from: line.from, to: line.from + remove });
  }
  return { changes, userEvent: 'delete.dedent' };
}

/** Tab / Shift-Tab on `nest` items: indent or outdent every selected item by `set indent`. */
export function listIndent(state: EditorState, dir: 1 | -1): TransactionSpec | null {
  if (inRulesBlock(state, state.selection.main.head)) return null;
  const rules = rulesOf(state);
  if (!rules) return null;
  const lines = selectedLines(state);
  const items = lines.filter((n) => listLine(rules, state.doc.line(n).text)?.rule.rule.modifiers.nest);
  if (items.length === 0) return null;
  if (dir < 0) {
    return outdentLines(state, items);
  }
  const pad = ' '.repeat(indentOf(state));
  return { changes: items.map((n) => ({ from: state.doc.line(n).from, insert: pad })), userEvent: 'input.indent' };
}

/** Tab / Shift-Tab in a `split` row: moves to the next or previous cell. */
export function cellMove(state: EditorState, dir: 1 | -1): TransactionSpec | null {
  const sel = state.selection.main;
  if (state.selection.ranges.length > 1 || inRulesBlock(state, sel.head)) return null;
  const rules = rulesOf(state);
  if (!rules) return null;
  const line = state.doc.lineAt(sel.head);
  const item = listLine(rules, line.text);
  const split = item?.rule.rule.modifiers.split;
  if (!item || !split) return null;
  // Cell content starts: after the prefix and after each separator.
  const starts: number[] = [item.prefixEnd];
  const contentEnd = item.prefixEnd + item.content.length;
  let off = item.prefixEnd;
  for (const cell of splitCells(item.content, split.sep).slice(0, -1)) {
    off += cell.length + split.sep.length;
    starts.push(off);
  }
  const col = sel.head - line.from;
  let index = 0;
  for (let i = 0; i < starts.length; i++) if (col >= (starts[i] as number) - (i === 0 ? 0 : 1)) index = i;
  const target = index + dir;
  if (target < 0) return { selection: EditorSelection.cursor(line.from + item.prefixEnd) };
  if (target >= starts.length) {
    const next = line.number < state.doc.lines ? state.doc.line(line.number + 1) : null;
    const nextItem = next ? listLine(rules, next.text) : null;
    if (next && nextItem?.rule.rule.modifiers.split) return { selection: cellSelection(next.text, next.from, nextItem.prefixEnd, splitCells(nextItem.content, split.sep)[0] ?? '') };
    return { selection: EditorSelection.cursor(line.from + contentEnd) };
  }
  const start = starts[target] as number;
  const cells = splitCells(item.content, split.sep);
  return { selection: cellSelection(line.text, line.from, start, cells[target] ?? '') };
}

function cellSelection(_text: string, lineFrom: number, start: number, cell: string): EditorSelection {
  const lead = cell.length - cell.trimStart().length;
  const trimmed = cell.trim();
  const a = lineFrom + start + lead;
  return trimmed ? EditorSelection.single(a, a + trimmed.length) : EditorSelection.single(lineFrom + start + Math.min(1, cell.length));
}

function run(fn: (state: EditorState) => TransactionSpec | null) {
  return (view: EditorView): boolean => {
    if (view.state.readOnly) return false;
    const spec = fn(view.state);
    if (!spec) return false;
    if (spec.changes || spec.selection) view.dispatch(spec);
    return true;
  };
}

/** Lines a renumbering looks through each way, so typing in a very long list stays instant. */
const RUN_MAX = 2000;

/** An item of a numbered list (a list rule with a digit slot): where its number is. */
interface Numbered {
  line: number;
  indent: number;
  rule: CompiledRule;
  /** Offsets in the document of the number's digits. */
  from: number;
  to: number;
  value: number;
}

function numberedAt(state: EditorState, rules: readonly CompiledRule[], n: number): Numbered | null {
  const line = state.doc.line(n);
  const item = listLine(rules, line.text);
  if (!item || !item.rule.pattern.open.some((e) => e.kind === 'digits')) return null;
  // `prefix` is the text after the indentation (`12. `).
  const m = /\d+/.exec(item.prefix);
  if (!m) return null;
  const from = line.from + item.indent.length + m.index;
  return { line: n, indent: item.indent.length, rule: item.rule, from, to: from + m[0].length, value: Number(m[0]) };
}

/**
 * Changes that number the list around lines `a`..`b` from its first item: 5, 6, 7 whatever was
 * typed after it. A run is the items of one rule at one indent; deeper lines (nested lists,
 * their own count) are passed over, a blank line or any other line ends it.
 */
export function renumberAround(
  state: EditorState,
  a: number,
  b: number,
  startOf: (first: { line: number; from: number; value: number }) => number = (f) => f.value,
): { from: number; to: number; insert: string }[] {
  const rules = rulesOf(state);
  if (!rules) return [];
  const out: { from: number; to: number; insert: string }[] = [];
  const done = new Set<number>();
  for (let n = a; n <= b; n++) {
    const start = numberedAt(state, rules, n);
    if (!start || done.has(n)) continue;
    // Up to the first item of the run.
    let first = start;
    for (let k = n - 1; k >= Math.max(1, n - RUN_MAX); k--) {
      const text = state.doc.line(k).text;
      if (text.trim() === '') break;
      const it = numberedAt(state, rules, k);
      const indent = text.length - text.trimStart().length;
      if (it && it.indent === start.indent && it.rule === start.rule) first = it;
      else if (indent <= start.indent) break;
    }
    // Down from it, numbering as it goes.
    let next = startOf(first);
    for (let k = first.line; k <= Math.min(state.doc.lines, first.line + RUN_MAX); k++) {
      const text = state.doc.line(k).text;
      if (k > first.line && text.trim() === '') break;
      const it = numberedAt(state, rules, k);
      const indent = text.length - text.trimStart().length;
      if (it && it.indent === start.indent && it.rule === start.rule) {
        done.add(k);
        if (it.value !== next) out.push({ from: it.from, to: it.to, insert: String(next) });
        next++;
      } else if (indent <= start.indent) break;
    }
  }
  return out;
}

/** Keeps numbered lists counting from their first item as you type, delete or move lines (one undo step with the edit). */
export const renumberLists: Extension = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || !(tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('move'))) return tr;
  const state = tr.state;
  if (!state.field(resultField, false)) return tr;
  let a = Infinity;
  let b = 0;
  tr.changes.iterChangedRanges((_fa, _ta, fromB, toB) => {
    a = Math.min(a, state.doc.lineAt(fromB).number);
    b = Math.max(b, state.doc.lineAt(Math.min(toB, state.doc.length)).number);
  });
  if (a > b) return tr;
  // A run keeps the start it had before the edit (deleting `1.` leaves `1. 2.`), unless the
  // edit changed the first number itself (typing `10.` over `1.`).
  const before = tr.startState;
  const oldRules = rulesOf(before);
  const startOf = (first: { line: number; from: number; value: number }): number => {
    if (!oldRules) return first.value;
    const old = tr.changes.invertedDesc.mapPos(first.from, 1);
    const at = numberedAt(before, oldRules, before.doc.lineAt(old).number);
    if (!at || at.value !== first.value) return first.value;
    let top = at;
    for (let k = at.line - 1; k >= Math.max(1, at.line - RUN_MAX); k--) {
      const text = before.doc.line(k).text;
      if (text.trim() === '') break;
      const it = numberedAt(before, oldRules, k);
      const indent = text.length - text.trimStart().length;
      if (it && it.indent === at.indent && it.rule.rule.id === at.rule.rule.id) top = it;
      else if (indent <= at.indent) break;
    }
    return top.value;
  };
  // The line after the change too: deleting an item renumbers the ones below it.
  const changes = renumberAround(state, Math.max(1, a - 1), Math.min(state.doc.lines, b + 1), startOf);
  return changes.length === 0 ? tr : [tr, { changes, sequential: true }];
});

/** The smart list keys (high precedence, so they run before the default Enter and Tab). */
export function smartLists(): Extension {
  return [
    Prec.high(
      keymap.of([
        { key: 'Enter', run: run(listEnter) },
        { key: 'Backspace', run: run(listBackspace) },
        { key: 'Tab', run: run((s) => cellMove(s, 1) ?? listIndent(s, 1)) },
        { key: 'Shift-Tab', run: run((s) => cellMove(s, -1) ?? listIndent(s, -1)) },
      ]),
    ),
    renumberLists,
  ];
}
