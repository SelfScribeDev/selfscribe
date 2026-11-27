// Palettes in the rules block (D129): swatches, contexts and completion, colour arithmetic.
import { beforeAll, describe, expect, it } from 'vitest';
import { Text } from '@codemirror/state';
import { colourTokens, completionsFor, isPaletteLine, rulesContext, styleSpans } from '../src/assist.js';
import { hueName, parseHex, suggestDark, toHexString, toOklch } from '../src/colour.js';
import { makePalette, paletteDeclarations } from '../src/palette.js';
import { coreField, resultField } from '../src/state.js';
import { ready, stateWith } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const DOC = [
  '~~~ selfscribe',
  'palette  accent  #7c5cff  dark #b197fc',
  'palette',
  '  soft  color-mix(in srgb, var(--accent) 12%, transparent)   # derived',
  'class pill  { background: var(--soft); color: #333 }',
  'line  ! _  -> p  { color: var(--accent) }',
  '~~~',
  '! hi',
].join('\n');

describe('palette lines', () => {
  it('knows the lines of a palette block', () => {
    const doc = Text.of(DOC.split('\n'));
    expect(isPaletteLine(doc, 4)).toBe(true);
    expect(isPaletteLine(doc, 2)).toBe(false);
    expect(isPaletteLine(doc, 5)).toBe(false);
  });

  it('finds the colour spans of palette and class lines', () => {
    const one = 'palette  accent  #7c5cff  dark #b197fc';
    expect(styleSpans(one, false).map(([a, b]) => one.slice(a, b))).toEqual(['#7c5cff  dark #b197fc']);
    const entry = '  soft  color-mix(in srgb, red 12%, transparent)   # derived';
    expect(styleSpans(entry, false, true).map(([a, b]) => entry.slice(a, b))).toEqual(['color-mix(in srgb, red 12%, transparent)']);
    const cls = 'class pill  { background: navy }';
    expect(styleSpans(cls, false).map(([a, b]) => cls.slice(a, b))).toEqual([' background: navy ']);
  });

  it('shows var(--name) of a palette colour as that colour', () => {
    const palette = new Map([['accent', '#7c5cff']]);
    expect(colourTokens('color: var(--accent); background: var(--unknown)', palette)).toEqual([{ from: 7, to: 20, colour: '#7c5cff', name: 'accent' }]);
    expect(colourTokens('color: var(--accent)')).toEqual([]);
  });

  it('completes palette names after var( and colours after an entry name', () => {
    const state = stateWith(DOC, [resultField, coreField]);
    expect(state.field(resultField)?.palette?.map((e) => e.name)).toEqual(['accent', 'soft']);
    const line = 'line  ! _  -> p  { color: var(--ac';
    const ctx = rulesContext(line, line.length);
    expect(ctx?.kind).toBe('palette-ref');
    expect(completionsFor(ctx!, state).map((o) => o.label)).toEqual(['--accent', '--on-accent', '--soft']);
    const value = rulesContext('palette  brand  ', 16);
    expect(value?.kind).toBe('palette-value');
    const labels = completionsFor(value!, state).map((o) => o.label);
    expect(labels.slice(0, 3)).toEqual(['dark', 'var(--accent)', 'var(--on-accent)']);
    // Inside a class's braces, CSS as in a rule.
    expect(rulesContext('class pill { col', 16)?.kind).toBe('css-prop');
  });

  it('writes the same custom properties as the engine', () => {
    expect(paletteDeclarations([{ name: 'a', value: '#111', dark: '#eee' }, { name: 'b', value: 'red', dark: null }])).toBe(
      '--a: #111; --a: light-dark(#111, #eee); --b: red; --on-a: light-dark(#ffffff, #16181d)',
    );
  });

  it('adds --on-NAME, readable text for each shade of a colour, unless the palette names one', () => {
    expect(paletteDeclarations([{ name: 'tag', value: '#ffe066', dark: null }])).toBe('--tag: #ffe066; --on-tag: #16181d');
    expect(paletteDeclarations([{ name: 'tag', value: '#1c64d8', dark: '#74a7ff' }])).toContain('--on-tag: light-dark(#ffffff, #16181d)');
    expect(paletteDeclarations([{ name: 'tag', value: '#1c64d8', dark: null }, { name: 'on-tag', value: 'gold', dark: null }])).not.toContain('--on-tag: #ffffff');
  });
});

describe('colour arithmetic', () => {
  it('reads and writes hex', () => {
    expect(parseHex('#abc')).toEqual({ r: 170, g: 187, b: 204, a: 1 });
    expect(toHexString({ r: 255, g: 0, b: 0, a: 0.5 })).toBe('#ff000080');
  });

  it('suggests a lighter shade of a dark ink for dark pages, and keeps its hue', () => {
    const ink = '#0b6e8a';
    const dark = suggestDark(ink) as string;
    const a = toOklch(parseHex(ink)!);
    const b = toOklch(parseHex(dark)!);
    expect(b.l).toBeGreaterThan(a.l + 0.2);
    expect(Math.abs(b.h - a.h)).toBeLessThan(8);
  });

  it('names hue families', () => {
    expect(hueName('#e03131')).toBe('red');
    expect(hueName('#2b8a3e')).toBe('green');
    expect(hueName('#1971c2')).toBe('blue');
    expect(hueName('#868e96')).toBe('grey');
  });
});

describe('make a palette from repeated colours', () => {
  it('names colours used twice, uses var() for them, and puts the palette after the use lines', () => {
    const text = [
      '~~~ selfscribe',
      'use markdown',
      'line  ! _  -> p  { color: #E03131; border-left: 3px solid #e03131 }',
      'line  ? _  -> p  { background: color-mix(in srgb, #3d8bfd 9%, transparent) }',
      'word  NB  -> b  { color: #3D8BFD }',
      'word  x  -> i  { color: #123456 }',
      '~~~',
      '! hi',
    ].join('\n');
    const edit = makePalette(Text.of(text.split('\n')));
    expect(edit?.names.map((n) => [n.name, n.colour, n.uses])).toEqual([
      ['red', '#e03131', 2],
      ['blue', '#3d8bfd', 2],
    ]);
    const out = text.slice(0, edit!.from) + edit!.insert + text.slice(edit!.to);
    expect(out).toContain('use markdown\n# ---- Colours');
    expect(out).toContain('palette\n  red   #e03131\n  blue  #3d8bfd\n');
    expect(out).toContain('{ color: var(--red); border-left: 3px solid var(--red) }');
    expect(out).toContain('color-mix(in srgb, var(--blue) 9%, transparent)');
    expect(out).toContain('{ color: #123456 }');
  });

  it('adds to an existing palette block, and does nothing when no colour repeats', () => {
    const text = ['~~~ selfscribe', 'palette', '  red  #ff0000', 'word  a  -> b  { color: #e03131 }', 'word  c  -> b  { color: #e03131 }', '~~~'].join('\n');
    const edit = makePalette(Text.of(text.split('\n')));
    const out = text.slice(0, edit!.from) + edit!.insert + text.slice(edit!.to);
    expect(out).toContain('palette\n  red  #ff0000\n  red-2  #e03131\n');
    expect(makePalette(Text.of(['~~~ selfscribe', 'word a -> b { color: red }', '~~~'])) ).toBeNull();
  });
});
