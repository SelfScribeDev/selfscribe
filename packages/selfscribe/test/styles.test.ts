// Document styles (D79): the word logic hosts share, and the stylesheet the package ships.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EXCLUSIVE_STYLES,
  headingNumbers,
  leadParagraph,
  STYLES,
  STYLES_CSS,
  styleClasses,
  styleHas,
  stylePage,
  styleValue,
  styleWords,
  toggleStyle,
  unknownStyleWords,
} from '../src/styles.js';

const cssFile = readFileSync(new URL('../../../templates/styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('the stylesheet', () => {
  it('is templates/styles.css, byte for byte (run `pnpm --filter selfscribe styles` after editing it)', () => {
    expect(STYLES_CSS).toBe(cssFile);
  });

  it('has a rule for every style word, and no class for a word the catalog lacks', () => {
    const classes = new Set([...cssFile.matchAll(/\.self-s-([a-z]+)/g)].map((m) => m[1]));
    expect([...classes].sort()).toEqual(STYLES.map((s) => s.word).sort());
  });

  it('never fetches: no url(), no @import', () => {
    expect(cssFile).not.toMatch(/url\(|@import/i);
  });
});

describe('style words', () => {
  it('keeps known words in written order, case-insensitive, spaces or commas', () => {
    expect(styleWords('Dark  wide,numbered')).toEqual(['dark', 'wide', 'numbered']);
    expect(styleWords('')).toEqual([]);
    expect(styleWords(null)).toEqual([]);
    expect(styleWords('wide sparkly wide')).toEqual(['wide']);
    expect(unknownStyleWords('wide sparkly none Serif')).toEqual(['sparkly']);
  });

  it('keeps the last word of an exclusive group', () => {
    expect(styleWords('dark wide light')).toEqual(['wide', 'light']);
    expect(styleWords('serif sans mono')).toEqual(['mono']);
    expect(styleWords('paper dark')).toEqual(['dark']);
    expect(EXCLUSIVE_STYLES.flat().every((w) => STYLES.some((s) => s.word === w))).toBe(true);
  });

  it('drops what comes before none', () => {
    expect(styleWords('dark wide none compact')).toEqual(['compact']);
    expect(styleWords('none')).toEqual([]);
  });

  it('reads the value from settings (the last set wins)', () => {
    expect(styleValue({ values: [['title', 'x'], ['style', 'dark']] })).toBe('dark');
    expect(styleValue({ values: [] })).toBeNull();
    expect(styleValue(null)).toBeNull();
  });

  it('makes page classes and answers what is in effect', () => {
    expect(styleClasses(['dark', 'wide'])).toBe('self-s-dark self-s-wide');
    expect(styleHas(['newspaper'], 'columns')).toBe(true);
    expect(styleHas(['newspaper'], 'serif')).toBe(true);
    expect(styleHas(['newspaper', 'sans'], 'serif')).toBe(false);
    expect(styleHas(['academic'], 'numbered')).toBe(true);
    expect(styleHas(['wide'], 'columns')).toBe(false);
    expect(stylePage(['wide', 'paper'])).toBe('paper');
    expect(stylePage(['newspaper'])).toBeNull();
  });

  it('toggles a word, replacing the rest of its group', () => {
    expect(toggleStyle(['dark', 'wide'], 'wide')).toEqual(['dark']);
    expect(toggleStyle(['dark', 'wide'], 'light')).toEqual(['wide', 'light']);
    expect(toggleStyle([], 'numbered')).toEqual(['numbered']);
  });
});

describe('numbers for virtualised hosts', () => {
  it('numbers h2 to h4 like the CSS counters, an h1 restarting', () => {
    const blocks = ['<h1>T</h1>', '<p>x</p>', '<h3>early</h3>', '<h2>A</h2>', '<h3>a</h3>', '<h4>i</h4>', '<h4 class="x">ii</h4>', '<h2>B</h2>', '<h4>deep</h4>', '<hr>', '<h1>Next</h1>', '<h2>C</h2>', '<h5>five</h5>'].map((html) => ({ html }));
    expect(headingNumbers(blocks)).toEqual([null, null, '0.1', '1', '1.1', '1.1.1', '1.1.2', '2', '2.0.1', null, null, '1', null]);
  });

  it('finds the first top-level paragraph', () => {
    expect(leadParagraph([{ html: '<h1>T</h1>' }, { html: '<pre><code>x</code></pre>' }, { html: '<p class="n">a</p>' }, { html: '<p>b</p>' }])).toBe(2);
    expect(leadParagraph([{ html: '<ul><li><p>x</p></li></ul>' }])).toBe(-1);
  });
});
