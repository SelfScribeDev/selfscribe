// Puts the font file together: the base letters, a coloured set of them for each look the
// machine found, the marks that are drawn, and the tables every system asks for (TrueType
// outlines, COLR version 0 and CPAL, which Windows, macOS, Linux and the browsers all draw).

import { Bytes } from './bytes.js';
import type { Shades, Rgba } from './colour.js';
import { drawRun, showRun, type Canvas, type Ink } from './draw.js';
import { gsubTable, type Feature, type Lookup } from './gsub.js';
import { PLAIN, type Drawing, type Look } from './looks.js';
import { LENGTH_AXIS, shorten, type LengthWords } from './length.js';
import { lookKey, type Machine, type Marks, type Needed } from './machine.js';
import { changes, contoursOf, partsOf, variations, type Change } from './vary.js';
import { box as rectangle, hole, pill, wave, type Contour, type Point } from './shapes.js';

/** The outlines a font is built on (`assets/*.bin`, made by scripts/make-bases.py). */
export interface Base {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  underlineY: number;
  underlineThickness: number;
  strikeY: number;
  xHeight: number;
  capHeight: number;
  mono: boolean;
  chars: number[];
  /** Regular, bold, italic, bold italic: by character index. */
  cuts: { advance: number; data: Uint8Array }[][];
}

export function readBase(bytes: Uint8Array): Base {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24 || v.getUint32(0) !== 0x53464231) throw new Error('not a font base');
  const i16 = (at: number): number => v.getInt16(at);
  const n = v.getUint16(22);
  const chars = Array.from({ length: n }, (_, i) => v.getUint32(24 + i * 4));
  const index = 24 + n * 4;
  const data = index + 4 * n * 8;
  const cuts = [0, 1, 2, 3].map((c) =>
    chars.map((_ch, i) => {
      const at = index + (c * n + i) * 8;
      const from = data + v.getUint32(at + 2);
      return { advance: v.getUint16(at), data: bytes.subarray(from, from + v.getUint16(at + 6)) };
    }),
  );
  return { unitsPerEm: v.getUint16(4), ascent: i16(6), descent: i16(8), underlineY: i16(10), underlineThickness: i16(12), strikeY: i16(14), xHeight: i16(16), capHeight: i16(18), mono: v.getUint16(20) === 1, chars, cuts };
}

interface Glyph {
  advance: number;
  data: Uint8Array;
  box: readonly [number, number, number, number] | null;
}

/** A grey that is quiet on light and dark pages alike. */
const QUIET: Shades = [{ r: 0x1f, g: 0x23, b: 0x28, a: 0.38 }, { r: 0xe3, g: 0xe6, b: 0xeb, a: 0.38 }];
const EMPTY: Glyph = { advance: 0, data: new Uint8Array(0), box: null };

/** The colours a drawing has besides the text's own. */
const GOOD: Shades = [{ r: 0x1a, g: 0x7f, b: 0x4b, a: 1 }, { r: 0x4c, g: 0xc3, b: 0x8a, a: 1 }];
const BAD: Shades = [{ r: 0xc2, g: 0x36, b: 0x2b, a: 1 }, { r: 0xff, g: 0x7b, b: 0x6b, a: 1 }];
/** The page itself, for a sign cut out of a filled shape. */
const PAGE: Shades = [{ r: 0xff, g: 0xff, b: 0xff, a: 1 }, { r: 0x15, g: 0x18, b: 0x1d, a: 1 }];
const INK: Shades = [{ r: 0x1f, g: 0x23, b: 0x28, a: 1 }, { r: 0xe3, g: 0xe6, b: 0xeb, a: 1 }];
const GHOST: Shades = [{ r: 0x1f, g: 0x23, b: 0x28, a: 0.15 }, { r: 0xe3, g: 0xe6, b: 0xeb, a: 0.2 }];
const EDGE: Shades = [{ r: 0x1f, g: 0x23, b: 0x28, a: 0.45 }, { r: 0xe3, g: 0xe6, b: 0xeb, a: 0.5 }];

/** A glyph from its contours: outer ones clockwise, holes the other way. */
function outline(advance: number, contours: readonly Contour[]): Glyph {
  if (!contours.length) return { ...EMPTY, advance };
  const pts = contours.flat().map(([x, y, on]) => [Math.round(x), Math.round(y), on] as const);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
  const b = new Bytes().u16(contours.length, ...box);
  let end = -1;
  for (const c of contours) b.u16((end += c.length));
  b.u16(0);
  // Each step from point to point in as few bytes as it takes: none, one or two.
  const by = ([0, 1] as const).map((axis) => pts.map((p, i) => p[axis] - (pts[i - 1]?.[axis] ?? 0))) as [number[], number[]];
  for (const [i, p] of pts.entries())
    b.u8((p[2] ? 1 : 0) | ([[2, 16], [4, 32]] as const).reduce((f, [short, same], axis) => {
      const d = by[axis as 0 | 1][i] as number;
      return f | (d === 0 ? same : Math.abs(d) < 256 ? short | (d > 0 ? same : 0) : 0);
    }, 0));
  for (const list of by) for (const d of list) if (d !== 0) Math.abs(d) < 256 ? b.u8(Math.abs(d)) : b.u16(d);
  return { advance, data: b.pad(4).done(), box };
}

const rect = (x0: number, y0: number, x1: number, y1: number, hole = false): Point[] => {
  const p: Point[] = [[x0, y0, true], [x0, y1, true], [x1, y1, true], [x1, y0, true]];
  return hole ? p.reverse() : p;
};

