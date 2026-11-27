import { beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection } from '@codemirror/state';
import { caretOrigin, isQuietRule, madeByAt, plainRuleName, ruleSourceName, shortPattern } from '../src/index.js';
import { coreField, resultField } from '../src/state.js';
import { rulesBlockField } from '../src/rulesblock.js';
import { engineResult, ready, stateWith } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const DOC = '~~~ selfscribe\nuse comments\n~~~\n// ! Critical: the deploy script clears the cache\n\nPlain words here.\n';

describe('which rule made a position', () => {
  it('names the comments rule for a red line, with its rulebook and line', () => {
    const res = engineResult(DOC);
    const hit = madeByAt(res, DOC.indexOf('deploy'), { quiet: false });
    expect(hit).not.toBeNull();
    expect(hit!.rule.target).toBe('p');
    expect(hit!.rule.classes).toEqual(['critical']);
    expect(hit!.rule.origin.file).toBe('comments');
    expect(hit!.rule.origin.level).toBe('builtin');
    expect(ruleSourceName(hit!.rule)).toBe('comments');
    expect(plainRuleName(hit!.rule)).toBe('Critical');
    expect(isQuietRule(hit!.rule)).toBe(false);
  });

  it('finds nothing on plain text', () => {
    const res = engineResult(DOC);
    expect(madeByAt(res, DOC.indexOf('Plain words') + 2, { quiet: false })).toBeNull();
  });

  it('passes over Markdown rules for the chip, keeps them for the hover card', () => {
    const src = '~~~ selfscribe\nuse markdown\nline ! _ -> p.alert { color: red }\n~~~\n! a **bold** word\n\n# Title\n';
    const res = engineResult(src);
    const bold = src.indexOf('bold') + 1;
    expect(madeByAt(res, bold, { quiet: true })!.rule.target).toBe('strong');
    const loud = madeByAt(res, bold, { quiet: false })!;
    expect(loud.rule.classes).toEqual(['alert']);
    expect(ruleSourceName(loud.rule)).toBe('this document');
    const heading = src.indexOf('Title');
    expect(isQuietRule(madeByAt(res, heading, { quiet: true })!.rule)).toBe(true);
    expect(madeByAt(res, heading, { quiet: false })).toBeNull();
  });

  it('shows the chip for an empty caret on rule-made text, not in the rules block', () => {
    const ext = [resultField, coreField, rulesBlockField];
    const on = stateWith(DOC, ext, { cursor: DOC.indexOf('deploy') });
    expect(caretOrigin(on)?.rule.classes).toEqual(['critical']);
    const inBlock = stateWith(DOC, ext, { cursor: DOC.indexOf('use comments') + 2 });
    expect(caretOrigin(inBlock)).toBeNull();
    const plain = stateWith(DOC, ext, { cursor: DOC.indexOf('Plain') + 2 });
    expect(caretOrigin(plain)).toBeNull();
    const selecting = on.update({ selection: EditorSelection.range(DOC.indexOf('deploy'), DOC.indexOf('deploy') + 6) }).state;
    expect(caretOrigin(selecting)).toBeNull();
    // After an edit the spans are stale until the next result.
    const typed = on.update({ changes: { from: DOC.indexOf('deploy'), insert: 'x' } }).state;
    expect(caretOrigin(typed)).toBeNull();
  });

  it('keeps long patterns short', () => {
    expect(shortPattern('// ! _')).toBe('// ! _');
    expect(shortPattern('a'.repeat(40), 10)).toBe(`${'a'.repeat(9)}…`);
  });
});
