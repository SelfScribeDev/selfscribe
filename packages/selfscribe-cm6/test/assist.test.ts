import { beforeAll, describe, expect, it } from 'vitest';
import { Text } from '@codemirror/state';
import { colourTokens, completionsFor, isFullFormLine, rulesContext, styleSpans, wordAt } from '../src/assist.js';
import { activeBlock } from '../src/focus.js';
import { findRulesBlock } from '../src/rulesblock.js';
import { stateWith, ready } from './helpers.js';
import { coreField, resultField } from '../src/state.js';
import { rulesBlockField } from '../src/rulesblock.js';

beforeAll(async () => {
  await ready;
});

const ctx = (line: string, full = false) => rulesContext(line, line.length, full);
const labels = (line: string, full = false) => completionsFor(ctx(line, full)!, null).map((c) => c.label);

describe('rules-block contexts', () => {
  it('knows what each position of a short-form line is', () => {
    expect(ctx('li')).toEqual({ kind: 'directive', from: 0 });
    expect(ctx('set ')).toEqual({ kind: 'setting', from: 4 });
    expect(ctx('set rules h')).toEqual({ kind: 'setting-value', setting: 'rules', from: 10 });
    expect(ctx('use mar')).toEqual({ kind: 'use', from: 4 });
    expect(ctx('line  # _')?.kind).toBe('pattern');
    expect(ctx('line  # _  -> h')).toEqual({ kind: 'target', from: 14 });
    expect(ctx('line  - _  -> li  gr')?.kind).toBe('after-target');
    expect(ctx('line  - _  -> li  group ')?.kind).toBe('group-target');
    expect(ctx('line | _ | -> tr split "|" ')?.kind).toBe('split-target');
    expect(ctx('line x _ -> p { col')).toEqual({ kind: 'css-prop', from: 16 });
    expect(ctx('line x _ -> p { color: cri')).toEqual({ kind: 'css-value', prop: 'color', from: 23 });
    expect(ctx('line x _ -> p { color: red; font-w')?.kind).toBe('css-prop');
    expect(ctx('line x _ -> p input=che')).toEqual({ kind: 'input-kind', from: 20 });
    expect(ctx('# a comment')).toBeNull();
  });

  it('knows full-form key lines', () => {
    expect(ctx('  wh', true)).toEqual({ kind: 'key', from: 2 });
    expect(ctx('  where li', true)?.kind).toBe('where');
    expect(ctx('  out sp', true)?.kind).toBe('target');
    expect(ctx('  style color: ', true)?.kind).toBe('css-value');
    expect(ctx('  editor colour red, bo', true)?.kind).toBe('hint');
    const doc = Text.of(['rule x', '  where line', '  ', 'line a -> p']);
    expect(isFullFormLine(doc, 2)).toBe(true);
    expect(isFullFormLine(doc, 3)).toBe(true);
    expect(isFullFormLine(doc, 4)).toBe(false);
  });

  it('offers the right words', () => {
    expect(labels('')).toEqual(expect.arrayContaining(['inline', 'line', 'block', 'word', 'use', 'set', 'off', 'scope', 'rule']));
    expect(labels('set ')).toEqual(['title', 'style', 'font', 'page', 'width', 'source-width', 'line-numbers', 'lang', 'layout', 'theme', 'author', 'description', 'cover', 'date', 'header', 'footer', 'slot', 'indent', 'rules', 'blanklines', 'linebreaks', 'project', 'heading-font', 'code-font']);
    // Document styles (D79): several words after `set style`.
    expect(labels('set style ')).toEqual(expect.arrayContaining(['dark', 'wide', 'paper', 'newspaper', 'none']));
    expect(labels('set style dark ')).toEqual(expect.arrayContaining(['wide', 'numbered']));
    expect(labels('set rules ')).toEqual(['show', 'hide']);
    expect(labels('use ')).toEqual(['markdown', 'data', 'bbcode', 'comments', 'form', 'plain', 'workbook', 'drawings', 'wording']);
    const targets = labels('line x _ -> ');
    expect(targets).toEqual(expect.arrayContaining(['p', 'h1', 'span', 'hidden', 'text', 'emoji', 'mermaid', 'math', 'csv', 'var', 'include']));
    expect(targets).not.toContain('script');
    expect(labels('line x _ -> p ')).toEqual(expect.arrayContaining(['verbatim', 'group', 'nest', 'split', 'fold', 'keep', 'bound', 'input', 'as', 'href', 'class', '{ … }']));
    expect(labels('line x _ -> p { ')).toEqual(expect.arrayContaining(['color', 'background', 'font-weight', 'border-left']));
    expect(labels('line x _ -> p { color: ')).toEqual(expect.arrayContaining(['crimson', 'steelblue', 'rebeccapurple']));
    expect(labels('line x _ -> p { font-weight: ')).toEqual(['300', '500', '600', '700', '900', '400', 'bold', 'normal']);
    expect(labels('  editor ', true)).toEqual(['colour', 'icon', 'bold', 'italic', 'hide']);
  });

  it('offers style words in braces, and what the word before takes (D275)', () => {
    expect(labels('line x _ -> p { ')).toEqual(expect.arrayContaining(['bold', 'italic', 'pill', 'card', 'chip', 'on', 'line below'.split(' ')[0]!]));
    expect(ctx('line x _ -> p { bold line ')).toEqual({ kind: 'css-prop', from: 26, prev: 'line' });
    // The sides come first after `line`, the faces after `font`.
    expect(labels('line x _ -> p { bold line ').slice(0, 5)).toEqual(['above', 'below', 'left', 'right', 'around']);
    expect(labels('class c { font ').slice(0, 3)).toEqual(['ui', 'heading', 'body']);
    // After `on`, colours.
    expect(labels('line x _ -> p { on ')).toEqual(expect.arrayContaining(['crimson', 'steelblue']));
    // A style word's card says what it gives.
    const w = wordAt('line x _ -> p { chip accent }', 17, false)?.word;
    expect(w).toMatchObject({ word: 'chip', kind: 'style' });
    expect(w?.example).toContain('border-radius: 999px');
    // CSS still has its own card.
    expect(wordAt('line x _ -> p { font-weight: 600 }', 17, false)?.word.kind).toBe('css');
  });
});

