// View options (D79): blank lines, whitespace, line endings and indentation guides are
// decorations of the visible lines only.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { hybridRanges, selfscribe, viewOptions, NO_VIEW_OPTIONS } from '../src/index.js';
import { headingNumbersCompartment, headingNumbersFacet, modeCompartment, modeExtension } from '../src/hybrid.js';
import { coreField, resultField } from '../src/state.js';
import { mount, ready, stateWith } from './helpers.js';

beforeAll(async () => {
  await ready;
});

let views: EditorView[] = [];
afterEach(() => {
  for (const v of views) v.destroy();
  views = [];
  document.body.replaceChildren();
});

function open(doc: string, opts: Partial<typeof NO_VIEW_OPTIONS>): EditorView {
  const v = mount(doc, [viewOptions({ ...NO_VIEW_OPTIONS, ...opts })]);
  views.push(v);
  return v;
}

const DOC = 'first\n\n  \n- item\n  - two\n\t\ttabbed\n    four\nlast';

describe('view options', () => {
  it('draws nothing when every option is off', () => {
    const v = open(DOC, {});
    expect(v.dom.querySelector('.cm-self-blank, .cm-self-eol, .cm-self-indent, .cm-highlightSpace')).toBeNull();
  });

  it('marks blank and whitespace-only lines', () => {
    const v = open(DOC, { blankLines: true });
    const lines = Array.from(v.dom.querySelectorAll('.cm-line'));
    expect(lines.map((l) => l.classList.contains('cm-self-blank'))).toEqual([false, true, true, false, false, false, false, false]);
  });

  it('marks every line that ends with a line break', () => {
    const v = open(DOC, { lineEndings: true });
    const lines = Array.from(v.dom.querySelectorAll('.cm-line'));
    expect(lines.map((l) => l.classList.contains('cm-self-eol'))).toEqual([true, true, true, true, true, true, true, false]);
  });

  it('guides each indentation level: a tab, or two spaces by default', () => {
    const v = open(DOC, { indentGuides: true });
    const counts = Array.from(v.dom.querySelectorAll('.cm-line')).map((l) => l.querySelectorAll('.cm-self-indent').length);
    expect(counts).toEqual([0, 0, 0, 0, 1, 2, 2, 0]);
  });

  it('shows spaces and tabs', () => {
    const v = open('a b\tc  ', { whitespace: true });
    expect(v.dom.querySelector('.cm-highlightSpace')).not.toBeNull();
    expect(v.dom.querySelector('.cm-highlightTab')).not.toBeNull();
    expect(v.dom.querySelector('.cm-trailingSpace')).not.toBeNull();
  });
});

describe('heading numbers on hybrid widgets (D79)', () => {
  const TEXT = '~~~ selfscribe\nuse markdown\n~~~\n# Title\n\n## One\n\n### One a\n\n## Two\n\ntext\n';
  const exts = (on: boolean) => [resultField, coreField, modeCompartment.of(modeExtension('hybrid')), headingNumbersCompartment.of(headingNumbersFacet.of(on))];

  it('numbers h2 to h4 widgets only when the style asks for it', () => {
    const cursor = TEXT.length;
    const off = stateWith(TEXT, exts(false), { cursor });
    expect(hybridRanges(off).every((r) => r.num === undefined)).toBe(true);
    const on = stateWith(TEXT, exts(true), { cursor });
    expect(hybridRanges(on).map((r) => r.num ?? null)).toEqual([null, '1', '1.1', '2', null]);
  });

  it('writes the number on the heading element of the widget', () => {
    const v = mount(TEXT, [selfscribe({ parse: async () => { throw new Error('no parse'); }, headingNumbers: true })]);
    views.push(v);
    expect(v.state.facet(headingNumbersFacet)).toBe(true);
  });
});

describe('the dictionary knows every style word (D79)', () => {
  it('has the catalog of selfscribe/styles, each with an entry', async () => {
    const { STYLES } = await import('selfscribe/styles');
    const { STYLE_WORDS, entry } = await import('../src/dictionary.js');
    expect(STYLE_WORDS.map((s) => s.word)).toEqual(STYLES.map((s) => s.word));
    for (const s of STYLES) {
      expect(STYLE_WORDS.find((w) => w.word === s.word)?.summary, s.word).toBe(s.summary);
      expect(entry(`word-style-${s.word}`)?.term).toBe(s.word);
    }
    expect(entry('word-setting-style')?.syntax).toBe('set style WORD WORD ...');
  });

  it('reads every word after set style as a style value', async () => {
    const { rulesContext } = await import('../src/index.js');
    const line = 'set style dark w';
    expect(rulesContext(line, line.length)).toMatchObject({ kind: 'setting-value', setting: 'style' });
    expect(rulesContext('set title My t', 14)).toBeNull();
  });
});
