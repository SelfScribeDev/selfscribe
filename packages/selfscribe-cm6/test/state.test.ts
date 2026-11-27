import { beforeAll, describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import type { DecorationSet } from '@codemirror/view';
import { coreField, getCore, hintStyle, keepWidgets, resultField, setResultEffect } from '../src/state.js';
import { OVERRIDE, engineResult, ready } from './helpers.js';

beforeAll(async () => {
  await ready;
});

function marks(set: DecorationSet, doc: string) {
  const out: { text: string; cls: string; style?: string }[] = [];
  set.between(0, doc.length, (from, to, deco) => {
    const spec = deco.spec as { class?: string; attributes?: { style?: string } };
    const m: { text: string; cls: string; style?: string } = { text: doc.slice(from, to), cls: spec.class ?? '' };
    if (spec.attributes?.style) m.style = spec.attributes.style;
    out.push(m);
  });
  return out;
}

function applied(doc: string, files: Record<string, string> = {}) {
  const state = EditorState.create({ doc, extensions: [resultField, coreField] });
  return state.update({ effects: setResultEffect.of(engineResult(doc, files)) }).state;
}

describe('highlight from engine decorations', () => {
  it('maps every engine decoration to a mark with its class', () => {
    const doc = '# Title\n\nsome **bold** and `code`\n';
    const state = applied(doc);
    const got = marks(getCore(state).highlight, doc);
    expect(got).toContainEqual({ text: '# Title', cls: 'self-t-h1' });
    expect(got).toContainEqual({ text: '# ', cls: 'self-mark' });
    expect(got).toContainEqual({ text: '**bold**', cls: 'self-t-strong' });
    expect(got).toContainEqual({ text: '`code`', cls: 'self-t-code' });
    expect(got.filter((m) => m.cls === 'self-mark').map((m) => m.text)).toEqual(['# ', '**', '**', '`', '`']);
    expect(state.field(resultField)?.blocks.length).toBe(2);
  });

  it('highlights rules-block tokens', () => {
    const doc = '~~~ selfscribe\n# a comment\nline ! _ -> p.x fold 1\n~~~\n! hi\n';
    const got = marks(getCore(applied(doc)).highlight, doc);
    const classes = new Set(got.map((m) => m.cls));
    for (const c of ['self-rb-fence', 'self-rb-comment', 'self-rb-keyword', 'self-rb-pattern', 'self-rb-slot', 'self-rb-arrow', 'self-rb-target', 'self-rb-modifier']) {
      expect(classes.has(c), c).toBe(true);
    }
  });

  it('turns editor hints into inline styles on node marks only (D20)', () => {
    const doc = OVERRIDE.source;
    const got = marks(getCore(applied(doc, OVERRIDE.files)).highlight, doc);
    expect(got).toContainEqual({ text: '**world**', cls: 'self-t-b', style: 'color: red;font-weight: bold;' });
    // Delimiters of that rule stay plain marks.
    expect(got.filter((m) => m.text === '**').every((m) => m.cls === 'self-mark' && !m.style)).toBe(true);
  });

  it('collects `editor hide` delimiters separately', () => {
    const doc = OVERRIDE.source;
    const core = getCore(applied(doc, OVERRIDE.files));
    const hidden: string[] = [];
    core.hidden.between(0, doc.length, (f, t) => {
      hidden.push(`${f}:${doc.slice(f, t)}`);
    });
    const at = doc.indexOf('**world**');
    expect(hidden).toEqual([`${at}:**`, `${at + 7}:**`]);
  });

  it('rejects unsafe colour hints', () => {
    const rule = { editor: { colour: 'red; background: url(x)', icon: null, bold: false, italic: true, hide: false } };
    expect(hintStyle(rule as never)).toBe('font-style: italic;');
  });
});

describe('mapping between parses', () => {
  it('maps marks, blocks and folds through edits without a new result', () => {
    const doc = '# One\n\nsome **bold** text\n\n# Two\nbody\n';
    let state = applied(doc);
    const before = getCore(state);
    state = state.update({ changes: { from: 0, insert: 'XYZ\n' } }).state;
    const core = getCore(state);
    expect(core.generation).toBe(before.generation);
    expect(core.result).toBe(before.result);
    const text = state.doc.toString();
    const got = marks(core.highlight, text);
    expect(got).toContainEqual({ text: '**bold**', cls: 'self-t-strong' });
    expect(got).toContainEqual({ text: '# Two', cls: 'self-t-h1' });
    const blocks: string[] = [];
    core.blocks.between(0, text.length, (f, t) => {
      blocks.push(text.slice(f, t));
    });
    expect(blocks).toEqual(['# One', 'some **bold** text', '# Two', 'body']);
    const folds: [number, number][] = [];
    core.folds.between(0, text.length, (f, t) => {
      folds.push([f, t]);
    });
    expect(folds.map(([f]) => text.slice(0, f).split('\n').length)).toEqual([2, 6]);
    expect(core.dirty).toEqual([[0, 4]]);
  });

  it('records edited ranges as dirty until the next result', () => {
    const doc = 'aaa\n\nbbb\n\nccc\n';
    let state = applied(doc);
    state = state.update({ changes: { from: 5, insert: 'x' } }).state;
    state = state.update({ changes: { from: 12, insert: 'y' } }).state;
    expect(getCore(state).dirty).toEqual([
      [5, 6],
      [12, 13],
    ]);
    state = state.update({ effects: setResultEffect.of(engineResult(state.doc.toString())) }).state;
    expect(getCore(state).dirty).toEqual([]);
  });

  it('keeps widgets for changes made through a rendered block (D83)', () => {
    const doc = 'aaa\n\nbbb\n';
    let state = applied(doc);
    state = state.update({ changes: { from: 0, insert: 'x' } }).state;
    state = state.update({ changes: { from: 6, insert: 'y' }, annotations: keepWidgets.of(true) }).state;
    expect(getCore(state).dirty).toEqual([[0, 1]]);
  });

  it('drops out-of-range and misordered engine data instead of throwing', () => {
    const doc = 'hello **x**\n';
    const r = engineResult(doc);
    const bad = { ...r, decorations: [...r.decorations, { from: 5, to: 2, class: 'self-mark', rule: null, kind: 'mark' as const }], folds: [{ kind: 'section' as const, level: 1, from: 3, to: 999 }] };
    const state = EditorState.create({ doc, extensions: [resultField, coreField] }).update({ effects: setResultEffect.of(bad) }).state;
    expect(getCore(state).folds.size).toBe(1);
    expect(getCore(state).highlight.size).toBe(r.decorations.length);
  });
});