describe('hover words', () => {
  it('explains directives, targets, modifiers and symbols with a spec clause', () => {
    const line = 'line  - _  -> li  group ul  nest';
    expect(wordAt(line, 1, false)?.word).toMatchObject({ word: 'line', kind: 'where', spec: expect.stringMatching(/^02 §2/) });
    expect(wordAt(line, line.indexOf('li '), false)?.word).toMatchObject({ word: 'li', kind: 'target', spec: '02 §4, D43' });
    expect(wordAt(line, line.indexOf('nest') + 1, false)?.word).toMatchObject({ word: 'nest', kind: 'modifier' });
    expect(wordAt(line, line.indexOf('->') + 1, false)?.word.kind).toBe('symbol');
    expect(wordAt('inline :_: -> emoji', 16, false)?.word).toMatchObject({ kind: 'plugin', spec: '04 §3, D49, D92' });
    expect(wordAt('line x _ -> blink', 14, false)?.word.doc).toContain('self-unknown');
    expect(wordAt('set indent 4', 5, false)?.word).toMatchObject({ word: 'indent', kind: 'setting' });
    expect(wordAt('inline [_](_) -> a href=_2', 24, false)?.word).toMatchObject({ word: 'href', kind: 'attribute' });
  });
});

describe('colour swatches', () => {
  it('finds colours inside style blocks and hints only', () => {
    const line = 'line // ! _ -> p.critical { color: crimson; border-left: 3px solid #d4a017; background: rgb(1, 2, 3) } as red';
    const spans = styleSpans(line, false);
    expect(spans).toHaveLength(1);
    const [a, b] = spans[0]!;
    expect(colourTokens(line.slice(a, b)).map((t) => t.colour)).toEqual(['crimson', '#d4a017', 'rgb(1, 2, 3)']);
    // `red` after `as` is a name, not a colour.
    expect(styleSpans('line red _ -> p as red', false)).toEqual([]);
    expect(colourTokens('color: #12 #1234567')).toEqual([]);
    const hint = '  editor colour steelblue, bold';
    const [ha, hb] = styleSpans(hint, true)[0]!;
    expect(colourTokens(hint.slice(ha, hb)).map((t) => t.colour)).toEqual(['steelblue']);
  });
});

describe('rules block and focus block', () => {
  it('finds the rules block (D2, D3)', () => {
    expect(findRulesBlock(Text.of(['', '~~~ selfscribe', 'use x', '~~~', 'body']))).toEqual({ from: 1, to: 25, bodyFrom: 16, bodyTo: 22 });
    expect(findRulesBlock(Text.of(['~~~ selfscribe', 'unclosed']))).toBeNull();
    expect(findRulesBlock(Text.of(['text', '~~~ selfscribe', '~~~']))).toBeNull();
  });

  it('the active block is the engine block under the caret', () => {
    const doc = '# Title\n\npara one\npara two\n\n- a\n- b\n';
    const s = stateWith(doc, [resultField, coreField, rulesBlockField], { cursor: doc.indexOf('two') });
    const b = activeBlock(s, doc.indexOf('two'));
    expect(doc.slice(b.from, b.to)).toBe('para one\npara two');
    const list = activeBlock(s, doc.indexOf('- b'));
    expect(doc.slice(list.from, list.to)).toBe('- a\n- b');
  });
});

describe('long rule lines', () => {
  it('are cut after a word near the start and before one near the end', async () => {
    const { cutOf } = await import('../src/longrules.js');
    const line = 'line   kicker _   -> div.kicker { font: 700 0.72em/1 var(--font-ui, system-ui, sans-serif); letter-spacing: 0.16em; text-transform: uppercase }  as hb-kicker';
    const cut = cutOf(line)!;
    expect(cut).not.toBeNull();
    expect(line.slice(0, cut[0])).toMatch(/^line {3}kicker _ {3}-> div\.kicker \{ font:/);
    expect(line.slice(cut[1])).toContain('as hb-kicker');
    expect(cutOf('line x _ -> p')).toBeNull();
    expect(cutOf(`# ${'a very long comment '.repeat(10)}`)).toBeNull();
  });
});
