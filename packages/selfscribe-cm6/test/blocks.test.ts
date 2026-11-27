import { beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import { deleteBlock, duplicateBlock, lineContent, moveBlock, moveBlockTo, turnInto, turnIntoItems, turnText } from '../src/blocks.js';
import { compileRules } from '../src/pattern.js';
import { rulesBlockField } from '../src/rulesblock.js';
import { coreField, resultField, setResultEffect } from '../src/state.js';
import { engineResult, ready } from './helpers.js';

beforeAll(async () => {
  await ready;
});

function st(doc: string): EditorState {
  const s = EditorState.create({ doc, extensions: [resultField, coreField, rulesBlockField], selection: EditorSelection.cursor(0) });
  return s.update({ effects: setResultEffect.of(engineResult(doc)) }).state;
}

const apply = (s: EditorState, spec: TransactionSpec | null) => (spec ? s.update(spec).state.doc.toString() : null);
const item = (s: EditorState, label: string) => {
  const found = turnIntoItems(s).find((i) => i.label === label);
  if (!found) throw new Error(`no item ${label}: ${turnIntoItems(s).map((i) => i.label).join(', ')}`);
  return found;
};

describe('turn into (v1.4 W, D95)', () => {
  it('reads the content of any line rule', () => {
    const rules = compileRules(engineResult('x\n').rules);
    expect(lineContent(rules, '## Title')).toBe('Title');
    expect(lineContent(rules, '  - item')).toBe('item');
    expect(lineContent(rules, '3. three')).toBe('three');
    expect(lineContent(rules, 'plain words')).toBe('plain words');
  });

  it('turns a paragraph into a heading, a list, a quote and back', () => {
    const doc = 'One\n\nTwo\n';
    const s = st(doc);
    expect(apply(s, turnInto(s, 0, 3, item(s, 'Heading 2')))).toBe('## One\n\nTwo\n');
    const list = st('## One\nTwo\n');
    expect(apply(list, turnInto(list, 0, 10, item(list, 'Numbered list')))).toBe('1. One\n2. Two\n');
    const bullets = st('1. One\n2. Two\n');
    expect(apply(bullets, turnInto(bullets, 0, 13, item(bullets, 'Bulleted list')))).toBe('- One\n- Two\n');
    expect(apply(bullets, turnInto(bullets, 0, 13, 'plain'))).toBe('One\nTwo\n');
  });

  it('wraps lines in a block rule and unwraps them again', () => {
    const s = st('let a = 1;\n');
    const code = turnIntoItems(s).find((i) => i.kind === 'block' && i.label === 'Code block');
    expect(code).toBeDefined();
    const wrapped = apply(s, turnInto(s, 0, 10, code!))!;
    expect(wrapped).toMatch(/^```[^\n]*\nlet a = 1;\n```\n$/);
    const again = st(wrapped);
    expect(apply(again, turnInto(again, 0, wrapped.length - 1, 'plain'))).toBe('let a = 1;\n');
  });

  it('works with a custom line rule', () => {
    const doc = '~~~ selfscribe\nuse markdown\nline // ! _ -> p.urgent\n~~~\nFire\n';
    const s = st(doc);
    const urgent = turnIntoItems(s).find((i) => i.rule.pattern.startsWith('// !'));
    expect(urgent).toBeDefined();
    const at = doc.indexOf('Fire');
    expect(apply(s, turnInto(s, at, at + 4, urgent!))).toBe(doc.replace('Fire', '// ! Fire'));
    expect(turnText(compileRules(engineResult(doc).rules), ['// ! Fire'], 'plain')).toBe('Fire');
  });
});

describe('block moves (v1.4 W)', () => {
  const doc = 'A\n\nB\n\nC\n';
  const blocks = [
    { from: 0, to: 1 },
    { from: 3, to: 4 },
    { from: 6, to: 7 },
  ];

  it('duplicates, deletes and moves blocks, keeping the blank lines', () => {
    const s = st(doc);
    expect(apply(s, duplicateBlock(s, 3, 4))).toBe('A\n\nB\n\nB\n\nC\n');
    expect(apply(s, deleteBlock(s, 3, 4))).toBe('A\n\nC\n');
    expect(apply(s, deleteBlock(s, 6, 7))).toBe('A\n\nB\n');
    expect(apply(s, moveBlock(s, 3, 4, -1, blocks))).toBe('B\n\nA\n\nC\n');
    expect(apply(s, moveBlock(s, 3, 4, 1, blocks))).toBe('A\n\nC\n\nB\n');
    expect(moveBlock(s, 0, 1, -1, blocks)).toBeNull();
  });
});

describe('moveBlockTo (v1.5 X9)', () => {
  const doc = '# A\n\npara a\n\n- x\n- y\n\nlast';
  const spans = (s: string) => {
    const at = (t: string) => ({ from: s.indexOf(t), to: s.indexOf(t) + t.length });
    return at;
  };
  it('moves a block before another, with a blank line between', () => {
    const state = EditorState.create({ doc });
    const at = spans(doc);
    const spec = moveBlockTo(state, at('- x\n- y').from, at('- x\n- y').to, at('para a'), 'before');
    expect(spec).not.toBeNull();
    expect(state.update(spec!).state.doc.toString()).toBe('# A\n\n- x\n- y\n\npara a\n\nlast');
  });
  it('moves the first block after the last one', () => {
    const state = EditorState.create({ doc });
    const at = spans(doc);
    const spec = moveBlockTo(state, at('# A').from, at('# A').to, at('last'), 'after');
    expect(state.update(spec!).state.doc.toString()).toBe('para a\n\n- x\n- y\n\nlast\n\n# A');
  });
  it('moves the last block to the top', () => {
    const state = EditorState.create({ doc });
    const at = spans(doc);
    const spec = moveBlockTo(state, at('last').from, at('last').to, at('# A'), 'before');
    expect(state.update(spec!).state.doc.toString()).toBe('last\n\n# A\n\npara a\n\n- x\n- y');
  });
  it('refuses a target inside the block', () => {
    const state = EditorState.create({ doc });
    const at = spans(doc);
    expect(moveBlockTo(state, at('- x\n- y').from, at('- x\n- y').to, at('- y'), 'before')).toBeNull();
  });
});
