import { beforeAll, describe, expect, it } from 'vitest';
import { foldable } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { selfscribeFolding } from '../src/fold.js';
import { coreField, resultField } from '../src/state.js';
import { engineResult, ready, stateWith } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const exts = [resultField, coreField, selfscribeFolding];

/** Every foldable line as `LINE: FIRST-LAST` (1-based, header line to last folded line). */
function foldLines(state: EditorState): string[] {
  const out: string[] = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    const r = foldable(state, line.from, line.to);
    if (r) out.push(`${n}: ${n}-${state.doc.lineAt(r.to).number}`);
  }
  return out;
}

const DOC = [
  '~~~ selfscribe',
  'use markdown',
  '~~~',
  '# One',
  'text',
  '',
  '## Sub',
  'more',
  '',
  '# Two',
  '- item',
  '',
].join('\n');

describe('fold service', () => {
  it('offers the engine folds (D51): rules block and sections', () => {
    const state = stateWith(DOC, exts);
    const r = engineResult(DOC);
    expect(r.folds.map((f) => f.kind)).toContain('rules');
    expect(foldLines(state)).toEqual(['1: 1-3', '4: 4-8', '7: 7-8', '10: 10-11']);
  });

  it('returns ranges equal to the engine spans', () => {
    const state = stateWith(DOC, exts);
    const r = engineResult(DOC);
    for (const f of r.folds) {
      const line = state.doc.lineAt(f.from);
      expect(foldable(state, line.from, line.to)).toEqual({ from: f.from, to: f.to });
    }
  });

  it('offers block folds', () => {
    const doc = '~~~ selfscribe\nblock ::: _ ... ::: -> div fold\n~~~\n::: x\nbody\nmore\n:::\n';
    const state = stateWith(doc, exts);
    expect(foldLines(state)).toEqual(['1: 1-3', '4: 4-7']);
  });

  it('maps folds through edits between parses', () => {
    let state = stateWith(DOC, exts);
    state = state.update({ changes: { from: 0, insert: 'new line\n' } }).state;
    expect(foldLines(state)).toEqual(['2: 2-4', '5: 5-9', '8: 8-9', '11: 11-12']);
  });

  it('offers nothing before the first result', () => {
    expect(foldLines(stateWith(DOC, exts, { result: false }))).toEqual([]);
  });
});
