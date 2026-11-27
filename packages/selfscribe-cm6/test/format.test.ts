import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { buildWrap, formatForTyped, formatTransaction, formatsOf, inlineFormats } from '../src/format.js';
import { getResult, selfscribe, selfscribeEditing } from '../src/index.js';
import { rulesBlockField } from '../src/rulesblock.js';
import { coreField, resultField, setResultEffect } from '../src/state.js';
import { engineResult, mount, ready, until } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const rules = (source: string) => engineResult(source).rules;

describe('inline formats from the rule table', () => {
  it('Markdown: one button per element, delimiters from the patterns', () => {
    const fs = inlineFormats(rules('~~~ selfscribe\nuse markdown\ninline ==_== -> mark\n~~~\n'));
    expect(fs.map((f) => [f.label, f.open, f.close, f.key])).toEqual([
      ['Bold', '**', '**', 'Mod-b'],
      ['Italic', '*', '*', 'Mod-i'],
      ['Strikethrough', '~~', '~~', null],
      ['Code', '`', '`', 'Mod-e'],
      ['Highlight', '==', '==', null],
      ['Link', '[', '', null],
    ]);
    const link = fs.find((f) => f.label === 'Link')!;
    expect(link.params).toEqual([{ slot: 2, label: 'URL', attr: 'href', placeholder: 'https://' }]);
    // `img` has no content slot (alt and src are attributes): no button.
    expect(fs.some((f) => f.rule.target === 'img')).toBe(false);
  });

  it('BBCode: tags, colour parameters and custom names', () => {
    const fs = inlineFormats(rules('~~~ selfscribe\nuse bbcode\n~~~\n'));
    const labels = fs.map((f) => f.label);
    expect(labels.slice(0, 4)).toEqual(['Bold', 'Italic', 'Underline', 'Strikethrough']);
    expect(labels).toContain('Link');
    expect(labels).toContain('Colour');
    const colour = fs.find((f) => f.label === 'Colour')!;
    expect(colour.params).toEqual([{ slot: 1, label: 'color', attr: 'style', placeholder: 'crimson' }]);
    expect(buildWrap(colour, 'hi', { 1: 'red' }).text).toBe('[color=red]hi[/color]');
    const bold = fs.find((f) => f.label === 'Bold')!;
    expect([bold.open, bold.close, bold.key]).toEqual(['[b]', '[/b]', 'Mod-b']);
    // Of `[url=_]_[/url]` and `[url]_[/url]` (both `a`) the first is the Link button, asking for the URL.
    const urls = fs.filter((f) => f.rule.target === 'a');
    expect(urls.map((f) => [f.pattern, f.params.map((p) => p.label)])).toEqual([['[url=_]_[/url]', ['URL']]]);
  });

  it('custom classes carry their style colour', () => {
    const fs = inlineFormats(rules('~~~ selfscribe\ninline !!_!! -> span.warn { color: crimson }\ninline ++_++ -> kbd\n~~~\n'));
    expect(fs.map((f) => [f.label, f.colour, f.icon])).toEqual([
      ['Keyboard', null, 'keyboard'],
      ['Warn', 'crimson', null],
    ]);
  });

  it('typing a delimiter picks an unambiguous format', () => {
    const md = inlineFormats(rules('~~~ selfscribe\nuse markdown\ninline ==_== -> mark\n~~~\n'));
    expect(formatForTyped(md, '*')?.label).toBe('Italic');
    expect(formatForTyped(md, '=')?.label).toBe('Highlight');
    expect(formatForTyped(md, '~')?.label).toBe('Strikethrough');
    expect(formatForTyped(md, '[')?.label).toBe('Link');
    expect(formatForTyped(md, 'x')).toBeNull();
    const bb = inlineFormats(rules('~~~ selfscribe\nuse bbcode\n~~~\n'));
    expect(formatForTyped(bb, '[')).toBeNull();
  });
});

function state(doc: string, from: number, to = from): EditorState {
  let s = EditorState.create({ doc, extensions: [resultField, coreField, rulesBlockField], selection: EditorSelection.range(from, to) });
  s = s.update({ effects: setResultEffect.of(engineResult(doc)) }).state;
  return s;
}

function apply(s: EditorState, label: string, params: Record<number, string> = {}): { text: string; sel: string } {
  const f = formatsOf(s).find((x) => x.label === label)!;
  const next = s.update(formatTransaction(s, f, params)).state;
  const r = next.selection.main;
  return { text: next.doc.toString(), sel: next.sliceDoc(r.from, r.to) };
}

describe('applying formats', () => {
  it('wraps the selection and keeps it selected', () => {
    const doc = 'say hello world\n';
    expect(apply(state(doc, 4, 9), 'Bold')).toEqual({ text: 'say **hello** world\n', sel: 'hello' });
    expect(apply(state(doc, 4, 9), 'Code')).toEqual({ text: 'say `hello` world\n', sel: 'hello' });
  });

  it('unwraps using the engine’s nodes (caret anywhere inside)', () => {
    const doc = 'say **hello** world\n';
    expect(apply(state(doc, 8), 'Bold').text).toBe('say hello world\n');
    // Italic inside bold is not "already italic": it nests.
    expect(apply(state(doc, 6, 11), 'Italic').text).toBe('say ***hello*** world\n');
  });

  it('wraps the word at an empty caret, and a link puts the caret in its URL', () => {
    expect(apply(state('say hello\n', 6), 'Italic')).toEqual({ text: 'say *hello*\n', sel: 'hello' });
    const link = state('see docs here\n', 4, 8);
    const f = formatsOf(link).find((x) => x.label === 'Link')!;
    const next = link.update(formatTransaction(link, f)).state;
    expect(next.doc.toString()).toBe('see [docs]() here\n');
    expect(next.selection.main.head).toBe('see [docs]('.length);
    expect(apply(link, 'Link', { 2: 'https://x.org' }).text).toBe('see [docs](https://x.org) here\n');
  });

  it('wraps each line of a multi-line selection', () => {
    expect(apply(state('one\ntwo\n', 0, 7), 'Bold').text).toBe('**one**\n**two**\n');
  });

  it('BBCode document gets BBCode delimiters', () => {
    const doc = '~~~ selfscribe\nuse bbcode\n~~~\nsay hello\n';
    const at = doc.indexOf('hello');
    expect(apply(state(doc, at, at + 5), 'Bold').text).toBe('~~~ selfscribe\nuse bbcode\n~~~\nsay [b]hello[/b]\n');
  });
});

describe('in a view', () => {
  let view: EditorView | undefined;
  afterEach(() => {
    view?.destroy();
    view = undefined;
  });

  it('Mod-b style commands and typed delimiters edit the text', async () => {
    view = mount('say hello world\n', [selfscribe({ parse: async (s) => engineResult(s) }), selfscribeEditing()]);
    await until(() => getResult(view!.state) !== null);
    view.dispatch({ selection: { anchor: 4, head: 9 } });
    // Typing `*` over the selection wraps it.
    const handled = view.state.facet(EditorView.inputHandler).some((h) => h(view!, 4, 9, '*', () => view!.state.update({})));
    expect(handled).toBe(true);
    expect(view.state.doc.toString()).toBe('say *hello* world\n');
    expect(view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)).toBe('hello');
  });
});
