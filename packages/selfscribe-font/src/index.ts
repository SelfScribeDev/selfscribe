// `selfscribe-font`: a document's own rules, compiled into a font. Install the font, or name it
// in a stylesheet, and any program that shapes text colours the document by its own rules, with
// no plugin and no script. Runs anywhere JavaScript does: arrays in, a .ttf out.

import { buildFont, readBase } from './font.js';
import { Looks, type Styles } from './looks.js';
import { buildMachine, type FontRule, type Marks } from './machine.js';

export type { FontRule, Marks } from './machine.js';
export type { PatElem } from './patterns.js';
export type { Styles } from './looks.js';

export interface FontOptions extends Styles {
  /** The rules in force, highest priority first (`compileRules` of `selfscribe-cm6/pattern`). */
  rules: readonly FontRule[];
  /** The outlines to build on: the bytes of `assets/mono.bin` or `assets/serif.bin`. */
  base: Uint8Array;
  /** What the font is called in a font menu. */
  family: string;
  /** The document: letters it uses that are not Western European are coloured everywhere too. */
  sample?: string;
  /** Marks as typed, quiet (a tick box drawn as one), or hidden. */
  marks?: Marks;
  /** The page the colours are for where a program cannot choose (default light). */
  page?: 'light' | 'dark';
  /** Who drew the letters; the two bases here are under the SIL Open Font License. */
  copyright?: string;
}

export interface FontResult {
  /** A TrueType font (.ttf). */
  bytes: Uint8Array;
  /** Rules the font follows, by id. */
  kept: number[];
  /** Rules it cannot follow, with a reason to show. */
  left: { id: number; why: string }[];
  glyphs: number;
  colours: number;
}

/** Notices for the outlines in `assets/`, to carry in the font and beside it. */
export const COPYRIGHT = {
  mono: 'Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font.git)',
  serif: 'Copyright 2017 The Literata Project Authors (https://github.com/googlefonts/literata)',
} as const;

/** Compiles rules into a font. Throws only when `base` is not one of the outline files. */
export function compileFont(options: FontOptions): FontResult {
  const base = readBase(options.base);
  const looks = new Looks(options);
  const glyphOf = new Map(base.chars.map((c, i) => [c, i + 1]));
  // Marks inside marks are made for the letters of Western Europe and the document's own.
  const own = new Set([...(options.sample ?? '')].map((c) => c.codePointAt(0) as number));
  const core = new Set(base.chars.flatMap((c, i) => (c < 0x7f || (c >= 0xc0 && c <= 0xff) || (c >= 0x2010 && c <= 0x2026) || own.has(c) ? [i + 1] : [])));
  // A document with very many looks gets fewer of them, not an error.
  for (let maxGlyphs = 34000; ; maxGlyphs = Math.floor(maxGlyphs * 0.6)) {
    const machine = buildMachine(options.rules, looks, glyphOf, base.chars.length + 1, { marks: options.marks ?? 'quiet', depth: 3, maxGlyphs, core });
    try {
      const made = buildFont(base, machine, { family: options.family.trim().slice(0, 31) || 'Selfscribe', copyright: options.copyright ?? COPYRIGHT[base.mono ? 'mono' : 'serif'], version: '1.000' }, options.page ?? 'light', options.marks ?? 'quiet');
      return { ...made, kept: machine.kept, left: machine.left };
    } catch (err) {
      if (maxGlyphs < 5000) throw err;
    }
  }
}

/** The CSS that uses a font from this package on a web page. */
export function fontCss(family: string, url: string): string {
  const name = JSON.stringify(family);
  return `@font-face { font-family: ${name}; src: url(${JSON.stringify(url)}) format("truetype"); }
.coloured { font-family: ${name}, monospace; font-kerning: none; }
@media (prefers-color-scheme: dark) { .coloured { font-palette: dark; } }
`;
}
