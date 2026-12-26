// The drawings, read back through the test shaper: what a line became is compared with what the
// same line worked out in plain code should become.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DRAWINGS, drawFont } from '../src/index.js';
import { Shaper } from './shaper.js';

const base = new Uint8Array(readFileSync(new URL('../assets/mono.bin', import.meta.url)));
const fonts = new Map<string, Shaper>();
const font = (drawing: string): Shaper => {
  let s = fonts.get(drawing);
  if (!s) fonts.set(drawing, (s = new Shaper(drawFont({ base, drawing, family: 'T', copyright: 'T' }).bytes)));
  return s;
};

/** Every glyph with a width that a line became. */
const seen = (drawing: string, text: string): number[] => {
  const s = font(drawing);
  s.shape(text);
  return s.last.map((b) => b.g).filter((g) => s.advance(g) > 0);
};
/** What was added after the last letter typed. */
const added = (drawing: string, text: string): number[] => {
  const s = font(drawing);
  const typed = [...text].map((ch) => (s.shape(ch), (s.last[0] as { g: number }).g));
  return seen(drawing, text).slice(typed.length);
};

let state = 11;
const pick = (n: number): number => (state = (state * 1103515245 + 12345) & 0x7fffffff) % n;

describe('drawings', () => {
  it('every sample draws something', () => {
    for (const d of DRAWINGS) {
      const s = font(d.name);
      const plain = [...d.sample].map((ch) => font('beats').shape(ch).glyphs[0]);
      s.shape(d.sample);
      expect(s.last.map((b) => b.g), d.name).not.toEqual(plain);
    }
  });

  it('adds, takes away, multiplies and divides', () => {
    const digit = new Map<number, string>();
    for (let d = 0; d < 10; d++) digit.set(added('sum', `0+${d}=`).at(-1) as number, String(d));
    digit.set(added('sum', '0-1=')[1] as number, '-');
    const half = added('sum', '1/2=');
    digit.set(half.at(-2) as number, '.');
    const answer = (t: string): string => added('sum', t).map((g) => digit.get(g) ?? '').join('');
    const wrong: string[] = [];
    const check = (t: string, want: string): void => {
      const got = answer(t);
      if (got !== want) wrong.push(`${t} ${got} (${want})`);
    };
    for (let i = 0; i < 60; i++) {
      const [a, b, c, d] = [pick(1000), pick(1000), pick(1000), pick(100)] as [number, number, number, number];
      check(`${a} + ${b} =`, String(a + b));
      check(`${a} - ${b} =`, String(a - b));
      check(`${a}+${b}-${c}+${d}=`, String(a + b - c + d));
      check(`${d} × ${a % 100} =`, String(d * (a % 100)));
      check(`${a} * ${b % 10} =`, String(a * (b % 10)));
      check(`${a} / ${1 + (b % 10)} =`, (a / (1 + (b % 10))).toFixed(2).replace(/\.?0+$/, ''));
    }
    // Nothing is better than wrong.
    for (const t of ['1.5 + 2 =', '1,200 + 3 =', '1200 + 3 =', '3 + 4 x 2 =', '6 / 0 =', '347 + 589 = 936', '5 =', 'a = b']) check(t, '');
    expect(wrong).toEqual([]);
  });

  it('a fraction is drawn as its percentage', () => {
    const level = (t: string): number | undefined => added('bar', t).at(-1);
    const wrong: string[] = [];
    for (let i = 0; i < 150; i++) {
      const b = 1 + pick(100);
      const a = pick(b + 1);
      if (level(`${a}/${b}`) !== level(`${Math.round((a / b) * 100)}%`)) wrong.push(`${a}/${b}`);
    }
    // Hundreds and thousands are to two figures, so near is right.
    for (let i = 0; i < 80; i++) {
      const b = 101 + pick(9800);
      const a = pick(b + 1);
      const said = (n: number): string => (i % 2 && n > 999 ? n.toLocaleString('en-GB') : String(n));
      const want = Math.round((a / b) * 100);
      const near = Array.from({ length: 13 }, (_, k) => level(`${Math.max(0, Math.min(100, want + k - 6))}%`));
      if (!near.includes(level(`${said(a)}/${said(b)}`))) wrong.push(`${said(a)}/${said(b)} ${want}%`);
    }
    expect(level('7 of 10')).toBe(level('70%'));
    expect(wrong).toEqual([]);
    expect(level('12345/20000')).toBeUndefined();
  });

  it('bars keep the order of their numbers', () => {
    const height = seen('bars', '0 1 2 3 4 5 6 7 8 9 10 11 12');
    expect(new Set(height).size).toBe(13);
    // Beside a largest of 12, each number has the bar it had there.
    for (const list of [[3, 12, 0, 7], [12, 1, 1, 9, 5]]) expect(seen('bars', list.join(' '))).toEqual(list.map((n) => height[n]));
    expect(seen('bars', '3,12,0,7')).toEqual(seen('bars', '3 12 0 7'));
    expect(seen('bars', '1,200 300')).toEqual(seen('bars', '1200 300'));
    expect(seen('bars', '1200 300')).toEqual(seen('bars', '120 30'));
  });

  it('units are changed and rounded', () => {
    const text = (t: string): string => {
      const ids = new Map([...'0123456789.kmghlcC°/'].flatMap((ch) => seen('metric', ch).map((g): [number, string] => [g, ch])));
      // What is written is drawn anew, so its letters are told apart by the plain ones' widths and
      // order: compare through a second writing of the same text.
      return seen('metric', t).map((g) => ids.get(g) ?? '?').join('');
    };
    expect(seen('metric', '10 miles').length).toBe('16 km'.length);
    expect(seen('metric', '26.2 miles')).toEqual(seen('metric', '26.1 miles'));
    expect(seen('metric', '10 miles')).not.toEqual(seen('metric', '11 miles'));
    expect(text('5 minutes')).toMatch(/^5/);
    expect(seen('metric', '5 minutes').length).toBe('5 minutes'.length);
    expect(seen('metric', '12 mice').length).toBe('12 mice'.length);
  });

  it('sorts digits and spells Roman numerals', () => {
    for (let i = 0; i < 40; i++) {
      const n = String(pick(1000000000));
      expect(seen('sort', n)).toEqual(seen('sort', [...n].sort().join('')));
    }
    expect(seen('roman', '14').length).toBe(3);
    expect(seen('roman', '888').length).toBe('DCCCLXXXVIII'.length);
    expect(seen('roman', '1999').length).toBe(4);
  });

  it('a day bar starts and ends at its hours', () => {
    const s = font('hours');
    const parts = (t: string): number[] => added('hours', t).map((g) => s.advance(g));
    const day = parts('0:00-24:00');
    const unit = (day[1] as number) / 48;
    for (const [t, from, to] of [['9:00-17:30', 18, 35], ['9am-5pm', 18, 34], ['12am-12pm', 0, 24], ['7:30 am to 3:30 pm', 15, 31], ['8-12', 16, 24]] as const) {
      const p = parts(t);
      const at = from === 0 ? 0 : (p[1] as number) / unit;
      expect([t, at, (p[from === 0 ? 1 : 2] as number) / unit]).toEqual([t, from, to - from]);
    }
  });
});
