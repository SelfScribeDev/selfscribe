import { beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import { cellMove, emptyRow, listBackspace, listEnter, listIndent, listLine, nextPrefix, renumberAround, renumberLists } from '../src/lists.js';
import { pasteUrlTransaction, pastedUrl, nameFromUrl } from '../src/linkpaste.js';
import { compileRules } from '../src/pattern.js';
import { rulesBlockField } from '../src/rulesblock.js';
import { coreField, resultField, setResultEffect } from '../src/state.js';
import { engineResult, ready } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const md = () => compileRules(engineResult('x\n').rules);

describe('list lines', () => {
  it('splits a line into indentation, prefix, content and suffix', () => {
    const rules = md();
    expect(listLine(rules, '  - item')).toMatchObject({ indent: '  ', prefix: '- ', content: 'item', prefixEnd: 4 });
    expect(listLine(rules, '9. nine')).toMatchObject({ prefix: '9. ', content: 'nine' });
    expect(listLine(rules, '| a | b |')).toMatchObject({ prefix: '| ', suffix: ' |', content: 'a | b' });
    expect(listLine(rules, '- ')).toMatchObject({ prefix: '- ', content: '' });
    expect(listLine(rules, '# heading')).toBeNull();
    expect(listLine(rules, 'plain')).toBeNull();
  });

  it('continues prefixes: digits count up, checked tasks continue unchecked', () => {
    const rules = md();
    expect(nextPrefix(rules, listLine(rules, '9. nine')!)).toBe('10. ');
    expect(nextPrefix(rules, listLine(rules, '- [x] done')!)).toBe('- [ ] ');
    expect(nextPrefix(rules, listLine(rules, '> quote')!)).toBe('> ');
  });

  it('builds an empty table row with the same number of cells', () => {
    expect(emptyRow(listLine(md(), '| a | b | c |')!)).toEqual({ text: '|  |  |  |', caret: 2 });
  });

  it('works for any rule set: BBCode and colour comments', () => {
    const bb = compileRules(engineResult('~~~ selfscribe\nuse bbcode\nline [*] _ -> li group ul\n~~~\n').rules);
    expect(nextPrefix(bb, listLine(bb, '[*] one')!)).toBe('[*] ');
    const cc = compileRules(engineResult('~~~ selfscribe\nuse comments\nline // ! _ -> p.critical group div\n~~~\n').rules);
    expect(listLine(cc, '// ! fire')?.prefix).toBe('// ! ');
  });
});

function st(doc: string, from: number, to = from): EditorState {
  const s = EditorState.create({ doc, extensions: [resultField, coreField, rulesBlockField], selection: EditorSelection.create([EditorSelection.range(from, to)]) });
  return s.update({ effects: setResultEffect.of(engineResult(doc)) }).state;
}

function run(s: EditorState, spec: TransactionSpec | null): { text: string; caret: number } | null {
  if (!spec) return null;
  const next = s.update(spec).state;
  return { text: next.doc.toString(), caret: next.selection.main.head };
}

describe('smart keys', () => {
  it('Enter continues a list item and splits its text', () => {
    const doc = '- one\n';
    expect(run(st(doc, 5), listEnter(st(doc, 5)))).toEqual({ text: '- one\n- \n', caret: 8 });
    const s = st('- one two\n', 5);
    expect(run(s, listEnter(s))).toEqual({ text: '- one\n- two\n', caret: 8 });
    const n = st('1. a\n', 4);
    expect(run(n, listEnter(n))?.text).toBe('1. a\n2. \n');
  });

  it('Enter on an empty item ends the list (nested ones move out first)', () => {
    const s = st('- a\n- \n', 6);
    expect(run(s, listEnter(s))).toEqual({ text: '- a\n\n', caret: 4 });
    const nested = st('- a\n  - \n', 8);
    expect(run(nested, listEnter(nested))?.text).toBe('- a\n- \n');
  });

  it('Enter in a table row adds an empty row', () => {
    const s = st('| a | b |\n', 9);
    expect(run(s, listEnter(s))).toEqual({ text: '| a | b |\n|  |  |\n', caret: 12 });
  });

  it('Enter does nothing special in paragraphs, headings or code blocks', () => {
    expect(listEnter(st('plain\n', 5))).toBeNull();
    expect(listEnter(st('# h\n', 3))).toBeNull();
    const code = '```\n- x\n```\n';
    expect(listEnter(st(code, 7))).toBeNull();
  });

  it('Backspace at a bare prefix removes it', () => {
    const s = st('- a\n- \n', 6);
    expect(run(s, listBackspace(s))).toEqual({ text: '- a\n\n', caret: 4 });
    expect(listBackspace(st('- ab\n', 3))).toBeNull();
  });

  it('Tab and Shift-Tab indent nest items by `set indent`', () => {
    const s = st('- a\n- b\n', 6);
    expect(run(s, listIndent(s, 1))?.text).toBe('- a\n  - b\n');
    const four = '~~~ selfscribe\nuse markdown\nset indent 4\n~~~\n- a\n- b\n';
    const f = st(four, four.length - 2);
    expect(run(f, listIndent(f, 1))?.text.endsWith('- a\n    - b\n')).toBe(true);
    const back = st('- a\n  - b\n', 9);
    expect(run(back, listIndent(back, -1))?.text).toBe('- a\n- b\n');
    expect(listIndent(st('plain\n', 2), 1)).toBeNull();
  });

  it('Tab moves between table cells', () => {
    const s = st('| a | bb |\n', 2);
    const next = s.update(cellMove(s, 1)!).state;
    expect(next.sliceDoc(next.selection.main.from, next.selection.main.to)).toBe('bb');
  });
});

describe('numbered lists keep counting from their first item', () => {
  /** A state with the renumbering filter, parsed as `doc`. */
  function live(doc: string): EditorState {
    const s = EditorState.create({ doc, extensions: [resultField, coreField, rulesBlockField, renumberLists] });
    return s.update({ effects: setResultEffect.of(engineResult(doc)) }).state;
  }

  it('renumbers a run from its first number, nested lists on their own', () => {
    const doc = '5. a\n1. b\n   1. inner\n   7. inner two\n9. c\n\n1. new list\n3. x\n';
    const s = st(doc, 0);
    const changes = renumberAround(s, 1, s.doc.lines);
    const fixed = s.update({ changes }).state.doc.toString();
    expect(fixed).toBe('5. a\n6. b\n   1. inner\n   2. inner two\n7. c\n\n1. new list\n2. x\n');
  });

  it('follows typing, deleting a line and pasting, as part of the same edit', () => {
    let s = live('1. one\n2. two\n3. three\n');
    // Deleting the first item: the list keeps its start, so the others move up to 1 and 2.
    s = s.update({ changes: { from: 0, to: 7 }, userEvent: 'delete' }).state;
    expect(s.doc.toString()).toBe('1. two\n2. three\n');
    // Typing a new start number: the list follows it.
    s = s.update({ changes: { from: 0, to: 1, insert: '10' }, userEvent: 'input' }).state;
    expect(s.doc.toString()).toBe('10. two\n11. three\n');
    // Deleting a middle item renumbers the ones below.
    s = live('1. a\n2. b\n3. c\n4. d\n');
    s = s.update({ changes: { from: 5, to: 10 }, userEvent: 'delete' }).state;
    expect(s.doc.toString()).toBe('1. a\n2. c\n3. d\n');
    // An undo is left alone (it puts back what was there).
    const undo = s.update({ changes: { from: 0, to: 1, insert: '4' }, userEvent: 'undo' }).state;
    expect(undo.doc.toString()).toBe('4. a\n2. c\n3. d\n');
  });

  it('works for any numbered rule, not only Markdown', () => {
    const doc = '~~~ selfscribe\nline (_#) _ -> li group ol\n~~~\n(3) a\n(9) b\n';
    const s = st(doc, doc.length);
    const fixed = s.update({ changes: renumberAround(s, 1, s.doc.lines) }).state.doc.toString();
    expect(fixed.endsWith('(3) a\n(4) b\n')).toBe(true);
  });
});

describe('pasting an address', () => {
  it('knows an address and a picture name', () => {
    expect(pastedUrl(' https://x.example/a?b=1 ')).toBe('https://x.example/a?b=1');
    expect(pastedUrl('see https://x.example')).toBeNull();
    expect(pastedUrl('mailto:ana@example.com')).toBe('mailto:ana@example.com');
    expect(nameFromUrl('https://x.example/img/harbour-at_dawn.jpg?w=2')).toBe('harbour at dawn');
  });

  it('over selected words makes a link with the document\'s link rule', () => {
    const doc = 'Read the tide table today.\n';
    const s = st(doc, 9, 19);
    expect(run(s, pasteUrlTransaction(s, 'https://tides.example/'))?.text).toBe('Read the [tide table](https://tides.example/) today.\n');
    // BBCode's link rule, the same way.
    const bb = '~~~ selfscribe\nuse bbcode\n~~~\nRead the tide table.\n';
    const at = bb.indexOf('tide');
    const sb = st(bb, at, at + 10);
    expect(run(sb, pasteUrlTransaction(sb, 'https://t.example'))?.text).toContain('[url=https://t.example]tide table[/url]');
  });

  it('makes a picture an image, and leaves other pastes alone', () => {
    const doc = 'Here: \n';
    const s = st(doc, 6);
    expect(run(s, pasteUrlTransaction(s, 'https://x.example/boats-at-dawn.png'))?.text).toBe('Here: ![boats at dawn](https://x.example/boats-at-dawn.png)\n');
    // No selection and not a picture: an ordinary paste (the address links itself).
    expect(pasteUrlTransaction(s, 'https://x.example/')).toBeNull();
    // Not an address, or replacing an address: ordinary pastes.
    const t = st('a word\n', 2, 6);
    expect(pasteUrlTransaction(t, 'two words')).toBeNull();
    const u = st('https://old.example\n', 0, 19);
    expect(pasteUrlTransaction(u, 'https://new.example')).toBeNull();
  });
});
