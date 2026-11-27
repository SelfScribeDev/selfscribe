import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { modeFacet } from '../src/hybrid.js';
import { rulesBlockField } from '../src/rulesblock.js';
import { rulesBehaviour, rulesChipShown, rulesSummary, type RulesBehaviour } from '../src/rulesview.js';

const DOC = '~~~ selfscribe\nuse markdown\nline  ! _  -> p.alert\ninline  ==_==  -> mark\n~~~\n# Title\n\nBody text.\n';

function state(behaviour: RulesBehaviour, mode: 'source' | 'hybrid', caret: number): EditorState {
  return EditorState.create({ doc: DOC, selection: { anchor: caret }, extensions: [rulesBlockField, modeFacet.of(mode), rulesBehaviour(behaviour)] });
}

const body = DOC.indexOf('# Title');

describe('rules-block behaviour (v1.4 P)', () => {
  it('auto: a chip while the caret is in the body, the text when it is in the block', () => {
    expect(rulesChipShown(state('auto', 'source', body))).toBe(true);
    expect(rulesChipShown(state('auto', 'hybrid', body))).toBe(true);
    expect(rulesChipShown(state('auto', 'source', DOC.indexOf('line  !')))).toBe(false);
    // Every document opens with the caret at 0: that does not count as being in the block.
    expect(rulesChipShown(state('auto', 'source', 0))).toBe(true);
  });

  it('hidden: a chip in hybrid mode only; shown and collapsed never show one', () => {
    expect(rulesChipShown(state('hidden', 'hybrid', body))).toBe(true);
    expect(rulesChipShown(state('hidden', 'source', body))).toBe(false);
    expect(rulesChipShown(state('shown', 'hybrid', body))).toBe(false);
    expect(rulesChipShown(state('collapsed', 'hybrid', body))).toBe(false);
  });

  it('summarises the block: imported rulebooks, rules and lines', () => {
    const s = state('auto', 'source', body);
    const r = s.field(rulesBlockField);
    if (!r) throw new Error('no rules block');
    expect(rulesSummary(s, r)).toEqual({ uses: ['markdown'], rules: 2, lines: 3 });
  });

  it('no rules block, no chip', () => {
    const s = EditorState.create({ doc: '# Just text\n', extensions: [rulesBlockField, rulesBehaviour('auto')] });
    expect(rulesChipShown(s)).toBe(false);
  });
});