/** GDEF: which glyphs are marks, and of which kind. */
function gdefTable(count: number, notes: Iterable<number>, carriers: Iterable<number>, tokens: Iterable<number>): Uint8Array {
  const classes = (of: Map<number, number>): Uint8Array => {
    const ranges: [number, number, number][] = [];
    for (const [g, k] of [...of].sort((a, b) => a[0] - b[0])) {
      const last = ranges[ranges.length - 1];
      if (last && last[1] === g - 1 && last[2] === k) last[1] = g;
      else ranges.push([g, g, k]);
    }
    const b = new Bytes().u16(2, ranges.length);
    for (const r of ranges) b.u16(...r);
    return b.done();
  };
  const kinds = new Map([...notes].map((g): [number, number] => [g, 1]));
  for (const g of carriers) kinds.set(g, 2);
  for (const g of tokens) kinds.set(g, 3);
  const marks = classes(new Map(Array.from({ length: count }, (_, g) => [g, kinds.has(g) ? 3 : 1])));
  return new Bytes().u16(1, 0, 12, 0, 0, 12 + marks.length).bytes(marks).bytes(classes(kinds)).done();
}

function disc(cx: number, cy: number, r: number): Point[] {
  const k = r * Math.tan(Math.PI / 8);
  return [[cx - r, cy, true], [cx - r, cy + k, false], [cx - k, cy + r, false], [cx, cy + r, true], [cx + k, cy + r, false], [cx + r, cy + k, false], [cx + r, cy, true], [cx + r, cy - k, false], [cx + k, cy - r, false], [cx, cy - r, true], [cx - k, cy - r, false], [cx - r, cy - k, false]];
}

export interface FontNames {
  /** What the font is called in a font menu. */
  family: string;
  /** Who drew the letters, and under what licence. */
  copyright: string;
  version: string;
  /** Of letters that are not from here; otherwise the Open Font License. */
  licence?: { text: string; url: string } | undefined;
}

export interface Extras {
  /** A drawing that all text in the font becomes. */
  drawing?: string;
  about?: string;
  /** A slider that makes text shorter: by the document's `drop` rules, and by these words. */
  length?: LengthWords | 'rules';
}

