// Quick fixes for mistyped rule words (M7).
import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { distance, nearest, ruleSpellingFixes, wordAt } from '../src/rulefix.js';

const diag = (message: string) => ({ message, severity: 'warning', from: 0, to: 0, file: null, line: 1, col: 1 }) as never;

describe('rule spelling fixes', () => {
  it('measures slips, a swap included', () => {
    expect(distance('nest', 'nets')).toBe(1);
    expect(distance('h2', 'hr2')).toBe(1);
    expect(distance('strong', 'strnog')).toBe(1);
  });

  it('suggests the nearest words, only close ones', () => {
    expect(nearest('stong', ['strong', 'string', 'span'])).toEqual(['strong']);
    expect(nearest('hr2', ['h2', 'hr', 'h3'])).toEqual(['h2', 'hr']);
    expect(nearest('blockqoute', ['blockquote', 'block'])).toEqual(['blockquote']);
    expect(nearest('zzz', ['a', 'b'])).toEqual([]);
  });

  it('finds the word in its rule line', () => {
    expect(wordAt('line  ## _  -> hr2.title  fold', 'hr2')).toBe(15);
    expect(wordAt('line  -> h2  nets', 'nets')).toBe(13);
    expect(wordAt('line  input=chekbox', 'chekbox')).toBe(12);
  });

  it('offers fixes for unknown targets, modifiers and input kinds, and replaces the word', () => {
    const fixes = ruleSpellingFixes(diag("unknown target 'stong'"));
    expect(fixes.map((f) => f.name)).toEqual(['Use strong']);
    expect(ruleSpellingFixes(diag("unknown modifier 'nets'")).map((f) => f.name)).toContain('Use nest');
    expect(ruleSpellingFixes(diag("invalid value for 'input': 'chekbox'")).map((f) => f.name)).toEqual(['Use checkbox']);
    expect(ruleSpellingFixes(diag('something else'))).toEqual([]);
    // Applying one replaces the word in the line.
    let state = EditorState.create({ doc: 'inline  **_**  -> stong' });
    const view = { state, dispatch: (spec: never) => (state = state.update(spec).state) };
    (fixes[0]?.apply as (v: unknown, f: number, t: number) => void)(view, 0, 0);
    expect(state.doc.toString()).toBe('inline  **_**  -> strong');
  });
});
