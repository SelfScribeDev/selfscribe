import { beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { ownsSlash, sampleDocument, slashContext, slashItems } from '../src/slash.js';
import { rulesBlockField } from '../src/rulesblock.js';
import { coreField, resultField, setResultEffect } from '../src/state.js';
import { engineResult, ready } from './helpers.js';
import { paletteColour } from '../src/format.js';

beforeAll(async () => {
  await ready;
});

const items = (source: string) => slashItems(engineResult(source).rules, source);

describe('slash items from the rule table', () => {
  it('Markdown: headings, lists, quote, table, divider, code block', () => {
    const list = items('x\n');
    const labels = list.map((i) => i.label);
    expect(labels).toEqual(
      expect.arrayContaining(['Heading 1', 'Heading 6', 'Bulleted list', 'Numbered list', 'Task', 'Done task', 'Quote', 'Table row', 'Divider', 'Code block', 'Hidden comment']),
    );
    // One bulleted list although `- $`, `* $` and `+ $` all make one.
    expect(labels.filter((l) => l === 'Bulleted list')).toHaveLength(1);
    const h2 = list.find((i) => i.label === 'Heading 2')!;
    expect([h2.text, h2.caret, h2.glyph]).toEqual(['## ', 3, 'H2']);
    const ol = list.find((i) => i.label === 'Numbered list')!;
    expect([ol.text, ol.glyph]).toEqual(['1. ', '1.']);
    const row = list.find((i) => i.label === 'Table row')!;
    expect([row.text, row.caret, row.sample]).toEqual(['|  |', 2, '| A | B |']);
    const code = list.find((i) => i.label === 'Code block')!;
    expect([code.text, code.caret]).toEqual(['```\n\n```', 4]);
    expect(code.sample).toBe('``` js\nlet x = 1;\n```');
    const hr = list.find((i) => i.label === 'Divider')!;
    expect([hr.text, hr.caret]).toEqual(['---', 3]);
  });

  it('BBCode and colour comments get their own items', () => {
    const bb = items('~~~ selfscribe\nuse bbcode\n~~~\n').map((i) => [i.label, i.text.split('\n')[0]]);
    expect(bb).toEqual(expect.arrayContaining([['Quote block', '[quote]'], ['Preformatted', '[code]'], ['Details', '[spoiler]'], ['List item', '[*] ']]));
    const cc = items('~~~ selfscribe\nuse comments\n~~~\n');
    expect(cc.map((i) => [i.label, i.text, i.colour])).toEqual([
      ['Critical', '// ! ', 'var(--critical)'],
      ['Question', '// ? ', 'var(--question)'],
      ['Info', '// ~ ', 'var(--info)'],
      ['Highlight', '// * ', 'var(--highlight)'],
      ['Done', '// - ', 'var(--done)'],
      ['Comment', '// ', 'var(--comment)'],
    ]);
  });

  it('a palette colour is drawn with its own value in menus, outside the page', () => {
    const source = '~~~ selfscribe\nuse comments\n~~~\n';
    let state = EditorState.create({ doc: source, extensions: [resultField] });
    state = state.update({ effects: setResultEffect.of(engineResult(source)) }).state;
    expect(paletteColour('var(--critical)', state)).toBe('light-dark(#b42318, #ff8a80)');
    expect(paletteColour('var(--nowhere)', state)).toBe('var(--nowhere)');
    expect(paletteColour('#123456', state)).toBe('#123456');
  });

  it('one sample document renders every item between separators', () => {
    const list = items('x\n').slice(0, 3);
    const { source, ranges } = sampleDocument('', list);
    const result = engineResult(source);
    for (const item of list) {
      const [a, b] = ranges.get(item.id)!;
      expect(source.slice(a, b).trim()).toBe(item.sample);
      expect(result.blocks.some((blk) => blk.from >= a && blk.from < b)).toBe(true);
    }
  });
});

function st(doc: string, pos: number): EditorState {
  const s = EditorState.create({ doc, extensions: [resultField, coreField, rulesBlockField], selection: EditorSelection.cursor(pos) });
  return s.update({ effects: setResultEffect.of(engineResult(doc)) }).state;
}

describe('where the menu opens', () => {
  it('only at the start of an otherwise empty body line', () => {
    expect(slashContext(st('/', 1), 1)).toEqual({ slash: 0, query: '' });
    expect(slashContext(st('para\n  /hea', 11), 11)).toEqual({ slash: 7, query: 'hea' });
    expect(slashContext(st('a /', 3), 3)).toBeNull();
    // A document whose own rules start with a slash writes such lines: the menu stays shut.
    expect(ownsSlash([{ where: 'line', pattern: '# _' }, { where: 'line', pattern: '/_' }])).toBe(true);
    expect(ownsSlash([{ where: 'line', pattern: '  / _' }])).toBe(true);
    expect(ownsSlash([{ where: 'block', pattern: '/* ... */' }])).toBe(true);
    expect(ownsSlash([{ where: 'line', pattern: '# _' }, { where: 'inline', pattern: '/_/' }])).toBe(false);
    expect(ownsSlash([])).toBe(false);
    expect(slashContext(st('/x rest', 2), 2)).toBeNull();
  });

  it('never in the rules block or a verbatim block', () => {
    const rules = '~~~ selfscribe\n/\n~~~\n';
    expect(slashContext(st(rules, 8), 8)).toBeNull();
    const code = '```\n/\n```\n';
    expect(slashContext(st(code, 5), 5)).toBeNull();
  });
});