export function buildFont(base: Base, machine: Machine, names: FontNames, page: 'light' | 'dark', marks: Marks, extras: Extras = {}): { bytes: Uint8Array; glyphs: number; colours: number; slider: boolean } {
  const n = base.chars.length;
  const em = base.unitsPerEm;
  const glyphs: Glyph[] = [{ ...outline(Math.round(em * 0.6), [rect(60, 0, 540, 700), rect(120, 60, 480, 640, true)]) }];
  const at = new Map(base.chars.map((c, i) => [c, i]));
  const parse = (cut: number, i: number): Glyph => {
    const g = (base.cuts[cut] as Base['cuts'][number])[i] as Base['cuts'][number][number];
    if (!g.data.length) return { advance: g.advance, data: g.data, box: null };
    const v = new DataView(g.data.buffer, g.data.byteOffset);
    return { advance: g.advance, data: new Bytes().bytes(g.data).pad(4).done(), box: [v.getInt16(2), v.getInt16(4), v.getInt16(6), v.getInt16(8)] };
  };
  // Every set of letters starts at an id: letter i is at start + i.
  const cutStart: (number | null)[] = [1, null, null, null];
  for (let i = 0; i < n; i++) glyphs.push(parse(0, i));
  if (glyphs.length !== n + 1) throw new Error('glyph order');

  /** A glyph that shows another, smaller or larger, lifted, in its own place. */
  const copy = (of: number, scale: number, raise: number, advance: number): Glyph => {
    const g = glyphs[of] as Glyph;
    const s = Math.round(scale * 0x4000) / 0x4000;
    if (!g.box) return { ...EMPTY, advance };
    const box = [Math.floor(g.box[0] * s), Math.floor(g.box[1] * s + raise), Math.ceil(g.box[2] * s), Math.ceil(g.box[3] * s + raise)] as const;
    const b = new Bytes().u16(-1, ...box);
    if (s === 1) b.u16(0x0003, of, 0, raise);
    else b.u16(0x000b, of, 0, raise, Math.round(s * 0x4000));
    return { advance, data: b.pad(4).done(), box };
  };

  /** Outlines side by side in one glyph: what a program without colour fonts shows. */
  const together = (parts: readonly { of: number; scale?: number; right?: number; raise?: number }[], advance: number): Glyph => {
    const real = parts.filter((p) => (glyphs[p.of] as Glyph).box);
    if (!real.length) return { ...EMPTY, advance };
    const b = new Bytes();
    const box = [32767, 32767, -32768, -32768];
    for (const [i, p] of real.entries()) {
      const g = glyphs[p.of] as Glyph;
      const s = Math.round((p.scale ?? 1) * 0x4000) / 0x4000;
      const [dx, dy] = [Math.round(p.right ?? 0), Math.round(p.raise ?? 0)];
      const [x0, y0, x1, y1] = g.box as NonNullable<Glyph['box']>;
      box[0] = Math.min(box[0] as number, Math.floor(x0 * s + dx));
      box[1] = Math.min(box[1] as number, Math.floor(y0 * s + dy));
      box[2] = Math.max(box[2] as number, Math.ceil(x1 * s + dx));
      box[3] = Math.max(box[3] as number, Math.ceil(y1 * s + dy));
      b.u16((s === 1 ? 0x0003 : 0x000b) | (i < real.length - 1 ? 0x20 : 0), p.of, dx, dy);
      if (s !== 1) b.u16(Math.round(s * 0x4000));
    }
    const at = box as [number, number, number, number];
    return { advance, data: new Bytes().u16(-1, ...at).bytes(b.done()).pad(4).done(), box: at };
  };

  // The machine's own glyphs: a mark's twin looks like the mark, the notes like nothing.
  while (glyphs.length < machine.next) glyphs.push(EMPTY);
  if (machine.escape !== null) glyphs[machine.escape] = copy(1 + (at.get(0x5c) as number), 1, 0, (glyphs[1 + (at.get(0x5c) as number)] as Glyph).advance);
  for (const [c, g] of machine.twins) {
    const i = at.get(c);
    if (i !== undefined) glyphs[g] = copy(1 + i, 1, 0, (glyphs[1 + i] as Glyph).advance);
  }

  const cutAt = (cut: number): number => {
    let s = cutStart[cut] ?? null;
    if (s === null) {
      s = glyphs.length;
      cutStart[cut] = s;
      for (let i = 0; i < n; i++) glyphs.push(parse(cut, i));
    }
    return s;
  };
  const upper = base.chars.map((c, i) => {
    const u = String.fromCodePoint(c).toUpperCase();
    return [...u].length === 1 ? (at.get(u.codePointAt(0) as number) ?? i) : i;
  });

  // ---------------------------------------------------------------- colours
  const colours: Shades[] = [];
  const colourAt = new Map<string, number>();
  const colour = (c: Shades | null): number => {
    if (!c) return 0xffff; // the text's own colour, whatever it is
    const key = JSON.stringify(c.map((s) => [s.r, s.g, s.b, s.a].map((x) => Math.round(x * 1000))));
    let i = colourAt.get(key);
    if (i === undefined) colourAt.set(key, (i = colours.push(c) - 1));
    return i;
  };
  const layers = new Map<number, (readonly [glyph: number, colour: number])[]>();

  // ---------------------------------------------------------------- shapes
  const made = new Map<string, number>();
  /** The coloured layers of the shape being made, for the glyph it gets. */
  let pending: (readonly [glyph: number, colour: number])[] | null = null;
  const shape = (key: string, make: () => Glyph): number => {
    let g = made.get(key);
    if (g === undefined) {
      const glyph = make();
      made.set(key, (g = glyphs.push(glyph) - 1));
      if (pending?.length) layers.set(g, pending);
      pending = null;
    }
    return g;
  };
  // A background reaches from the foot of a `g` to just over a capital, whatever the line
  // height, so the lines of a list keep daylight between them.
  // It runs a hair under the next letter: placed on part pixels, two edges that only touch
  // show a line between them. A see-through one overlaps less, or the overlap would show.
  const ground = (advance: number, scale: number, raise: number, solid: boolean): number => {
    const lo = Math.round(raise - 0.24 * em * scale);
    const hi = Math.round(raise + (base.capHeight + 0.17 * em) * scale);
    const over = Math.round((solid ? 0.045 : 0.012) * em);
    return shape(`ground ${advance} ${lo} ${hi} ${over}`, () => outline(advance, [rect(0, lo, advance + over, hi)]));
  };
  const groundOf = (look: Look): readonly [lo: number, hi: number] => [Math.round((look.ground[1] - 0.24 * look.ground[0]) * em), Math.round(look.ground[1] * em + (base.capHeight + 0.17 * em) * look.ground[0])];
  const edgeWidth = Math.round(0.055 * em);
  /** The line above and below a letter in a frame. */
  const rails = (advance: number, lo: number, hi: number): number => shape(`rails ${advance} ${lo} ${hi}`, () => outline(advance, [rectangle(0, lo, advance + 0.02 * em, lo + edgeWidth), rectangle(0, hi - edgeWidth, advance + 0.02 * em, hi)]));
  const line = (advance: number, y: number, t: number): number => shape(`line ${advance} ${y} ${t}`, () => outline(advance, [rect(0, y - t, advance, y)]));
  const drawing = (d: Drawing, advance: number): number => {
    const mid = base.mono ? base.xHeight * 0.56 : base.xHeight * 0.52;
    const side = Math.min(0.62 * em, base.mono ? advance * 0.95 : 0.62 * em);
    const wide = base.mono ? advance : Math.round(side * 1.12);
    const x = Math.round((wide - side) / 2);
    const y = Math.round(base.capHeight / 2 - side / 2);
    const t = Math.round(0.055 * em);
    switch (d) {
      case 'bullet':
        return shape(`bullet ${advance}`, () => outline(advance, [disc(advance / 2, mid, 0.105 * em)]));
      case 'box':
        return shape(`box ${wide}`, () => outline(wide, [rect(x, y, x + side, y + side), rect(x + t, y + t, x + side - t, y + side - t, true)]));
      case 'ticked': {
        const u = (fx: number, fy: number): Point => [x + side * fx, y + side * fy, true];
        const tick: Point[] = [u(0.2, 0.5), u(0.42, 0.26), u(0.82, 0.7), u(0.72, 0.8), u(0.42, 0.46), u(0.3, 0.6)];
        return shape(`ticked ${wide}`, () => outline(wide, [rect(x, y, x + side, y + side), tick]));
      }
      case 'rule':
        return shape(`rule ${advance}`, () => outline(advance, [rect(0, Math.round(mid - 0.02 * em), Math.min(32000, Math.round(30 * em)), Math.round(mid + 0.025 * em))]));
      case 'bar':
        return shape(`bar ${advance}`, () => outline(advance, [rect(Math.round(0.08 * em), base.descent, Math.round(0.16 * em), base.ascent)]));
      case 'edge':
        return shape(`edge ${advance}`, () => outline(advance, [rect(Math.round(advance / 2 - 0.02 * em), base.descent, Math.round(advance / 2 + 0.02 * em), base.ascent)]));
    }
  };

  // ---------------------------------------------------------------- letters that come and go
  const moves = new Map<number, Change[]>();
  const moving = new Map<string, number>();
  /** The height they close up to. */
  const middle = Math.round(base.xHeight / 2);
  type Varied = { glyph: Glyph; change: Change[]; stack: (readonly [glyph: number, colour: number])[] | undefined };
  /** A letter, colours and all, that is there from step `from` (0: from the start) until step `to` (0: for ever). */
  const varied = (of: number, from: number, to: number): Varied => {
    const { advance, data, box } = glyphs[of] as Glyph;
    const stack = layers.get(of)?.map(([g, c]) => [between(g, from, to), c] as const);
    const parts = partsOf(data);
    if (parts.length) {
      // Made of others: those come and go, and only its width is its own.
      const own = data.slice();
      for (const p of parts) new DataView(own.buffer).setUint16(p.at, between(p.glyph, from, to));
      return { glyph: { advance: from ? 0 : advance, data: own, box }, change: changes([parts.map((): Point => [0, middle, true])], middle, advance, from, to), stack };
    }
    const contours = contoursOf(data);
    const glyph = from ? outline(0, contours.map((c) => c.map(([, , on]): Point => [0, middle, on]))) : outline(advance, contours);
    return { glyph, change: changes(contours, middle, advance, from, to), stack };
  };
  const place = (id: number, v: Varied): number => {
    glyphs[id] = v.glyph;
    moves.set(id, v.change);
    if (v.stack) layers.set(id, v.stack);
    return id;
  };
  /** Such a copy of a letter; the same one each time. */
  const between = (of: number, from: number, to: number): number => {
    const key = `${of} ${from} ${to}`;
    let id = moving.get(key);
    if (id === undefined) {
      const v = varied(of, from, to);
      moving.set(key, (id = place(glyphs.length, v)));
    }
    return id;
  };

  // ---------------------------------------------------------------- a set of letters per look
  const inkOf = (look: Look): number => (look.bold ? 1 : 0) + (look.italic ? 2 : 0);
  /** The backslash that only says the next mark is plain. */
  const escapeIn = (look: Look, advance: number, as: number): number => {
    if (marks === 'shown' || look.gone) return as;
    if (marks === 'hidden') return shape('gone', () => EMPTY);
    const ink = 1 + (at.get(0x5c) as number);
    const g = glyphs.push(copy(ink, 1, 0, advance)) - 1;
    const solid = look.bg !== null && look.bg.every((c) => c.a > 0.95);
    layers.set(g, [...(look.bg ? [[ground(advance, look.ground[0], 0, solid), colour(look.bg)] as const] : []), [ink, colour(QUIET)]]);
    return g;
  };
  const letters = (look: Look, draw: Drawing | null, needed: Needed, unique = false): Map<number, number> => {
    const map = new Map<number, number>();
    const twinOf = new Map([...machine.twins].map(([c, g]) => [at.get(c) as number, g]));
    const raw = look.gone || draw ? 0 : cutAt(inkOf(look));
    const raise = Math.round(look.raise * em);
    const plainShape = look.scale === 1 && raise === 0;
    const fg = colour(look.fg);
    const bg = look.bg ? colour(look.bg) : null;
    const solid = look.bg !== null && look.bg.every((c) => c.a > 0.95);
    for (let i = 0; i < n; i++) {
      if (needed !== 'all' && !needed.has(1 + i)) continue;
      const own = (glyphs[1 + i] as Glyph).advance;
      let id: number;
      let alone = false;
      if (look.gone) id = shape('gone', () => EMPTY);
      else if (draw) {
        const s = drawing(draw, own);
        const g = glyphs[s] as Glyph;
        if (fg === 0xffff && bg === null) id = s;
        else {
          id = glyphs.push(copy(s, 1, 0, g.advance)) - 1;
          layers.set(id, [...(bg === null ? [] : [[ground(g.advance, look.ground[0], 0, solid), bg] as const]), [s, fg]]);
        }
      } else {
        const of = raw + (look.caps ? (upper[i] as number) : i);
        const advance = Math.round((glyphs[of] as Glyph).advance * look.scale);
        const ink = plainShape ? of : shape(`copy ${of} ${look.scale} ${raise}`, () => copy(of, look.scale, raise, advance));
        const stack: (readonly [number, number])[] = [];
        if (bg !== null) stack.push([ground(advance, look.ground[0], Math.round(look.ground[1] * em), solid), bg]);
        if (look.edge) stack.push([rails(advance, ...groundOf(look)), colour(look.edge)]);
        if ((glyphs[of] as Glyph).box) stack.push([ink, fg]);
        const t = Math.max(30, Math.round(base.underlineThickness * look.scale));
        if (look.wave) {
          const y = Math.round(raise - 0.2 * em * look.scale);
          stack.push([shape(`wave ${advance} ${y}`, () => outline(advance, [wave(advance, y, 0.05 * em, 0.17 * em)])), look.waveColour ? colour(look.waveColour) : fg]);
        } else if (look.underline) stack.push([line(advance, Math.round(raise + Math.min(base.underlineY, -0.09 * em) * look.scale), t), fg]);
        if (look.strike) stack.push([line(advance, Math.round(raise + base.strikeY * look.scale + t / 2), t), fg]);
        if (!unique && (stack.length === 0 || (stack.length === 1 && fg === 0xffff && bg === null && !look.underline && !look.strike))) id = ink;
        else {
          id = glyphs.push(copy(of, look.scale, raise, advance)) - 1;
          alone = true;
          if (stack.length) layers.set(id, stack);
        }
      }
      // A letter made for this look alone need not stay beside its copy.
      if (look.drop > 0) id = alone ? place(id, varied(id, 0, look.drop)) : between(id, 0, look.drop);
      map.set(1 + i, id);
      const twin = twinOf.get(i);
      if (twin !== undefined) map.set(twin, id);
      if (machine.escape !== null && base.chars[i] === 0x5c) map.set(machine.escape, look.drop > 0 ? id : escapeIn(look, own, id));
    }
    return map;
  };

  const lookups: Lookup[] = [...machine.lookups];
  const paint: Lookup = { type: 6, subtables: [] };
  const groups = new Map<string, { xs: number[]; look: Look; draw: Drawing | null }>();
  for (const [x, c] of machine.contexts) {
    const key = lookKey(c);
    const g = groups.get(key);
    if (g) g.xs.push(x);
    else groups.set(key, { xs: [x], look: c.look, draw: c.draw });
  }
  const drawn: { look: Look; map: Map<number, number> }[] = [];
  const pills = new Map<string, { look: Look; of: Set<number> }>();
  // For the slider: which coloured glyphs are letters, which are signs, and which go by a rule.
  const read = { words: new Set<number>(), signs: new Set<number>(), dropped: [0, 1, 2, 3, 4, 5].map(() => new Set<number>()) };
  const isLetter = base.chars.map((c) => /[\p{L}\p{M}\p{N}_]/u.test(String.fromCodePoint(c)));
  const goneGlyph = shape('gone', () => EMPTY);
  for (const [key, g] of groups) {
    const draws = g.look.draw !== null && !g.look.gone;
    const map = letters(g.look, g.draw, machine.needed.get(key) ?? 'all', draws || g.look.drop < 0);
    if (draws) drawn.push({ look: g.look, map });
    if (!g.look.gone && (g.look.edge || (g.look.bg && (g.look.round > 0 || g.look.pad > 0)))) {
      const { bg, edge, ground: under, round, pad } = g.look;
      const p = JSON.stringify([bg, edge, under, round, pad, g.look.drop]);
      const has = pills.get(p) ?? { look: g.look, of: new Set<number>() };
      for (const id of map.values()) if (id !== goneGlyph) has.of.add(id);
      pills.set(p, has);
    }
    if (extras.length)
      for (const [f, id] of map) {
        if (id === f || (id >= 1 && id <= n)) continue;
        if (g.look.drop > 0) (read.dropped[g.look.drop] as Set<number>).add(id);
        else (isLetter[f - 1] ? read.words : read.signs).add(id);
      }
    const from = [...map.keys()];
    if (from.every((f) => map.get(f) === f)) continue;
    const at1 = lookups.push({ type: 1, subtables: [{ kind: 'single', map }] }) - 1;
    paint.subtables.push({ kind: 'chain', before: [], input: [from], after: [g.xs], apply: [{ at: 0, lookup: at1 }] });
  }
  const order = [...machine.order];
  if (paint.subtables.length) order.push(lookups.push(paint) - 1);

  // ---------------------------------------------------------------- drawings
  // The letters are chosen, so the notes go: Windows gives up on a line of too many glyphs, and
  // what follows adds some.
  if (drawn.length || pills.size || extras.length) order.push(lookups.push({ type: 2, subtables: [{ kind: 'multiple', map: new Map(machine.notes.filter((g) => !extras.length || g !== machine.end).map((g) => [g, []])) }] }) - 1);
  const carriers = new Set<number>();
  const shared = new Map<string, unknown>();
  /** What a drawing is given: a run's letters, and its colours. */
  const canvas = (run: ReadonlyMap<number, number>, look: Look, scope: string, into: number[]): Canvas => {
    const chars = new Map(base.chars.flatMap((c, i) => (run.has(1 + i) ? [[String.fromCodePoint(c), run.get(1 + i) as number] as const] : [])));
    const faint = (by: number, plain: Shades): Shades => (look.fg ? [{ ...look.fg[0], a: look.fg[0].a * by }, { ...look.fg[1], a: look.fg[1].a * by }] : plain);
    const inkColour = (ink: Ink): number => {
      if (ink === 'ink') return colour(look.fg);
      if (ink === 'ghost') return colour(faint(0.2, GHOST));
      if (ink === 'edge') return colour(faint(0.55, EDGE));
      if (ink === 'good') return colour(GOOD);
      if (ink === 'bad') return colour(BAD);
      if (ink === 'page') return colour(look.bg ?? PAGE);
      if ('of' in ink) return ink.of > 0.99 ? colour(look.fg) : colour(faint(ink.of, INK));
      const one = { r: ink[0], g: ink[1], b: ink[2], a: 1 };
      return colour([one, one]);
    };
    return {
      em,
      cap: base.capHeight,
      ascent: base.ascent,
      descent: base.descent,
      letters: chars,
      face: (c, bold = false) => {
        const i = at.get(c.codePointAt(0) as number);
        return i === undefined ? null : cutAt(bold ? 1 : 0) + i;
      },
      advance: (g) => (glyphs[g] as Glyph).advance,
      outline: (key, advance, contours) => shape(`draw ${key} ${advance}`, () => outline(advance, contours)),
      stack: (key, advance, parts) =>
        shape(`${scope} ${key}`, () => {
          const id = glyphs.length;
          const all = parts.filter(([g]) => (glyphs[g] as Glyph).box);
          const under = look.bg && advance > 0 ? [[ground(advance, look.ground[0], Math.round(look.ground[1] * em), look.bg.every((c) => c.a > 0.95)), colour(look.bg)] as const] : [];
          // A shape made on the way takes an id of its own, so this glyph's is settled after it.
          void id;
          const list = [
            ...under,
            ...all.flatMap(([g, ink]): (readonly [number, number])[] => {
              // A share of a colour only the page knows: that colour, under some of the page's.
              if (typeof ink === 'object' && 'of' in ink && !look.fg && ink.of <= 0.99) return [[g, colour(null)], [g, colour([{ ...PAGE[0], a: 1 - ink.of }, { ...PAGE[1], a: 1 - ink.of }])]];
              return [[g, inkColour(ink)]];
            }),
          ];
          pending = list;
          const solid = all.filter(([, ink]) => ink !== 'ghost').map(([g]) => ({ of: g }));
          return together(solid.length ? solid : all.map(([g]) => ({ of: g })), advance);
        }),
      placed: (g, scale, raise, right, advance) => shape(`placed ${g} ${scale} ${Math.round(raise)} ${Math.round(right)} ${Math.round(advance)}`, () => together([{ of: g, scale, raise, right }], Math.round(advance))),
      blanks: (n) => Array.from({ length: n }, () => glyphs.push(EMPTY) - 1),
      carriers: (n) =>
        Array.from({ length: n }, () => {
          const g = glyphs.push(EMPTY) - 1;
          carriers.add(g);
          return g;
        }),
      run: (l) => void into.push(lookups.push(l) - 1),
      sub: (l) => lookups.push(l) - 1,
      shared,
    };
  };
  const drawnFrom = glyphs.length;
  for (const [i, d] of drawn.entries()) {
    const c = canvas(d.map, d.look, `run ${i}`, order);
    if (d.look.draw === 'show') showRun(d.look.text ?? '', c);
    else drawRun(d.look.draw as string, c);
  }

  const drawnTo = glyphs.length;

  // Round ends and the room inside a coloured background: a piece before its first letter and
  // after its last.
  for (const { look, of } of pills.values()) {
    const S = [...of];
    const [lo, hi] = groundOf(look);
    const R = Math.min(look.round * em, (hi - lo) / 2);
    const w = Math.round(Math.max(look.pad * em, R * 0.55, look.edge ? 0.12 * em : 0, 0.06 * em));
    const over = Math.round(0.012 * em);
    const end = (left: boolean): number => {
      const name = `end ${left ? 1 : 0} ${JSON.stringify([look.bg, look.edge])} ${lo} ${hi} ${R} ${w}`;
      const [x0, x1] = left ? [0, w + over] : [0, w];
      const l = Math.min(R, w);
      const fill = shape(`${name} fill`, () => outline(w, [pill(x0, lo, x1, hi, left ? l : 0, left ? 0 : l)]));
      const t = edgeWidth;
      const frame = look.edge ? shape(`${name} frame`, () => outline(w, [pill(x0, lo, x1, hi, left ? l : 0, left ? 0 : l), hole(left ? pill(x0 + t, lo + t, x1, hi - t, Math.max(0, l - t), 0) : pill(x0, lo + t, x1 - t, hi - t, 0, Math.max(0, l - t)))])) : null;
      return shape(name, () => {
        pending = [...(look.bg ? [[fill, colour(look.bg)] as const] : []), ...(frame !== null && look.edge ? [[frame, colour(look.edge)] as const] : [])];
        return together(frame === null ? [] : [{ of: frame }], w);
      });
    };
    const [a, b] = [end(true), end(false)].map((id) => (look.drop > 0 ? between(id, 0, look.drop) : id)) as [number, number];
    for (const id of [a, b]) (look.drop > 0 ? (read.dropped[look.drop] as Set<number>) : read.signs).add(id);
    const first = lookups.push({ type: 2, subtables: [{ kind: 'multiple', map: new Map(S.map((g) => [g, [a, g]])) }] }) - 1;
    const last = lookups.push({ type: 2, subtables: [{ kind: 'multiple', map: new Map(S.map((g) => [g, [g, b]])) }] }) - 1;
    const gone = [goneGlyph];
    const near = [[S], [gone, S], [gone, gone, S], [gone, gone, gone, S]];
    const none = (before: number[][], after: number[][]): Lookup['subtables'][number] => ({ kind: 'chain', before, input: [S], after, apply: [] });
    order.push(lookups.push({ type: 6, flag: 8, subtables: [...near.map((n) => none(n, [])), { kind: 'chain', before: [], input: [S], after: [], apply: [{ at: 0, lookup: first }] }] }) - 1);
    order.push(lookups.push({ type: 6, flag: 8, subtables: [...near.map((n) => none([], n)), { kind: 'chain', before: [], input: [S], after: [], apply: [{ at: 0, lookup: last }] }] }) - 1);
  }

  if (extras.drawing) drawRun(extras.drawing, canvas(new Map(base.chars.map((_c, i) => [1 + i, 1 + i])), PLAIN, 'text', order));
  // ---------------------------------------------------------------- shorter
  const tokens: number[] = [];
  if (extras.length && (extras.length !== 'rules' || read.dropped.some((d) => d.size > 0))) {
    // What the drawings are made of counts as a word.
    const words = new Set([...read.words, ...Array.from({ length: drawnTo - drawnFrom }, (_, i) => drawnFrom + i).filter((g) => !carriers.has(g))]);
    const signs = new Set([...read.signs, goneGlyph]);
    for (const g of signs) words.delete(g);
    tokens.push(
      ...shorten(
        {
          glyphOf: new Map(base.chars.map((c, i) => [c, 1 + i])),
          words: [...words],
          signs: [...signs],
          dropped: read.dropped.map((d) => [...d].filter((g) => !signs.has(g))),
          made: [machine.next, glyphs.length],
          end: machine.end,
          blank: () => glyphs.push(EMPTY) - 1,
          gone: (g, step) => between(g, 0, step),
          comes: between,
          run: (l) => void order.push(lookups.push(l) - 1),
          sub: (l) => lookups.push(l) - 1,
        },
        extras.length === 'rules' ? null : extras.length,
      ),
    );
  }
  const features: Feature[] = order.length ? [{ tag: 'calt', order }] : [];
  if (glyphs.length > 0xffff) throw new Error('too many looks for one font');

  // ---------------------------------------------------------------- tables
  const tables = new Map<string, Uint8Array>();
  const glyf = new Bytes();
  const loca = new Bytes();
  const hmtx = new Bytes();
  const box = [0, 0, 0, 0];
  for (const g of glyphs) {
    loca.u32(glyf.length);
    glyf.bytes(g.data);
    hmtx.u16(g.advance, g.box?.[0] ?? 0);
    if (g.box) {
      box[0] = Math.min(box[0] as number, g.box[0]);
      box[1] = Math.min(box[1] as number, g.box[1]);
      box[2] = Math.max(box[2] as number, g.box[2]);
      box[3] = Math.max(box[3] as number, g.box[3]);
    }
  }
  loca.u32(glyf.length);
  tables.set('glyf', glyf.done());
  tables.set('loca', loca.done());
  tables.set('hmtx', hmtx.done());
  const widest = Math.max(...glyphs.map((g) => g.advance));
  tables.set('head', new Bytes().u16(1, 0).u32(0x00010000, 0, 0x5f0f3cf5).u16(0x0003, em).u32(0, 0xe0000000, 0, 0xe0000000).u16(...box, 0, 6, 2, 1, 0).done());
  tables.set('hhea', new Bytes().u16(1, 0, base.ascent, base.descent, 0, widest, box[0] as number, 0, box[2] as number, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length).done());
  // How large the largest letter is: its contours, and its points (the last contour's end). The
  // composites are made of a few of those.
  let [contours, points] = [64, 1024];
  for (const g of glyphs) {
    if (g.data.length < 12) continue;
    const v = new DataView(g.data.buffer, g.data.byteOffset, g.data.byteLength);
    const n = v.getInt16(0);
    if (n <= 0) continue;
    contours = Math.max(contours, n);
    points = Math.max(points, v.getUint16(10 + 2 * (n - 1)) + 1);
  }
  tables.set('maxp', new Bytes().u16(1, 0, glyphs.length, points, contours, points * 4, contours * 8, 2, 0, 0, 0, 0, 0, 0, 6, 4).done());

  const average = Math.round((glyphs[1 + (at.get(0x78) ?? 0)] as Glyph).advance);
  tables.set(
    'OS/2',
    new Bytes()
      .u16(4, average, 400, 5, 0, 650, 700, 0, 140, 650, 700, 0, 480, base.underlineThickness, base.strikeY, 0)
      .u8(2, base.mono ? 11 : 2, 5, base.mono ? 9 : 3, 0, 0, 0, 0, 0, 0)
      .u32(3, 0, 0, 0)
      .tag('SELF')
      .u16(0x0040, 0x20, Math.min(0xffff, Math.max(...base.chars)), base.ascent, base.descent, 0, base.ascent, -base.descent)
      .u32(1, 0)
      .u16(base.xHeight, base.capHeight, 0, 0x20, 64)
      .done(),
  );
  tables.set('post', new Bytes().u32(0x00030000, 0).u16(base.underlineY, base.underlineThickness).u32(base.mono ? 1 : 0, 0, 0, 0, 0).done());

  // Characters to letters: the ones a keyboard or a paste may use instead share a glyph.
  const mapping = new Map(base.chars.map((c, i) => [c, 1 + i]));
  for (const [c, as] of [[0x2010, 0x2d], [0x2011, 0x2d], [0xad, 0x2d], [0x2212, 0x2d]] as const) {
    const g = mapping.get(as);
    if (!mapping.has(c) && g !== undefined) mapping.set(c, g);
  }
  const codes = [...mapping.keys()].filter((c) => c < 0xffff).sort((a, b) => a - b);
  const runs: { from: number; to: number; delta: number }[] = [];
  for (const c of codes) {
    const delta = (mapping.get(c) as number) - c;
    const last = runs[runs.length - 1];
    if (last && last.to === c - 1 && last.delta === delta) last.to = c;
    else runs.push({ from: c, to: c, delta });
  }
  runs.push({ from: 0xffff, to: 0xffff, delta: 1 });
  const seg = runs.length;
  const pow = 2 ** Math.floor(Math.log2(seg));
  const f4 = new Bytes().u16(4, 16 + seg * 8, 0, seg * 2, pow * 2, Math.log2(pow), (seg - pow) * 2);
  f4.u16(...runs.map((r) => r.to)).u16(0).u16(...runs.map((r) => r.from)).u16(...runs.map((r) => r.delta)).u16(...runs.map(() => 0));
  // Letters past the first 65,536 (emoji, rare scripts) need the longer kind of table as well.
  const all = [...mapping.keys()].sort((a, b) => a - b);
  if ((all[all.length - 1] ?? 0) > 0xffff) {
    const f12 = new Bytes().u16(12, 0).u32(16 + all.length * 12, 0, all.length);
    for (const c of all) f12.u32(c, c, mapping.get(c) as number);
    const short = new Bytes().bytes(f4.done()).pad(4).done();
    tables.set('cmap', new Bytes().u16(0, 4, 0, 3).u32(36).u16(0, 4).u32(36 + short.length).u16(3, 1).u32(36).u16(3, 10).u32(36 + short.length).bytes(short).bytes(f12.done()).done());
  } else {
    tables.set('cmap', new Bytes().u16(0, 2, 0, 3).u32(20).u16(3, 1).u32(20).bytes(f4.done()).done());
  }

  const postscript = names.family.normalize('NFD').replace(/[^A-Za-z0-9]/g, '') || 'SelfscribeFont';
  const strings: [number, string][] = [
    [0, names.copyright],
    [1, names.family],
    [2, 'Regular'],
    [3, `${names.version};SELF;${postscript}`],
    [4, names.family],
    [5, `Version ${names.version}`],
    [6, `${postscript.slice(0, 55)}-Regular`],
    [10, extras.about ?? 'Colours text by the rules of a Selfscribe document. Made with Selfscribe, https://selfscribe.dev'],
    [13, names.licence ? names.licence.text : 'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org'],
    [14, names.licence ? names.licence.url : 'https://openfontlicense.org'],
    ...(moves.size ? [[256, LENGTH_AXIS.name] as [number, string], ...LENGTH_AXIS.stops.map(([, name], i): [number, string] => [257 + i, name])] : []),
  ];
  if (moves.size) for (const [tag, table] of variations(moves, glyphs.length, { ...LENGTH_AXIS, nameId: 256 })) tables.set(tag, table);
  const nameHead = new Bytes().u16(0, strings.length, 6 + strings.length * 12);
  const nameData = new Bytes();
  for (const [id, s] of strings) {
    nameHead.u16(3, 1, 0x409, id, s.length * 2, nameData.length);
    nameData.u16(...[...Array(s.length).keys()].map((i) => s.charCodeAt(i)));
  }
  tables.set('name', nameHead.bytes(nameData.done()).done());

  if (features.length) tables.set('GSUB', gsubTable(lookups, features));
  // Lookups that skip marks need to know which glyphs are marks: the machine's notes (class 1)
  // the drawings' carriers (class 2) and the tokens of the slider (class 3).
  if (lookups.some((l) => l.flag)) tables.set('GDEF', gdefTable(glyphs.length, machine.notes, carriers, tokens));

  if (layers.size && colours.length + 1) {
    const ids = [...layers.keys()].sort((a, b) => a - b);
    const total = ids.reduce((s, i) => s + (layers.get(i) as unknown[]).length, 0);
    if (total > 0xffff) throw new Error('too many looks for one font');
    const colr = new Bytes().u16(0, ids.length).u32(14, 14 + ids.length * 6).u16(total);
    let first = 0;
    for (const i of ids) {
      const l = layers.get(i) as unknown[];
      colr.u16(i, first, l.length);
      first += l.length;
    }
    for (const i of ids) for (const [g, c] of layers.get(i) as (readonly [number, number])[]) colr.u16(g, c);
    tables.set('COLR', colr.done());

    if (colours.length === 0) colours.push([{ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 }]);
    const pages = page === 'dark' ? [1, 0] : [0, 1];
    const c = colours.length;
    const records = 12 + 4 + 12;
    const cpal = new Bytes().u16(1, c, 2, c * 2).u32(records).u16(0, c);
    // Which palette suits which page, so `font-palette: dark` finds it.
    cpal.u32(records + c * 8, 0, 0);
    const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x)));
    for (const p of pages) {
      for (const s of colours) {
        const v = s[p] as Rgba;
        cpal.u8(byte(v.b), byte(v.g), byte(v.r), byte(v.a * 255));
      }
    }
    for (const p of pages) cpal.u32(p === 0 ? 1 : 2);
    tables.set('CPAL', cpal.done());
  }

  // ---------------------------------------------------------------- the file
  const tags = [...tables.keys()].sort();
  const p2 = 2 ** Math.floor(Math.log2(tags.length));
  const file = new Bytes().u32(0x00010000).u16(tags.length, p2 * 16, Math.log2(p2), (tags.length - p2) * 16);
  let offset = 12 + tags.length * 16;
  const sum = (b: Uint8Array): number => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let s = 0;
    for (let i = 0; i + 3 < b.length; i += 4) s = (s + v.getUint32(i)) >>> 0;
    return s;
  };
  const padded = tags.map((t) => new Bytes().bytes(tables.get(t) as Uint8Array).pad(4).done());
  let headAt = 0;
  for (const [i, t] of tags.entries()) {
    if (t === 'head') headAt = offset;
    file.tag(t).u32(sum(padded[i] as Uint8Array), offset, (tables.get(t) as Uint8Array).length);
    offset += (padded[i] as Uint8Array).length;
  }
  for (const b of padded) file.bytes(b);
  const bytes = file.done();
  new DataView(bytes.buffer).setUint32(headAt + 8, (0xb1b0afba - sum(bytes)) >>> 0);
  return { bytes, glyphs: glyphs.length, colours: colours.length, slider: moves.size > 0 };
}
