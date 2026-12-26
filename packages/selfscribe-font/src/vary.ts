// What a slider in the font does to its letters: the tables of a variable font (fvar, gvar, STAT)
// for one axis from 0 to 100, on which a letter comes or goes in one of five steps.

import { Bytes } from './bytes.js';
import type { Contour, Point } from './shapes.js';

/** How the points of a letter, and its width, have moved at `peak`; nothing before `start`. */
export interface Change {
  start: number;
  peak: number;
  points: (readonly [number, number])[];
  width: number;
}

const view = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The letters a letter is made of, and where its bytes in `glyf` say so; none when it has an outline. */
export function partsOf(data: Uint8Array): { glyph: number; at: number }[] {
  const out: { glyph: number; at: number }[] = [];
  if (data.length < 10 || view(data).getInt16(0) >= 0) return out;
  const v = view(data);
  for (let at = 10, flags = 0x20; flags & 0x20; ) {
    flags = v.getUint16(at);
    out.push({ glyph: v.getUint16(at + 2), at: at + 2 });
    at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : 0);
  }
  return out;
}

/** The contours of a letter with an outline. */
export function contoursOf(data: Uint8Array): Contour[] {
  if (data.length < 10) return [];
  const v = view(data);
  const n = v.getInt16(0);
  let at = 10;
  const ends = Array.from({ length: n }, (_, i) => v.getUint16(at + i * 2));
  at += n * 2;
  at += 2 + v.getUint16(at);
  const count = (ends[n - 1] ?? -1) + 1;
  const flags: number[] = [];
  while (flags.length < count) {
    const f = v.getUint8(at++);
    flags.push(f);
    if (f & 8) for (let k = v.getUint8(at++); k > 0; k--) flags.push(f);
  }
  const read = (short: number, same: number): number[] => {
    let last = 0;
    return flags.map((f) => {
      if (f & short) last += f & same ? v.getUint8(at++) : -v.getUint8(at++);
      else if (!(f & same)) {
        last += v.getInt16(at);
        at += 2;
      }
      return last;
    });
  };
  const xs = read(2, 16);
  const ys = read(4, 32);
  let from = 0;
  return ends.map((end) => {
    const c = Array.from({ length: end + 1 - from }, (_, k): Point => [xs[from + k] as number, ys[from + k] as number, ((flags[from + k] as number) & 1) !== 0]);
    from = end + 1;
    return c;
  });
}

/** A step is a fifth of the slider: the change happens in it, and stays. */
function during(step: number, points: Change['points'], width: number): Change[] {
  const [start, peak] = [(step - 1) / 5, step / 5];
  // The first falls back to nothing at the end of the slider as the second rises: together they stay.
  return [{ start, peak, points, width }, ...(peak < 1 ? [{ start: peak, peak: 1, points, width }] : [])];
}

/** For a letter there from step `from` (0: always, else its points start all in one place, at height `middle`) until step `to` (0: for ever). */
export function changes(contours: readonly Contour[], middle: number, width: number, from: number, to: number): Change[] {
  const points = contours.flat().map(([x, y]) => [Math.round(x), Math.round(y) - middle] as const);
  const away = points.map(([x, y]) => [-x, -y] as const);
  return [...(from ? during(from, points, width) : []), ...(to ? during(to, away, -width) : [])];
}

function pack(b: Bytes, d: readonly number[]): void {
  const small = (x: number): boolean => x >= -128 && x < 128;
  for (let i = 0; i < d.length; ) {
    let n = 1;
    if (d[i] === 0) {
      while (i + n < d.length && n < 64 && d[i + n] === 0) n++;
      b.u8(0x80 | (n - 1));
    } else {
      const s = small(d[i] as number);
      while (i + n < d.length && n < 64 && d[i + n] !== 0 && small(d[i + n] as number) === s) n++;
      b.u8((s ? 0 : 0x40) | (n - 1));
      for (let k = i; k < i + n; k++) s ? b.u8((d[k] as number) & 255) : b.u16(d[k] as number);
    }
    i += n;
  }
}

export interface Axis {
  tag: string;
  nameId: number;
  /** Places on the slider with a name (the ids after the axis' own): styles, in a program without a slider. */
  stops: readonly (readonly [number, string])[];
}

/** The tables, by tag. */
export function variations(moves: ReadonlyMap<number, readonly Change[]>, glyphs: number, axis: Axis): [string, Uint8Array][] {
  const fixed = (x: number): number => Math.round(x * 65536);
  const part = (x: number): number => Math.round(x * 0x4000);
  const styles = [[0, 2] as const, ...axis.stops.map(([at], i) => [at, axis.nameId + 1 + i] as const)];
  const fvar = new Bytes().u16(1, 0, 16, 2, 1, 20, styles.length, 8);
  fvar.tag(axis.tag).u32(fixed(0), fixed(0), fixed(100)).u16(0, axis.nameId);
  for (const [at, name] of styles) fvar.u16(name, 0).u32(fixed(at));
  // The axis, and a name for each of the same places.
  const valuesAt = 20 + 8;
  const stat = new Bytes().u16(1, 1, 8, 1).u32(20).u16(styles.length).u32(valuesAt).u16(2);
  stat.tag(axis.tag).u16(axis.nameId, 0);
  for (const i of styles.keys()) stat.u16(styles.length * 2 + i * 12);
  for (const [at, name] of styles) stat.u16(1, 0, at === 0 ? 2 : 0, name).u32(fixed(at));

  const offsets = new Bytes().u32(0);
  const data = new Bytes();
  for (let g = 0; g < glyphs; g++) {
    const list = moves.get(g);
    if (list?.length) {
      const bodies = list.map((m) => {
        // One zero: every point moves. The last four are the edges of the letter; the second is its width.
        const b = new Bytes().u8(0);
        for (const xy of [0, 1] as const) pack(b, [...m.points.map((p) => p[xy]), 0, xy ? 0 : m.width, 0, 0]);
        return b.done();
      });
      const head = new Bytes().u16(list.length, 4 + list.length * 10);
      for (const [i, m] of list.entries()) head.u16((bodies[i] as Uint8Array).length, 0x8000 | 0x4000 | 0x2000, part(m.peak), part(m.start), part(1));
      for (const b of bodies) head.bytes(b);
      data.bytes(head.pad(4).done());
    }
    offsets.u32(data.length);
  }
  const start = 20 + offsets.length;
  const gvar = new Bytes().u16(1, 0, 1, 0).u32(start).u16(glyphs, 1).u32(start).bytes(offsets.done()).bytes(data.done());
  return [['fvar', fvar.done()], ['gvar', gvar.done()], ['STAT', stat.done()]];
}
