// `selfscribe-font`: a document's own rules, compiled into a font. Install the font, or name it
// in a stylesheet, and any program that shapes text colours the document by its own rules, with
// no plugin and no script. Runs anywhere JavaScript does: arrays in, a .ttf out.

import { buildFont, readBase, type Base } from './font.js';
import type { LengthWords } from './length.js';
import { Looks, type Styles } from './looks.js';
import { buildMachine, type FontRule, type Marks } from './machine.js';

export { DRAWINGS, SERIF_DRAWINGS, isDrawing, type Drawing } from './draw.js';
export { holds, onDrawing, play, playOf, type Play, type Touch } from './play.js';
export { readBase, type Base } from './font.js';
export { fontBase, FontProblem, openFont, readFacts, type FontFacts, type FontFiles } from './anyfont.js';
export { makeWith, readFamily, type Letters } from './letters.js';
export { LENGTH_AXIS, type LengthWords } from './length.js';
export { fontCss, toWoff } from './web.js';
export type { FontRule, Marks } from './machine.js';
export type { PatElem } from './patterns.js';
export type { Styles } from './looks.js';

export interface FontOptions extends Styles {
  /** The rules in force, highest priority first (`compileRules` of `selfscribe-cm6/pattern`). */
  rules: readonly FontRule[];
  /** The outlines to build on: the bytes of an `assets/*.bin`, or any font read by `fontBase`. */
  base: Uint8Array | Base;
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
  /** The licence of letters that are not from here: its text and its address (`readFacts`). */
  licence?: { text: string; url: string } | undefined;
  /**
   * A slider in the font (0 to 100, `SHRT`) that makes text shorter: what the document's rules
   * `drop` goes at their step, and with the words of `selfscribe/length` (`LENGTH_WORDS`) so do
   * the words an English text can do without. `'rules'` is the document's rules alone.
   */
  length?: LengthWords | 'rules' | undefined;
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
  /** Whether the font has the slider: with nothing to drop there is none. */
  slider: boolean;
}

/** Notices for the outlines in `assets/`, to carry in the font and beside it. */
export const COPYRIGHT = {
  mono: 'Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font.git)',
  sans: 'Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)',
  serif: 'Copyright 2017 The Literata Project Authors (https://github.com/googlefonts/literata)',
} as const;

/** Whether a rule's fixed text is all in `sample`: a rule whose marks the document has none of can wait. */
function used({ pattern }: FontRule, sample: string): boolean {
  const lits = [...pattern.open, ...(pattern.close ?? [])].flatMap((e) => (e.kind === 'lit' ? [e.text.trim()] : []));
  return lits.every((l) => sample.includes(l));
}

const draws = ({ rule }: FontRule): boolean => rule.style?.decls.some((d) => /^\s*--(draw|show)\s*:/.test(d)) ?? false;

const FULL = 'the font is full';
/** Drawings are the heavy part of a font: with more than this many, the ones not used wait. */
const MANY = 6;

/**
 * Compiles rules into a font. Throws only when `base` is not one of the outline files. When a
 * font cannot hold every rule, what the document does not use waits: first the drawings, then
 * the words, then the rest.
 */
export function compileFont(options: FontOptions): FontResult {
  const { rules, sample = '' } = options;
  const live = new Set(sample ? rules.filter((r) => used(r, sample)) : rules);
  const many = rules.filter(draws).length > MANY;
  const steps = [
    ...(many ? [] : [rules]),
    rules.filter((r) => live.has(r) || !draws(r)),
    rules.filter((r) => live.has(r) || (!draws(r) && r.rule.where !== 'word')),
    rules.filter((r) => live.has(r)),
  ].filter((s, n, all) => s.length > 0 && s.length !== all[n - 1]?.length);
  for (const [n, some] of steps.entries()) {
    const final = n === steps.length - 1;
    try {
      const made = compileSome(options, some, final ? 5000 : 20000);
      if (!final && made.left.some((l) => l.why === FULL)) continue;
      const has = new Set(some);
      const waiting = rules.filter((r) => !has.has(r) && r.rule.id > 0);
      return { ...made, left: [...made.left, ...waiting.map((r) => ({ id: r.rule.id, why: 'not used in this document, and the font is full' }))] };
    } catch (err) {
      if (final) throw err;
    }
  }
  return compileSome(options, rules, 5000);
}

/** One try with these rules. When they do not fit, again with fewer looks for marks inside marks, down to `least` glyphs. */
function compileSome(options: FontOptions, rules: readonly FontRule[], least: number): FontResult {
  const base = options.base instanceof Uint8Array ? readBase(options.base) : options.base;
  const looks = new Looks(options);
  const glyphOf = new Map(base.chars.map((c, i) => [c, i + 1]));
  // Marks inside marks are made for the letters of Western Europe and the document's own.
  const own = new Set([...(options.sample ?? '')].map((c) => c.codePointAt(0) as number));
  const core = new Set(base.chars.flatMap((c, i) => (c < 0x7f || (c >= 0xc0 && c <= 0xff) || (c >= 0x2010 && c <= 0x2026) || own.has(c) ? [i + 1] : [])));
  // A document with very many looks gets fewer of them, not an error.
  for (let maxGlyphs = 34000; ; maxGlyphs = Math.floor(maxGlyphs * 0.6)) {
    const machine = buildMachine(rules, looks, glyphOf, base.chars.length + 1, { marks: options.marks ?? 'quiet', depth: 3, maxGlyphs, core });
    try {
      const made = buildFont(base, machine, { family: options.family.trim().slice(0, 31) || 'Selfscribe', copyright: options.copyright ?? COPYRIGHT[base.mono ? 'mono' : 'serif'], licence: options.licence, version: '1.000' }, options.page ?? 'light', options.marks ?? 'quiet', options.length ? { length: options.length } : {});
      const lost = new Set(machine.left.map((l) => l.id));
      return { ...made, kept: machine.kept.filter((id) => !lost.has(id)), left: machine.left };
    } catch (err) {
      if (maxGlyphs * 0.6 < least) throw err;
    }
  }
}

/**
 * A font in which all text is one drawing: what a page uses for `draw bar`, where the element
 * already says which text it is.
 */
export function drawFont(options: { base: Uint8Array | Base; drawing: string; family: string; copyright: string }): { bytes: Uint8Array; glyphs: number } {
  const base = options.base instanceof Uint8Array ? readBase(options.base) : options.base;
  const none = { lookups: [], order: [], contexts: new Map(), needed: new Map(), twins: new Map(), escape: null, next: base.chars.length + 1, left: [], kept: [], notes: [], end: 0 };
  return buildFont(base, none, { family: options.family, copyright: options.copyright, version: '1.000' }, 'light', 'quiet', {
    drawing: options.drawing,
    about: 'Draws a picture from plain text. Part of Selfscribe, https://selfscribe.dev',
  });
}
