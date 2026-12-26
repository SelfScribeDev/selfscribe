// Any font file a person has, made into the outlines a coloured font is built on: its letters
// in four cuts (regular, bold, italic, bold italic) as plain quadratic curves. A cut comes from
// a file of its own, from the font's weight or slant axis, or is made from the regular one.
// Nothing here trusts the file: a wrong offset ends in a `FontProblem`, never in a loop.

import { Bytes } from './bytes.js';
import type { Base } from './font.js';

/** What a font file says about itself. */
export interface FontFacts {
  family: string;
  style: string;
  weight: number;
  italic: boolean;
  variable: boolean;
  copyright: string;
  licence: string;
  licenceUrl: string;
  /** False when the maker forbids changing or embedding it (OS/2 fsType). */
  mayChange: boolean;
}

export interface FontFiles {
  regular: Uint8Array;
  bold?: Uint8Array;
  italic?: Uint8Array;
  boldItalic?: Uint8Array;
}

/** A font that cannot be used. The message is a sentence to show to a person. */
export class FontProblem extends Error {
  override name = 'FontProblem';
}

const DAMAGED = 'This font file is damaged or cut short. Try getting the file again.';
const damaged = (): never => {
  throw new FontProblem(DAMAGED);
};

/** Reading past the end of the file is a damaged file. */
function guard<T>(work: () => T): T {
  try {
    return work();
  } catch (err) {
    if (err instanceof RangeError) damaged();
    throw err;
  }
}

/** Big-endian reading. Past the end, `DataView` throws a RangeError, which `guard` explains. */
class View {
  private readonly v: DataView;
  readonly length: number;

  constructor(readonly bytes: Uint8Array) {
    this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.length = bytes.length;
  }

  u8 = (at: number): number => this.v.getUint8(at);
  i8 = (at: number): number => this.v.getInt8(at);
  u16 = (at: number): number => this.v.getUint16(at);
  i16 = (at: number): number => this.v.getInt16(at);
  u32 = (at: number): number => this.v.getUint32(at);
  i32 = (at: number): number => this.v.getInt32(at);
  /** A number between -2 and 2, in 16 bits. */
  f2 = (at: number): number => this.v.getInt16(at) / 0x4000;
  tag = (at: number): string => String.fromCharCode(this.u8(at), this.u8(at + 1), this.u8(at + 2), this.u8(at + 3));

  /** An unsigned number of 1 to 4 bytes. */
  uint(at: number, size: number): number {
    let n = 0;
    for (let i = 0; i < size; i++) n = n * 256 + this.u8(at + i);
    return n;
  }

  part(from: number, length = this.length - from): View {
    if (!(from >= 0 && length >= 0 && from + length <= this.length)) damaged();
    return new View(this.bytes.subarray(from, from + length));
  }
}

/** The same, front to back. */
class Reader {
  constructor(readonly v: View, public at = 0) {}

  u8 = (): number => this.v.u8(this.at++);
  i8 = (): number => this.v.i8(this.at++);
  u16 = (): number => this.v.u16((this.at += 2) - 2);
  i16 = (): number => this.v.i16((this.at += 2) - 2);
  u32 = (): number => this.v.u32((this.at += 4) - 4);
  f2 = (): number => this.v.f2((this.at += 2) - 2);

  take(n: number): View {
    const p = this.v.part(this.at, n);
    this.at += n;
    return p;
  }

  /** WOFF2's short numbers. */
  short(): number {
    const c = this.u8();
    if (c === 253) return this.u16();
    if (c === 254) return this.u8() + 506;
    if (c === 255) return this.u8() + 253;
    return c;
  }

  base128(): number {
    let n = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.u8();
      n = n * 128 + (b & 0x7f);
      if (!(b & 0x80)) return n > 0xffffffff ? damaged() : n;
    }
    return damaged();
  }
}

// ------------------------------------------------------------------ the file and its tables

type Tables = Map<string, Uint8Array>;

const NOT_A_FONT = 'This is not a font file that can be read here. Use a .ttf, .otf, .ttc or .woff file.';
const SFNT = new Set(['\0\x01\0\0', 'true', 'OTTO']);
/** The tables read below: one of these out of place is a damaged file, any other is left out. */
const USED = new Set(['head', 'hhea', 'hmtx', 'maxp', 'cmap', 'name', 'OS/2', 'post', 'glyf', 'loca', 'CFF ', 'CFF2', 'fvar', 'avar', 'gvar', 'HVAR']);

function readTables(file: Uint8Array, index = 0): Tables {
  const v = new View(file);
  if (v.length < 12) throw new FontProblem(NOT_A_FONT);
  let at = 0;
  if (v.tag(0) === 'ttcf') {
    const n = v.u32(8);
    if (!(index >= 0 && index < n)) throw new FontProblem(`This file holds ${n} fonts, and there is no number ${index + 1}.`);
    at = v.u32(12 + index * 4);
  }
  const kind = v.tag(at);
  if (kind === '%!PS' || kind.startsWith('\x80\x01')) throw new FontProblem('This is an old PostScript (Type 1) font. Use the .otf or .ttf version of it.');
  if (!SFNT.has(kind)) throw new FontProblem(NOT_A_FONT);
  const tables: Tables = new Map();
  const n = v.u16(at + 4);
  for (let i = 0; i < n; i++) {
    const row = at + 12 + i * 16;
    const tag = v.tag(row);
    const from = v.u32(row + 8);
    const length = v.u32(row + 12);
    if (from + length <= v.length) tables.set(tag, file.subarray(from, from + length));
    else if (USED.has(tag)) damaged();
  }
  return tables;
}

/** A font file from its tables. */
function packTables(tables: Tables): Uint8Array {
  const tags = [...tables.keys()].sort();
  const top = Math.floor(Math.log2(Math.max(1, tags.length)));
  const out = new Bytes().u32(tables.has('glyf') ? 0x00010000 : 0x4f54544f).u16(tags.length, 2 ** top * 16, top, (tags.length - 2 ** top) * 16);
  let at = 12 + tags.length * 16;
  for (const t of tags) {
    const b = tables.get(t) as Uint8Array;
    let sum = 0;
    for (let i = 0; i < b.length; i += 4) sum = (sum + (((b[i] as number) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0;
    out.tag(t).u32(sum, at, b.length);
    at += (b.length + 3) & ~3;
  }
  for (const t of tags) out.bytes(tables.get(t) as Uint8Array).pad(4);
  return out.done();
}

/** More than any real font, and little enough to hold. */
const MOST = 200_000_000;

async function unpack(bytes: Uint8Array, format: 'deflate' | 'brotli', size: number): Promise<Uint8Array> {
  if (size > MOST) damaged();
  let stream: DecompressionStream;
  try {
    stream = new DecompressionStream(format as CompressionFormat);
  } catch {
    throw new FontProblem(`This program cannot unpack .${format === 'brotli' ? 'woff2' : 'woff'} files. Use the .ttf or .otf version of the font.`);
  }
  const out = new Uint8Array(size);
  let at = 0;
  try {
    const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) {
        await reader.cancel();
        break;
      }
      out.set(value, at);
      at += value.length;
    }
  } catch {
    damaged();
  }
  return at === size ? out : damaged();
}

export interface OpenOptions {
  /** Which font of a collection (.ttc), from 0. */
  index?: number;
  /** Unpacks brotli, which .woff2 needs and Chrome and Edge do not offer to scripts. */
  brotli?: (packed: Uint8Array, size: number) => Uint8Array | Promise<Uint8Array>;
}

/**
 * Any font file as a plain .ttf or .otf: a .woff or .woff2 is unpacked, a collection (.ttc)
 * gives its first font or the one asked for.
 */
export async function openFont(file: Uint8Array, options: OpenOptions = {}): Promise<Uint8Array> {
  if (file.length < 12) throw new FontProblem(NOT_A_FONT);
  const kind = new View(file).tag(0);
  try {
    if (kind === 'wOFF') return await fromWoff(new View(file));
    if (kind === 'wOF2') return await fromWoff2(new View(file), options.index ?? 0, options.brotli);
  } catch (err) {
    if (err instanceof RangeError) damaged();
    throw err;
  }
  return guard(() => {
    const tables = readTables(file, options.index ?? 0);
    return kind === 'ttcf' ? packTables(tables) : file;
  });
}

async function fromWoff(v: View): Promise<Uint8Array> {
  const tables: Tables = new Map();
  let total = 0;
  for (let i = 0; i < v.u16(12); i++) {
    const row = 44 + i * 20;
    const [from, packed, size] = [v.u32(row + 4), v.u32(row + 8), v.u32(row + 12)];
    if ((total += size) > MOST) damaged();
    const raw = v.part(from, packed).bytes;
    tables.set(v.tag(row), packed < size ? await unpack(raw, 'deflate', size) : raw);
  }
  return packTables(tables);
}

/** Tags WOFF2 writes as one number. */
const KNOWN = (
  'cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH ' +
  'CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'
)
  .split(' ')
  .map((t) => t.replace('_', ' '));

async function fromWoff2(v: View, index: number, brotli: OpenOptions['brotli']): Promise<Uint8Array> {
  const count = v.u16(12);
  const packed = v.u32(20);
  const r = new Reader(v, 48);
  const rows: { tag: string; from: number; length: number; changed: boolean }[] = [];
  let size = 0;
  for (let i = 0; i < count; i++) {
    const flags = r.u8();
    const known = KNOWN[flags & 0x3f];
    const tag = known ?? r.take(4).tag(0);
    let length = r.base128();
    // The outlines are changed unless they say 3, everything else unless it says 0.
    const changed = tag === 'glyf' || tag === 'loca' ? flags >> 6 !== 3 : flags >> 6 !== 0;
    if (changed) length = r.base128();
    rows.push({ tag, from: size, length, changed });
    size += length;
  }
  let mine = rows;
  if (v.tag(4) === 'ttcf') {
    r.u32();
    const fonts = r.short();
    if (!(index >= 0 && index < fonts)) throw new FontProblem(`This file holds ${fonts} fonts, and there is no number ${index + 1}.`);
    for (let f = 0; f <= index; f++) {
      const n = r.short();
      r.u32();
      mine = Array.from({ length: n }, () => rows[r.short()] ?? damaged());
    }
  }
  const squeezed = v.part(r.at, packed).bytes;
  const own = async (): Promise<Uint8Array> => (brotli as NonNullable<typeof brotli>)(squeezed, size);
  const data = new View(brotli && size <= MOST ? await own().catch(damaged) : await unpack(squeezed, 'brotli', size));
  const tables: Tables = new Map();
  for (const t of mine) if (!t.changed) tables.set(t.tag, data.part(t.from, t.length).bytes);
  const glyf = mine.find((t) => t.tag === 'glyf' && t.changed);
  let left: number[] | null = null;
  if (glyf) {
    const made = plainGlyf(data.part(glyf.from, glyf.length));
    tables.set('glyf', made.glyf).set('loca', made.loca);
    left = made.left;
    const head = (tables.get('head') ?? damaged()).slice();
    new DataView(head.buffer).setInt16(50, 1); // long offsets
    tables.set('head', head);
  }
  const hmtx = mine.find((t) => t.tag === 'hmtx' && t.changed);
  if (hmtx) {
    if (!left) return damaged();
    const from = new Reader(data.part(hmtx.from, hmtx.length));
    const wide = new View(tables.get('hhea') ?? damaged()).u16(34);
    const flags = from.u8();
    const advances = Array.from({ length: wide }, () => from.u16());
    const starts = left.map((x, i) => (flags & (i < wide ? 1 : 2) ? x : from.i16()));
    const out = new Bytes();
    for (const [i, x] of starts.entries()) i < wide ? out.u16(advances[i] as number, x) : out.u16(x);
    tables.set('hmtx', out.done());
  }
  return packTables(tables);
}

/** WOFF2 keeps outlines as streams of like things. Puts them back, without the hinting. */
function plainGlyf(v: View): { glyf: Uint8Array; loca: Uint8Array; left: number[] } {
  const count = v.u16(4);
  let at = 36;
  const stream = (i: number): Reader => {
    const size = v.u32(8 + i * 4);
    at += size;
    return new Reader(v.part(at - size, size));
  };
  const contours = stream(0);
  const sizes = stream(1);
  const flags = stream(2);
  const coords = stream(3);
  const composites = stream(4);
  const boxes = stream(5);
  const hasBox = (i: number): boolean => (boxes.v.u8(i >> 3) & (0x80 >> (i & 7))) !== 0;
  boxes.at = 4 * ((count + 31) >> 5);
  // Which glyphs overlap themselves, when the file says.
  const overlaps = v.u16(2) & 1 ? v.part(at + v.u32(8 + 6 * 4)) : null;
  const glyf = new Bytes();
  const loca = new Bytes();
  const left: number[] = [];
  for (let i = 0; i < count; i++) {
    loca.u32(glyf.length);
    const n = contours.i16();
    const box = hasBox(i) ? [boxes.i16(), boxes.i16(), boxes.i16(), boxes.i16()] : null;
    if (n === 0) {
      left.push(0);
      continue;
    }
    if (n < 0) {
      if (!box) return damaged();
      left.push(box[0] as number);
      glyf.u16(-1, ...box);
      for (let more = true, hinted = false; more; ) {
        const f = composites.u16();
        more = (f & 0x20) !== 0;
        hinted ||= (f & 0x100) !== 0;
        glyf.u16(f & ~0x100).bytes(composites.take(2 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 0x40 ? 4 : f & 0x80 ? 8 : 0)).bytes);
        if (!more && hinted) coords.short();
      }
      glyf.pad(4);
      continue;
    }
    const lengths = Array.from({ length: n }, () => sizes.short());
    let x = 0;
    let y = 0;
    const shape = lengths.map((length) =>
      Array.from({ length }, () => {
        const f = flags.u8();
        const [dx, dy] = step(f & 0x7f, coords);
        return { x: (x += dx), y: (y += dy), on: !(f & 0x80) };
      }),
    );
    coords.short(); // the length of the hinting
    const overlap = overlaps !== null && (overlaps.u8(i >> 3) & (0x80 >> (i & 7))) !== 0;
    const made = record(shape, overlap, box);
    left.push(made.length ? new View(made).i16(2) : 0);
    glyf.bytes(made).pad(4);
  }
  loca.u32(glyf.length);
  return { glyf: glyf.done(), loca: loca.done(), left };
}

/** One move of WOFF2's outlines: the flag says how many bytes it takes and which way it goes. */
function step(f: number, r: Reader): [number, number] {
  const sign = (bit: number, n: number): number => (bit & 1 ? n : -n);
  if (f < 10) return [0, sign(f, ((f & 14) << 7) + r.u8())];
  if (f < 20) return [sign(f, (((f - 10) & 14) << 7) + r.u8()), 0];
  if (f < 84) {
    const b = r.u8();
    return [sign(f, 1 + ((f - 20) & 0x30) + (b >> 4)), sign(f >> 1, 1 + (((f - 20) & 0x0c) << 2) + (b & 0x0f))];
  }
  if (f < 120) {
    const a = r.u8();
    return [sign(f, 1 + (Math.floor((f - 84) / 12) << 8) + a), sign(f >> 1, 1 + ((((f - 84) % 12) >> 2) << 8) + r.u8())];
  }
  if (f < 124) {
    const a = r.u8();
    const b = r.u8();
    return [sign(f, (a << 4) + (b >> 4)), sign(f >> 1, ((b & 0x0f) << 8) + r.u8())];
  }
  const a = r.u16();
  return [sign(f, a), sign(f >> 1, r.u16())];
}

// ------------------------------------------------------------------ shapes

interface Point {
  x: number;
  y: number;
  /** On the curve, or a point that pulls it. */
  on: boolean;
}
type Contour = Point[];
interface Letter {
  advance: number;
  shape: Contour[];
  /** Its parts run over each other, which some systems want to be told. */
  overlap: boolean;
}

/** One glyph record of whole numbers: contours only, packed the way TrueType packs them. */
function record(shape: readonly Contour[], overlap: boolean, box: readonly number[] | null = null): Uint8Array {
  const pts = shape.flat();
  if (!pts.length) return new Uint8Array(0);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const b = new Bytes().u16(shape.length, ...(box ?? [x0, y0, x1, y1]));
  let end = -1;
  for (const c of shape) b.u16((end += c.length));
  b.u16(0); // no hinting
  const xs = new Bytes();
  const ys = new Bytes();
  const flags: number[] = [];
  let last = { x: 0, y: 0 };
  for (const p of pts) {
    let f = p.on ? 1 : 0;
    for (const [d, to, short, same] of [[p.x - last.x, xs, 2, 16], [p.y - last.y, ys, 4, 32]] as const) {
      if (d === 0) f |= same;
      else if (Math.abs(d) < 256) {
        f |= short | (d > 0 ? same : 0);
        to.u8(Math.abs(d));
      } else to.u16(d);
    }
    if (overlap && !flags.length) f |= 0x40;
    flags.push(f);
    last = p;
  }
  for (let i = 0; i < flags.length; ) {
    const f = flags[i] as number;
    let same = 1;
    while (same < 256 && flags[i + same] === f) same++;
    if (same > 2) b.u8(f | 8, same - 1);
    else same === 2 ? b.u8(f, f) : b.u8(f);
    i += same;
  }
  return b.bytes(xs.done()).bytes(ys.done()).pad(2).done();
}

/** Twice the area a contour goes round: below zero when it runs clockwise. */
function area(c: Contour): number {
  let sum = 0;
  let a = c[c.length - 1] as Point;
  for (const b of c) {
    sum += a.x * b.y - b.x * a.y;
    a = b;
  }
  return sum;
}

const backwards = (c: Contour): Contour => [c[0] as Point, ...c.slice(1).reverse()];

/** Outer contours clockwise and holes the other way, as TrueType has them. */
function clockwise(shape: Contour[]): Contour[] {
  const real = shape.filter((c) => c.length > 2);
  return real.reduce((s, c) => s + area(c), 0) > 0 ? real.map(backwards) : real;
}

const move = (shape: readonly Contour[], to: (p: Point) => readonly [number, number]): Contour[] =>
  shape.map((c) =>
    c.map((p) => {
      const [x, y] = to(p);
      return { x, y, on: p.on };
    }),
  );

/** Whole numbers a font file can hold, with points that fall on each other made one. */
function whole(shape: readonly Contour[]): Contour[] {
  const fit = (n: number): number => (Number.isFinite(n) ? Math.max(-16000, Math.min(16000, Math.round(n))) : damaged());
  const out: Contour[] = [];
  for (const c of move(shape, (p) => [fit(p.x), fit(p.y)])) {
    const kept = once(c);
    if (kept.length > 2) out.push(kept);
  }
  return out;
}

const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

/** A contour that does not say a point on the curve twice. */
const once = (c: Contour): Contour =>
  c.filter((p, i) => {
    const next = c[(i + 1) % c.length] as Point;
    return !(p.on && next.on && same(p, next));
  });

/**
 * The same curve with no two points in one place, so every edge has a direction. A point that
 * pulls from where its neighbour stands makes a straight line, and is written as one.
 */
function apart(c: Contour): Contour {
  const out: Contour = [];
  const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });
  for (const [i, p] of c.entries()) {
    const [a, b] = [c[(i + c.length - 1) % c.length] as Point, c[(i + 1) % c.length] as Point];
    if (p.on || (!same(a, p) && !same(p, b))) {
      out.push(p);
      continue;
    }
    if (!a.on) out.push(same(a, p) ? { ...p, on: true } : middle(a, p));
    if (!b.on && !same(p, b)) out.push(middle(p, b));
  }
  return once(out);
}

/** How far a sharp corner may reach past its edges, in edge distances, before it is cut off. */
const REACH = 1.6;

/**
 * A heavier shape: every point moves out along the middle of its two edges, by `sx` and `sy`.
 * A needle-sharp corner is cut flat instead of growing a spike, and a notch never moves further
 * than its edges are long.
 */
function thicker(shape: readonly Contour[], sx: number, sy: number): Contour[] {
  return shape.map((contour) => {
    const c = apart(contour);
    if (c.length < 3) return c;
    const out: Contour = [];
    for (let i = 0; i < c.length; i++) {
      const p = c[i] as Point;
      const a = c[(i + c.length - 1) % c.length] as Point;
      const b = c[(i + 1) % c.length] as Point;
      const la = Math.hypot(p.x - a.x, p.y - a.y);
      const lb = Math.hypot(b.x - p.x, b.y - p.y);
      const [ix, iy, ox, oy] = [(p.x - a.x) / la, (p.y - a.y) / la, (b.x - p.x) / lb, (b.y - p.y) / lb];
      const turn = ix * oy - iy * ox; // below zero: the corner points out
      const d = 1 + ix * ox + iy * oy; // 2 straight on, 0 straight back
      const far = Math.sqrt(Math.max(0, 2 - d) / Math.max(d, 1e-9)); // tan of half the turn
      if (turn <= 0 && far > REACH && p.on) {
        out.push({ x: p.x + (-iy + ix * REACH) * sx, y: p.y + ix * sy + iy * REACH * sy, on: true });
        out.push({ x: p.x + (-oy - ox * REACH) * sx, y: p.y + ox * sy - oy * REACH * sy, on: true });
        continue;
      }
      let k = 1 / Math.max(d, 1e-3);
      if (turn <= 0) k = Math.min(k, (1 + REACH * REACH) / 2);
      else if (Math.max(sx, sy) * turn > Math.min(la, lb) * d) k = Math.min(la, lb) / (Math.max(sx, sy) * turn);
      out.push({ x: p.x - (iy + oy) * k * sx, y: p.y + (ix + ox) * k * sy, on: p.on });
    }
    return out;
  });
}

function reach(shape: readonly Contour[]): [low: number, high: number] {
  let [low, high] = [Infinity, -Infinity];
  for (const c of shape) {
    for (const p of c) {
      low = Math.min(low, p.y);
      high = Math.max(high, p.y);
    }
  }
  return [low, high];
}

// ------------------------------------------------------------------ variable fonts

/** How much a change counts at `v`, when it is whole at `peak` and nothing at the two ends. */
function share(v: number, start: number, peak: number, end: number): number {
  if (peak === 0 || start > peak || peak > end || (start < 0 && end > 0) || v === peak) return 1;
  if (v <= start || v >= end) return 0;
  return v < peak ? (v - start) / (peak - start) : (end - v) / (end - peak);
}

/** The table of changes that advance widths and CFF2 outlines share. */
class Changes {
  private readonly regions: View;

  constructor(private readonly v: View) {
    this.regions = v.part(v.u32(2));
  }

  /** Where set `outer` starts, or null when there is no such set. */
  private set(outer: number): View | null {
    return outer < this.v.u16(6) ? this.v.part(this.v.u32(8 + outer * 4)) : null;
  }

  /** What each region of a set counts for, at a place. */
  shares(outer: number, at: readonly number[] | null): number[] {
    const s = this.set(outer);
    if (!s) return [];
    const axes = this.regions.u16(0);
    return Array.from({ length: s.u16(4) }, (_, i) => {
      const region = 4 + s.u16(6 + i * 2) * axes * 6;
      let k = 1;
      for (let a = 0; a < axes && k; a++) {
        const f = region + a * 6;
        k *= share(at?.[a] ?? 0, this.regions.f2(f), this.regions.f2(f + 2), this.regions.f2(f + 4));
      }
      return k;
    });
  }

  change(outer: number, inner: number, at: readonly number[]): number {
    const s = this.set(outer);
    if (!s || inner >= s.u16(0)) return 0;
    const long = (s.u16(2) & 0x8000) !== 0;
    const words = s.u16(2) & 0x7fff;
    const n = s.u16(4);
    const [big, small] = long ? [4, 2] : [2, 1];
    let p = 6 + n * 2 + inner * (words * big + Math.max(0, n - words) * small);
    let sum = 0;
    for (const [i, k] of this.shares(outer, at).entries()) {
      const wide = i < words;
      sum += k * (wide ? (long ? s.i32(p) : s.i16(p)) : long ? s.i16(p) : s.i8(p));
      p += wide ? big : small;
    }
    return sum;
  }
}

/** How TrueType outlines move along the axes. */
class Moves {
  private readonly shared: number[][];
  private readonly axes: number;

  constructor(private readonly v: View) {
    this.axes = v.u16(4);
    const from = v.u32(8);
    this.shared = Array.from({ length: v.u16(6) }, (_, i) => Array.from({ length: this.axes }, (_a, a) => v.f2(from + (i * this.axes + a) * 2)));
  }

  /** Moves the points of a glyph. `ends` closes its contours; the parts of a composite have none. */
  apply(id: number, pts: Point[], ends: readonly number[], at: readonly number[]): void {
    const { v, axes } = this;
    if (id >= v.u16(12)) return;
    const long = v.u16(14) & 1;
    const [from, to] = long ? [v.u32(20 + id * 4), v.u32(24 + id * 4)] : [v.u16(20 + id * 2) * 2, v.u16(22 + id * 2) * 2];
    if (to <= from) return;
    const g = v.part(v.u32(16) + from, to - from);
    const count = g.u16(0);
    const head = new Reader(g, 4);
    const body = new Reader(g, g.u16(2));
    const common = count & 0x8000 ? points(body) : null;
    const start = pts.map((p) => ({ ...p }));
    for (let i = 0; i < (count & 0xfff); i++) {
      const size = head.u16();
      const which = head.u16();
      const tuple = (): number[] => Array.from({ length: axes }, () => head.f2());
      const peak = which & 0x8000 ? tuple() : (this.shared[which & 0xfff] ?? damaged());
      const range = which & 0x4000 ? [tuple(), tuple()] : [peak.map((p) => Math.min(p, 0)), peak.map((p) => Math.max(p, 0))];
      const r = new Reader(body.take(size));
      const k = peak.reduce((s, p, a) => s * share(at[a] ?? 0, range[0]?.[a] ?? 0, p, range[1]?.[a] ?? 0), 1);
      if (k === 0) continue;
      const some = which & 0x2000 ? points(r) : common;
      const n = some ? some.length : pts.length;
      const d = deltas(r, n * 2);
      const dx = new Float64Array(pts.length);
      const dy = new Float64Array(pts.length);
      const touched = new Uint8Array(pts.length);
      for (let j = 0; j < n; j++) {
        const p = some ? (some[j] as number) : j;
        if (p >= pts.length) continue;
        dx[p] = d[j] as number;
        dy[p] = d[n + j] as number;
        touched[p] = 1;
      }
      if (some) {
        between(dx, touched, start.map((p) => p.x), ends);
        between(dy, touched, start.map((p) => p.y), ends);
      }
      for (const [j, p] of pts.entries()) {
        p.x += k * (dx[j] as number);
        p.y += k * (dy[j] as number);
      }
    }
  }
}

/** A packed list of point numbers; null is every point. */
function points(r: Reader): number[] | null {
  let n = r.u8();
  if (n === 0) return null;
  if (n & 0x80) n = ((n & 0x7f) << 8) | r.u8();
  const out: number[] = [];
  let last = 0;
  while (out.length < n) {
    const c = r.u8();
    for (let i = 0; i <= (c & 0x7f) && out.length < n; i++) out.push((last += c & 0x80 ? r.u16() : r.u8()));
  }
  return out;
}

function deltas(r: Reader, n: number): number[] {
  const out: number[] = [];
  while (out.length < n) {
    const c = r.u8();
    for (let i = 0; i <= (c & 0x3f) && out.length < n; i++) out.push(c & 0x80 ? (c & 0x40 ? r.u32() | 0 : 0) : c & 0x40 ? r.i16() : r.i8());
  }
  return out;
}

/** Points nobody moved go along with their nearest moved neighbours on the contour. */
function between(d: Float64Array, touched: Uint8Array, at: readonly number[], ends: readonly number[]): void {
  let first = 0;
  for (const end of ends) {
    const size = end - first + 1;
    const moved: number[] = [];
    for (let i = first; i <= end; i++) if (touched[i]) moved.push(i);
    for (const [m, a] of moved.entries()) {
      const b = moved[(m + 1) % moved.length] as number;
      const [lo, hi] = (at[a] as number) <= (at[b] as number) ? [a, b] : [b, a];
      const [x0, x1, d0, d1] = [at[lo] as number, at[hi] as number, d[lo] as number, d[hi] as number];
      for (let j = 1; j < size; j++) {
        const i = first + ((a - first + j) % size);
        if (i === b) break;
        const x = at[i] as number;
        if (x0 === x1) d[i] = d0 === d1 ? d0 : 0;
        else d[i] = x <= x0 ? d0 : x >= x1 ? d1 : d0 + ((d1 - d0) * (x - x0)) / (x1 - x0);
      }
    }
    first = end + 1;
  }
}

// ------------------------------------------------------------------ CFF outlines (.otf)

/** A list of byte strings. CFF2 counts them in four bytes, CFF in two. */
class Index {
  readonly count: number;
  readonly end: number;
  private readonly data: number;
  private readonly size: number;

  constructor(private readonly v: View, private readonly at: number, wide: boolean) {
    const head = wide ? 4 : 2;
    this.count = wide ? v.u32(at) : v.u16(at);
    this.at = at + head + 1;
    this.size = this.count ? v.u8(at + head) : 1;
    if (this.size < 1 || this.size > 4) damaged();
    this.data = this.at + (this.count + 1) * this.size - 1;
    this.end = this.count ? this.data + v.uint(this.at + this.count * this.size, this.size) : at + head;
  }

  get(i: number): View {
    if (!(i >= 0 && i < this.count)) damaged();
    const from = this.v.uint(this.at + i * this.size, this.size);
    return this.v.part(this.data + from, this.v.uint(this.at + (i + 1) * this.size, this.size) - from);
  }
}

/** A CFF dictionary: operator to numbers. Two-byte operators are 1200 and up. */
function dictionary(v: View): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const r = new Reader(v);
  let held: number[] = [];
  while (r.at < v.length) {
    const b = r.u8();
    if (b === 28) held.push(r.i16());
    else if (b === 29) held.push(r.u32() | 0);
    else if (b === 30) {
      let text = '';
      for (let end = false; !end; ) {
        const c = r.u8();
        for (const n of [c >> 4, c & 15]) {
          if (n === 15) end = true;
          else if (!end) text += '0123456789.EE -'[n] + (n === 12 ? '-' : '');
        }
      }
      held.push(Number(text) || 0);
    } else if (b >= 32 && b < 247) held.push(b - 139);
    else if (b >= 247 && b < 251) held.push((b - 247) * 256 + r.u8() + 108);
    else if (b >= 251 && b < 255) held.push(-(b - 251) * 256 - r.u8() - 108);
    else {
      out.set(b === 12 ? 1200 + r.u8() : b, held);
      held = [];
    }
  }
  return out;
}

/** The letters an accented letter of the oldest CFF fonts is made of, by their standard codes. */
const STANDARD: readonly (readonly [code: number, end: number, name: number])[] = [
  [32, 126, 1], [161, 175, 96], [177, 180, 111], [182, 189, 115], [191, 191, 123], [193, 200, 124], [202, 203, 132], [205, 208, 134],
  [225, 225, 138], [227, 227, 139], [232, 235, 140], [241, 241, 144], [245, 245, 145], [248, 251, 146],
];

interface Subroutines {
  local: Index | null;
  /** The set of changes blends use, in CFF2. */
  set: number;
}

/** The point of a line nearest to `p`; a line of no length leaves it alone. */
function onto(p: readonly [number, number], x: number, y: number, dx: number, dy: number): readonly [number, number] {
  const size = dx * dx + dy * dy;
  if (!size) return p;
  const t = ((p[0] - x) * dx + (p[1] - y) * dy) / size;
  return [x + dx * t, y + dy * t];
}

class Cff {
  private readonly global: Index;
  private readonly glyphs: Index;
  private readonly fonts: Subroutines[];
  private readonly which: View | null = null;
  private readonly changes: Changes | null = null;
  private readonly names: number;
  /** How far a curve may be from the one it stands for. */
  private readonly near: number;

  constructor(private readonly v: View, private readonly two: boolean, em: number) {
    this.near = (0.1 * em) / 1000;
    let top: Map<number, number[]>;
    if (two) {
      const from = v.u8(2);
      const size = v.u16(3);
      top = dictionary(v.part(from, size));
      this.global = new Index(v, from + size, true);
    } else {
      const names = new Index(v, v.u8(2), false);
      const tops = new Index(v, names.end, false);
      top = dictionary(tops.get(0));
      this.global = new Index(v, new Index(v, tops.end, false).end, false);
      if ((top.get(1206)?.[0] ?? 2) !== 2) throw new FontProblem('This font keeps its letters in a very old form. Use a newer version of it.');
    }
    const at = (op: number): number | null => top.get(op)?.[0] ?? null;
    this.glyphs = new Index(v, at(17) ?? damaged(), two);
    this.names = at(15) ?? 0;
    const store = at(24);
    if (two && store !== null) this.changes = new Changes(v.part(store + 2));
    const list = at(1236);
    if (list === null) this.fonts = [this.subroutines(top)];
    else {
      const fonts = new Index(v, list, two);
      this.fonts = Array.from({ length: fonts.count }, (_, i) => this.subroutines(dictionary(fonts.get(i))));
      const select = at(1237);
      if (select !== null) this.which = v.part(select);
    }
  }

  private subroutines(font: Map<number, number[]>): Subroutines {
    const [size, from] = font.get(18) ?? [];
    if (size === undefined || from === undefined) return { local: null, set: 0 };
    const own = dictionary(this.v.part(from, size));
    const local = own.get(19)?.[0];
    return { local: local ? new Index(this.v, from + local, this.two) : null, set: own.get(22)?.[0] ?? 0 };
  }

  /** The subroutines a glyph uses, in a font made of several. */
  private fontOf(id: number): Subroutines {
    const w = this.which;
    let font = 0;
    if (w) {
      const kind = w.u8(0);
      if (kind === 0) font = w.u8(1 + id);
      else {
        const [head, row, wide] = kind === 3 ? [3, 3, 2] : [5, 6, 4];
        let lo = 0;
        let hi = w.uint(1, wide) - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (w.uint(head + mid * row, wide) <= id) lo = mid;
          else hi = mid - 1;
        }
        font = w.uint(head + lo * row + wide, row - wide);
      }
    }
    return this.fonts[font] ?? damaged();
  }

  /** The glyph of a standard code, for accented letters made of two. */
  private standard(code: number): number {
    const row = STANDARD.find(([from, end]) => code >= from && code <= end);
    if (!row) return damaged();
    const name = row[2] + code - row[0];
    if (this.names <= 2) return name;
    const r = new Reader(this.v, this.names);
    const kind = r.u8();
    for (let id = 1; id < this.glyphs.count; ) {
      const first = r.u16();
      const more = kind === 0 ? 0 : kind === 1 ? r.u8() : r.u16();
      if (name >= first && name <= first + more) return id + name - first;
      id += more + 1;
    }
    return damaged();
  }

  draw(id: number, at: readonly number[] | null, nested = false): Contour[] {
    const { near, two } = this;
    const font = this.fontOf(id);
    const shape: Contour[] = [];
    const s: number[] = [];
    const kept: number[] = [];
    let set = font.set;
    let x = 0;
    let y = 0;
    let hints = 0;
    let steps = 0;
    let begun = two; // before the first operator there may be a width
    const pop = (): number => s.pop() ?? damaged();
    const arg = (i: number): number => s[i] ?? damaged();
    const pen = (px: number, py: number, on: boolean): void => {
      (shape[shape.length - 1] ?? damaged()).push({ x: px, y: py, on });
    };
    const start = (dx: number, dy: number): void => {
      x += dx;
      y += dy;
      shape.push([{ x, y, on: true }]);
    };
    const line = (dx: number, dy: number): void => pen((x += dx), (y += dy), true);
    const curve = (a: number, b: number, c: number, d: number, e: number, f: number): void => {
      const [x0, y0, x1, y1] = [x, y, x + a, y + b];
      const [x2, y2] = [x1 + c, y1 + d];
      x = x2 + e;
      y = y2 + f;
      // One quadratic is off by this much, n of them by n^3 times less.
      const off = Math.hypot(x - 3 * x2 + 3 * x1 - x0, y - 3 * y2 + 3 * y1 - y0) * (Math.sqrt(3) / 36);
      const n = Math.min(24, Math.max(1, Math.ceil(Math.cbrt(off / near)))) || 1;
      const point = (t: number, p0: number, p1: number, p2: number, p3: number): number => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3;
      const slope = (t: number, p0: number, p1: number, p2: number, p3: number): number => (1 - t) ** 2 * (p1 - p0) + 2 * (1 - t) * t * (p2 - p1) + t * t * (p3 - p2);
      for (let i = 0; i < n; i++) {
        const [t, u] = [i / n, (i + 1) / n];
        const middle = (...p: [number, number, number, number]): number => {
          const [from, to] = [point(t, ...p), point(u, ...p)];
          return (from + to) / 2 + ((slope(t, ...p) - slope(u, ...p)) * 3) / (4 * n);
        };
        // At its two ends the curve must leave in the same direction, or a round letter gets a dent.
        let pull = [middle(x0, x1, x2, x), middle(y0, y1, y2, y)] as const;
        if (i === 0) pull = onto(pull, x0, y0, x1 - x0, y1 - y0);
        if (i === n - 1) pull = onto(pull, x, y, x2 - x, y2 - y);
        pen(...pull, false);
        if (i === n - 1) pen(x, y, true);
        else pen(point(u, x0, x1, x2, x), point(u, y0, y1, y2, y), true);
      }
    };
    /** Takes the width off the front when there is one number too many. */
    const width = (extra: boolean): void => {
      if (!begun && extra) s.shift();
      begun = true;
    };
    const run = (code: View, depth: number): boolean => {
      if (depth > 12) damaged();
      const r = new Reader(code);
      while (r.at < code.length) {
        if (++steps > 400_000 || s.length > 600) damaged();
        const op = r.u8();
        if (op >= 32 || op === 28) {
          if (op === 28) s.push(r.i16());
          else if (op < 247) s.push(op - 139);
          else if (op < 251) s.push((op - 247) * 256 + r.u8() + 108);
          else if (op < 255) s.push(-(op - 251) * 256 - r.u8() - 108);
          else s.push((r.u32() | 0) / 65536);
          continue;
        }
        const n = s.length;
        switch (op) {
          case 1: case 3: case 18: case 23: // hints: only their number matters
            width(n % 2 === 1);
            hints += s.length >> 1;
            break;
          case 19: case 20:
            width(n % 2 === 1);
            hints += s.length >> 1;
            r.take((hints + 7) >> 3);
            break;
          case 21:
            width(n > 2);
            start(arg(0), arg(1));
            break;
          case 22:
            width(n > 1);
            start(arg(0), 0);
            break;
          case 4:
            width(n > 1);
            start(0, arg(0));
            break;
          case 5:
            for (let i = 0; i + 2 <= n; i += 2) line(arg(i), arg(i + 1));
            break;
          case 6: case 7:
            for (let i = 0; i < n; i++) (i % 2 === 0) === (op === 6) ? line(arg(i), 0) : line(0, arg(i));
            break;
          case 8: case 24: {
            let i = 0;
            for (; i + 6 <= n; i += 6) curve(arg(i), arg(i + 1), arg(i + 2), arg(i + 3), arg(i + 4), arg(i + 5));
            if (op === 24) line(arg(i), arg(i + 1));
            break;
          }
          case 25: {
            let i = 0;
            for (; i + 8 <= n; i += 2) line(arg(i), arg(i + 1));
            curve(arg(i), arg(i + 1), arg(i + 2), arg(i + 3), arg(i + 4), arg(i + 5));
            break;
          }
          case 26: case 27: {
            let i = n % 4 ? 1 : 0;
            let side = i ? arg(0) : 0;
            for (; i + 4 <= n; i += 4) {
              if (op === 26) curve(side, arg(i), arg(i + 1), arg(i + 2), 0, arg(i + 3));
              else curve(arg(i), side, arg(i + 1), arg(i + 2), arg(i + 3), 0);
              side = 0;
            }
            break;
          }
          case 30: case 31: {
            let across = op === 31;
            for (let i = 0; i + 4 <= n; i += 4) {
              const last = n - i === 5 ? arg(i + 4) : 0;
              if (across) curve(arg(i), 0, arg(i + 1), arg(i + 2), last, arg(i + 3));
              else curve(0, arg(i), arg(i + 1), arg(i + 2), arg(i + 3), last);
              across = !across;
            }
            break;
          }
          case 10: case 29: {
            const list = op === 10 ? font.local : this.global;
            if (!list) return damaged();
            const bias = list.count < 1240 ? 107 : list.count < 33900 ? 1131 : 32768;
            if (run(list.get(pop() + bias), depth + 1)) return true;
            continue;
          }
          case 11:
            return false;
          case 14: {
            width(n === 1 || n === 5);
            if (s.length >= 4 && !nested) {
              const [dx, dy, base, accent] = s.slice(-4) as [number, number, number, number];
              shape.push(...this.draw(this.standard(base), at, true));
              shape.push(...move(this.draw(this.standard(accent), at, true), (p) => [p.x + dx, p.y + dy]));
            }
            return true;
          }
          case 15:
            set = pop();
            break;
          case 16: {
            const shares = this.changes?.shares(set, at) ?? [];
            const many = pop();
            const from = s.length - many * (shares.length + 1);
            if (!(many >= 0 && from >= 0)) damaged();
            for (let i = 0; i < many; i++) s[from + i] = shares.reduce((sum, k, j) => sum + k * arg(from + many + i * shares.length + j), arg(from + i));
            s.length = from + many;
            continue;
          }
          case 12: {
            const sub = r.u8();
            if (sub >= 34 && sub <= 37) {
              if (sub === 34) {
                curve(arg(0), 0, arg(1), arg(2), arg(3), 0);
                curve(arg(4), 0, arg(5), -arg(2), arg(6), 0);
              } else if (sub === 36) {
                curve(arg(0), arg(1), arg(2), arg(3), arg(4), 0);
                curve(arg(5), 0, arg(6), arg(7), arg(8), -(arg(1) + arg(3) + arg(7)));
              } else {
                const dx = arg(0) + arg(2) + arg(4) + arg(6) + arg(8);
                const dy = arg(1) + arg(3) + arg(5) + arg(7) + arg(9);
                const flat = Math.abs(dx) > Math.abs(dy);
                curve(arg(0), arg(1), arg(2), arg(3), arg(4), arg(5));
                if (sub === 35) curve(arg(6), arg(7), arg(8), arg(9), arg(10), arg(11));
                else curve(arg(6), arg(7), arg(8), arg(9), flat ? arg(10) : -dx, flat ? -dy : arg(10));
              }
              break;
            }
            sums(sub, s, pop, kept);
            continue;
          }
          default:
            break;
        }
        s.length = 0;
      }
      return false;
    };
    run(this.glyphs.get(id), 0);
    return shape.map(apart).map(looser);
  }
}

/** The sums a CFF outline may do as it draws. */
function sums(op: number, s: number[], pop: () => number, kept: number[]): void {
  const two = (f: (a: number, b: number) => number): void => {
    const b = pop();
    s.push(f(pop(), b));
  };
  switch (op) {
    case 3: return two((a, b) => (a && b ? 1 : 0));
    case 4: return two((a, b) => (a || b ? 1 : 0));
    case 5: return void s.push(pop() ? 0 : 1);
    case 9: return void s.push(Math.abs(pop()));
    case 10: return two((a, b) => a + b);
    case 11: return two((a, b) => a - b);
    case 12: return two((a, b) => (b ? a / b : 0));
    case 14: return void s.push(-pop());
    case 15: return two((a, b) => (a === b ? 1 : 0));
    case 18: return void pop();
    case 20: {
      const i = pop();
      kept[Math.max(0, Math.min(31, i | 0))] = pop();
      return;
    }
    case 21: return void s.push(kept[pop() | 0] ?? 0);
    case 22: {
      const [b, a, no] = [pop(), pop(), pop()];
      const yes = pop();
      return void s.push(a <= b ? yes : no);
    }
    case 23: return void s.push(0.5); // a random number: the same one, so a font is always the same
    case 24: return two((a, b) => a * b);
    case 26: return void s.push(Math.sqrt(Math.max(0, pop())));
    case 27: {
      const a = pop();
      return void s.push(a, a);
    }
    case 28: {
      const b = pop();
      const a = pop();
      return void s.push(b, a);
    }
    case 29: {
      const i = Math.max(0, pop() | 0);
      return void s.push(s[s.length - 1 - i] ?? damaged());
    }
    case 30: {
      const by = pop() | 0;
      const n = pop() | 0;
      if (n < 1 || n > s.length) return void damaged();
      const part = s.splice(s.length - n);
      const turn = ((by % n) + n) % n;
      return void s.push(...part.slice(n - turn), ...part.slice(0, n - turn));
    }
    default:
      return;
  }
}

/**
 * A point halfway between two that pull says nothing: TrueType puts it there by itself. Halfway
 * is measured on whole numbers, so leaving it out is no worse than rounding it.
 */
function looser(c: Contour): Contour {
  const halfway = (a: number, p: number, b: number): boolean => Math.abs(Math.round(a) + Math.round(b) - 2 * p) <= 1;
  return c.filter((p, i) => {
    if (!p.on || i === 0) return true;
    const [a, b] = [c[i - 1] as Point, c[(i + 1) % c.length] as Point];
    return a.on || b.on || !halfway(a.x, p.x, b.x) || !halfway(a.y, p.y, b.y);
  });
}

// ------------------------------------------------------------------ characters

/** The upper half of the old Mac character set, which old tables count in. */
const MAC =
  'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»…\u00a0ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ\uf8ffÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ';

/** Finds a character's glyph: 0 when the font has none. */
function characters(v: View): { glyph: (c: number) => number; symbol: boolean } {
  let best = { rank: 0, at: 0, kind: '' };
  for (let i = 0; i < v.u16(2); i++) {
    const row = 4 + i * 8;
    const [platform, encoding, at] = [v.u16(row), v.u16(row + 2), v.u32(row + 4)];
    if (![0, 4, 6, 10, 12].includes(v.u16(at))) continue;
    const kind = platform === 3 ? (encoding === 0 ? 'symbol' : encoding === 1 || encoding === 10 ? 'plain' : '') : platform === 0 ? 'plain' : platform === 1 && encoding === 0 ? 'mac' : '';
    const rank = kind === 'plain' ? (v.u16(at) >= 10 ? 4 : 3) : kind === 'symbol' ? 2 : kind === 'mac' ? 1 : 0;
    if (rank > best.rank) best = { rank, at, kind };
  }
  if (!best.rank) throw new FontProblem('This font does not say which letters it holds, so it cannot be used.');
  const t = v.part(best.at);
  const format = t.u16(0);
  const find = (c: number): number => {
    if (format === 0) return c < 256 ? t.u8(6 + c) : 0;
    if (format === 6) return c >= t.u16(6) && c < t.u16(6) + t.u16(8) ? t.u16(10 + (c - t.u16(6)) * 2) : 0;
    if (format === 10) return c >= t.u32(12) && c < t.u32(12) + t.u32(16) ? t.u16(20 + (c - t.u32(12)) * 2) : 0;
    if (format === 12) {
      let lo = 0;
      let hi = t.u32(12) - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        const row = 16 + mid * 12;
        if (c < t.u32(row)) hi = mid - 1;
        else if (c > t.u32(row + 4)) lo = mid + 1;
        else return t.u32(row + 8) + c - t.u32(row);
      }
      return 0;
    }
    const n = t.u16(6); // twice the segments, which is also the size of a column
    for (let i = 0; i < n; i += 2) {
      if (c > t.u16(14 + i)) continue;
      const first = t.u16(16 + n + i);
      if (c < first) return 0;
      const by = t.u16(16 + 2 * n + i);
      const list = 16 + 3 * n + i;
      if (t.u16(list) === 0) return (c + by) & 0xffff;
      const g = t.u16(list + t.u16(list) + (c - first) * 2);
      return g && (g + by) & 0xffff;
    }
    return 0;
  };
  const mac = new Map([...MAC].map((c, i) => [c.codePointAt(0) as number, 128 + i]));
  if (best.kind === 'mac') return { glyph: (c) => find(c < 128 ? c : (mac.get(c) ?? 0xffff)), symbol: false };
  if (best.kind === 'symbol') return { glyph: (c) => find(c) || (c < 256 ? find(0xf000 + c) : 0), symbol: true };
  return { glyph: find, symbol: false };
}

const span = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const codes = (text: string): number[] => [...text].map((c) => c.codePointAt(0) as number);

const ASCII = span(0x20, 0x7e);
const CAPITALS = span(0x41, 0x5a);
const SMALL = span(0x61, 0x7a);
/** What a font is asked for, most wanted first: a font with more than fits loses the end. */
const WANTED = [
  ...span(0xa0, 0x17f),
  ...span(0x2010, 0x2027),
  ...span(0x2030, 0x203a),
  ...codes('€₤₦₩₪₫₱₴₸₹₺₽₿№™Ω'),
  ...codes('←↑→↓↔↕⇐⇒⇔−×≈≠≤≥∞±√∑∏∫∂∆∈∉∩∪∧∨¬∀∃∅⋅☐☑☒✓✔✗✘'),
  ...span(0x384, 0x3ce),
  ...span(0x400, 0x45f),
  ...span(0x490, 0x491),
  ...span(0x2500, 0x259f),
  ...span(0x25a0, 0x25ff),
  ...codes('\u2002\u2003\u2009\u200a\u202f'),
  ...span(0x20a0, 0x20c0),
  ...span(0x2150, 0x215e),
  ...span(0x2070, 0x208e),
  ...span(0x2190, 0x21ff),
  ...span(0x370, 0x3ff),
  ...span(0x460, 0x4ff),
  ...span(0x2200, 0x22ff),
];

// ------------------------------------------------------------------ one font file

interface Axis {
  tag: string;
  min: number;
  usual: number;
  max: number;
}

/** A place on a font's axes, -1 to 1 on each; null is the font as it stands. */
type Place = number[] | null;

/** Parts a glyph may be made of, all the way down. */
const MOST_PARTS = 600;

class Face {
  readonly em: number;
  readonly count: number;
  readonly facts: FontFacts;
  readonly glyph: (c: number) => number;
  private readonly axes: Axis[];
  private readonly tables: Tables;
  private readonly hmtx: View;
  private readonly wide: number;
  private readonly outlines: { glyf: View; loca: View; long: boolean } | null = null;
  private readonly cff: Cff | null = null;
  private readonly moves: Moves | null = null;
  private readonly widths: { changes: Changes; map: View | null } | null = null;

  constructor(file: Uint8Array) {
    const tables = (this.tables = readTables(file));
    const head = this.need('head');
    this.em = head.u16(18);
    if (this.em < 16 || this.em > 16384) damaged();
    this.count = this.need('maxp').u16(4);
    this.hmtx = this.need('hmtx');
    this.wide = this.need('hhea').u16(34);
    if (!this.wide) damaged();
    this.facts = facts(tables);
    const map = characters(this.need('cmap'));
    const os2 = this.may('OS/2');
    if (map.symbol && os2 && os2.length > 32 && os2.u8(32) === 5) throw new FontProblem('This font holds pictures, not letters.');
    this.glyph = (c) => {
      const g = map.glyph(c);
      return g < this.count ? g : 0;
    };
    const fvar = this.may('fvar');
    this.axes = fvar ? axesOf(fvar) : [];
    const [glyf, cff, cff2, gvar, hvar] = [this.may('glyf'), this.may('CFF '), this.may('CFF2'), this.may('gvar'), this.may('HVAR')];
    if (glyf) this.outlines = { glyf, loca: this.need('loca'), long: head.i16(50) !== 0 };
    else if (cff2) this.cff = new Cff(cff2, true, this.em);
    else if (cff) this.cff = new Cff(cff, false, this.em);
    else throw new FontProblem('This font is made of pictures, not outlines, so it cannot be coloured.');
    if (this.axes.length && gvar) this.moves = new Moves(gvar);
    if (this.axes.length && hvar) this.widths = { changes: new Changes(hvar.part(hvar.u32(4))), map: hvar.u32(8) ? hvar.part(hvar.u32(8)) : null };
  }

  need(tag: string): View {
    return new View(this.tables.get(tag) ?? damaged());
  }

  may(tag: string): View | null {
    const t = this.tables.get(tag);
    return t ? new View(t) : null;
  }

  axis(tag: string): Axis | null {
    return this.axes.find((a) => a.tag === tag) ?? null;
  }

  /** The place where the named axes have these values and the others are as usual. */
  place(values: Record<string, number>): Place {
    const at = this.axes.map((a) => {
      const v = Math.max(a.min, Math.min(a.max, values[a.tag] ?? a.usual));
      return v < a.usual ? (v - a.usual) / (a.usual - a.min) : v > a.usual ? (v - a.usual) / (a.max - a.usual) : 0;
    });
    const avar = this.may('avar');
    if (avar) {
      const r = new Reader(avar, 8);
      for (let a = 0; a < Math.min(at.length, avar.u16(6)); a++) {
        const pairs = Array.from({ length: r.u16() }, () => [r.f2(), r.f2()] as const);
        const v = at[a] as number;
        const i = pairs.findIndex((p) => p[0] >= v);
        const [hi, lo] = [pairs[i], pairs[i - 1]];
        if (hi && hi[0] === v) at[a] = hi[1];
        else if (hi && lo) at[a] = lo[1] + ((hi[1] - lo[1]) * (v - lo[0])) / (hi[0] - lo[0]);
      }
    }
    const fine = at.map((v) => Math.round(v * 0x4000) / 0x4000);
    return fine.some((v) => v !== 0) ? fine : null;
  }

  letter(id: number, at: Place): Letter {
    if (this.cff) return { advance: this.advance(id, at) ?? 0, shape: clockwise(this.cff.draw(id, at)), overlap: at !== null };
    const g = this.raw(id, at, 0, { left: MOST_PARTS });
    let first = 0;
    const shape = g.ends.map((end) => {
      const c = g.points.slice(first, end + 1).map((p) => ({ x: p.x - g.start, y: p.y, on: p.on }));
      first = end + 1;
      return c;
    });
    return { advance: this.advance(id, at) ?? g.stop - g.start, shape: clockwise(shape), overlap: g.overlap || this.axes.length > 0 };
  }

  /** The advance width, or null when only the outline knows it. */
  private advance(id: number, at: Place): number | null {
    const usual = this.hmtx.u16(Math.min(id, this.wide - 1) * 4);
    if (!at) return usual;
    if (!this.widths) return this.moves ? null : usual;
    const { changes, map } = this.widths;
    let [outer, inner] = [0, id];
    if (map) {
      const wide = map.u8(0) === 1;
      const n = wide ? map.u32(2) : map.u16(2);
      if (n) {
        const size = ((map.u8(1) >> 4) & 3) + 1;
        const bits = 2 ** ((map.u8(1) & 15) + 1);
        const entry = map.uint((wide ? 6 : 4) + Math.min(id, n - 1) * size, size);
        outer = Math.floor(entry / bits);
        inner = entry % bits;
      }
    }
    return usual + changes.change(outer, inner, at);
  }

  /**
   * A TrueType glyph as its points, the parts of a composite put in their places. `start` and
   * `stop` are where the pen stands before and after it: the glyph's own first and last x.
   */
  private raw(id: number, at: Place, depth: number, parts: { left: number }): { points: Point[]; ends: number[]; start: number; stop: number; overlap: boolean } {
    if (depth > 8 || --parts.left < 0 || id >= this.count) damaged();
    const { glyf, loca, long } = this.outlines ?? damaged();
    const [from, to] = long ? [loca.u32(id * 4), loca.u32(id * 4 + 4)] : [loca.u16(id * 2) * 2, loca.u16(id * 2 + 2) * 2];
    const r = new Reader(glyf.part(from, to - from));
    const count = r.v.length ? r.i16() : 0;
    const xMin = count ? r.i16() : 0;
    r.at = 10;
    const usual = this.hmtx.u16(Math.min(id, this.wide - 1) * 4);
    const side = !count ? 0 : id < this.wide ? this.hmtx.i16(id * 4 + 2) : this.hmtx.length >= this.wide * 4 + (id - this.wide + 1) * 2 ? this.hmtx.i16(this.wide * 4 + (id - this.wide) * 2) : xMin;
    const phantoms: Point[] = [xMin - side, xMin - side + usual, 0, 0].map((x) => ({ x, y: 0, on: true }));
    const moved = (pts: Point[], ends: readonly number[]): void => {
      if (at && this.moves) this.moves.apply(id, pts, ends, at);
    };

    if (count >= 0) {
      const ends = Array.from({ length: count }, () => r.u16());
      if (ends.some((e, i) => i > 0 && e < (ends[i - 1] as number))) damaged();
      const n = count ? (ends[count - 1] as number) + 1 : 0;
      if (count) r.take(r.u16());
      const flags: number[] = [];
      while (flags.length < n) {
        const f = r.u8();
        for (let again = f & 8 ? r.u8() : 0; again >= 0 && flags.length < n; again--) flags.push(f);
      }
      const line = (short: number, same: number): number[] => {
        let last = 0;
        return flags.map((f) => (last += f & short ? (f & same ? r.u8() : -r.u8()) : f & same ? 0 : r.i16()));
      };
      const xs = line(2, 16);
      const ys = line(4, 32);
      const points = [...flags.map((f, i) => ({ x: xs[i] as number, y: ys[i] as number, on: (f & 1) === 1 })), ...phantoms];
      moved(points, ends);
      const [start, stop] = points.splice(n) as [Point, Point];
      return { points, ends, start: start.x, stop: stop.x, overlap: ((flags[0] ?? 0) & 0x40) !== 0 };
    }

    const list: { flags: number; id: number; a: number; b: number; m: [number, number, number, number] }[] = [];
    for (let more = true; more; ) {
      const flags = r.u16();
      const part = r.u16();
      const next = flags & 2 ? (flags & 1 ? r.i16 : r.i8) : flags & 1 ? r.u16 : r.u8;
      const [a, b] = [next(), next()];
      let m: [number, number, number, number] = [1, 0, 0, 1];
      if (flags & 8) m[0] = m[3] = r.f2();
      else if (flags & 0x40) m = [r.f2(), 0, 0, r.f2()];
      else if (flags & 0x80) m = [r.f2(), r.f2(), r.f2(), r.f2()];
      list.push({ flags, id: part, a, b, m });
      if (list.length > MOST_PARTS) damaged();
      more = (flags & 0x20) !== 0;
    }
    const places: Point[] = [...list.map((p) => (p.flags & 2 ? { x: p.a, y: p.b, on: true } : { x: 0, y: 0, on: true })), ...phantoms];
    moved(places, []);
    let [start, stop] = places.slice(list.length, list.length + 2).map((p) => p.x) as [number, number];
    const points: Point[] = [];
    const ends: number[] = [];
    let overlap = false;
    for (const [i, p] of list.entries()) {
      const g = this.raw(p.id, at, depth + 1, parts);
      const [xx, xy, yx, yy] = p.m;
      const turn = (x: number, y: number): [number, number] => [x * xx + y * yx, x * xy + y * yy];
      let own: Point[] = g.points.map((q) => {
        const [x, y] = turn(q.x, q.y);
        return { x, y, on: q.on };
      });
      let [dx, dy] = [(places[i] as Point).x, (places[i] as Point).y];
      if (!(p.flags & 2)) {
        // Placed by laying one of its points on a point already there.
        const [there, here] = [points[p.a], own[p.b]];
        if (there && here) [dx, dy] = [there.x - here.x, there.y - here.y];
      } else if ((p.flags & 0x1800) === 0x0800) [dx, dy] = turn(dx, dy);
      own = own.map((q) => ({ x: q.x + dx, y: q.y + dy, on: q.on }));
      let first = 0;
      const base = points.length;
      for (const end of g.ends) {
        const c = own.slice(first, end + 1);
        // A mirrored part would run the wrong way round and cut a hole where it overlaps.
        points.push(...(xx * yy - xy * yx < 0 && c.length ? backwards(c) : c));
        ends.push(base + end);
        first = end + 1;
      }
      if (points.length > 0xffff) damaged();
      if (p.flags & 0x200) [start, stop] = [g.start, g.stop];
      overlap ||= g.overlap || (p.flags & 0x400) !== 0;
    }
    return { points, ends, start, stop, overlap };
  }
}

function axesOf(fvar: View): Axis[] {
  const [from, n, size] = [fvar.u16(4), fvar.u16(8), fvar.u16(10)];
  return Array.from({ length: n }, (_, i) => {
    const at = from + i * size;
    const usual = fvar.i32(at + 8) / 65536;
    return { tag: fvar.tag(at), min: Math.min(usual, fvar.i32(at + 4) / 65536), usual, max: Math.max(usual, fvar.i32(at + 12) / 65536) };
  });
}

// ------------------------------------------------------------------ what the font says

/** What a font file says about itself. Takes what `openFont` gives. */
export function readFacts(file: Uint8Array): FontFacts {
  return guard(() => facts(readTables(file)));
}

function facts(tables: Tables): FontFacts {
  const [name, os2, head] = [tables.get('name'), tables.get('OS/2'), tables.get('head')].map((t) => (t ? new View(t) : null));
  const say = names(name ?? null);
  const mac = head ? head.u16(44) : 0;
  const has = os2 && os2.length >= 64 ? os2 : null;
  let weight = has?.u16(4) || (mac & 1 ? 700 : 400);
  if (weight < 10) weight *= 100; // some old fonts count from 1 to 9
  const rights = has?.u16(8) ?? 0;
  return {
    family: say(16) || say(1) || 'Unnamed font',
    style: say(17) || say(2) || 'Regular',
    weight,
    italic: (((has?.u16(62) ?? 0) & 1) | (mac & 2)) !== 0,
    variable: tables.has('fvar'),
    copyright: say(0),
    licence: say(13),
    licenceUrl: say(14),
    // 2: not without the maker's leave (a softer level beside it wins); 0x100: only whole; 0x200: only its bitmaps.
    mayChange: !((rights & 2 && !(rights & 0xc)) || rights & 0x300),
  };
}

/** The strings of the name table, English first. */
function names(v: View | null): (id: number) => string {
  const best = new Map<number, { rank: number; text: string }>();
  if (v && v.length >= 6) {
    const text = v.u16(4);
    for (let i = 0; i < v.u16(2); i++) {
      const row = 6 + i * 12;
      const [platform, , language, id, length, from] = [0, 2, 4, 6, 8, 10].map((o) => v.u16(row + o)) as [number, number, number, number, number, number];
      const wide = platform === 3 || platform === 0;
      const rank = platform === 3 ? (language === 0x409 ? 5 : (language & 0x3ff) === 9 ? 4 : 1) : platform === 0 ? 3 : platform === 1 && language === 0 ? 2 : 0;
      if (rank <= (best.get(id)?.rank ?? 0) || text + from + length > v.length) continue;
      const b = v.part(text + from, length);
      let s = '';
      if (wide) for (let k = 0; k + 1 < length; k += 2) s += String.fromCharCode(b.u16(k));
      else for (const c of b.bytes) s += c < 128 ? String.fromCharCode(c) : (MAC[c - 128] ?? '');
      s = s.replace(/\0/g, '').trim();
      if (s) best.set(id, { rank, text: s });
    }
  }
  return (id) => best.get(id)?.text ?? '';
}

// ------------------------------------------------------------------ the four cuts

/** Where a cut's letters come from, and what is done to them. */
interface Cut {
  face: Face;
  at: Place;
  /** Made heavier here, because the font has no bold. */
  thick: boolean;
  /** Leaned over here, because the font has no italic. */
  lean: boolean;
}

/** What a made bold adds: to a stem in all, to a flat stroke in all, and to the advance. In ems. */
const GAIN = { stem: 0.034, flat: 0.02, advance: 0.02 } as const;
/** How far a made italic leans: 10 degrees. */
const LEAN = Math.tan((10 * Math.PI) / 180);

/**
 * The outlines to build on, from font files as `openFont` gives them. A bold, an italic and a
 * bold italic that are not given come from the font's own axes, or are made from the regular.
 */
export function fontBase(files: FontFiles, options: { sample?: string; maxChars?: number } = {}): Base {
  return guard(() => makeBase(files, options));
}

function makeBase(files: FontFiles, options: { sample?: string; maxChars?: number }): Base {
  const regular = new Face(files.regular);
  const cuts = cutsOf(files, regular);

  // ---------------------------------------------------------------- which characters
  const has = (c: number): boolean => regular.glyph(c) !== 0;
  if (!CAPITALS.every(has) && !SMALL.every(has)) throw new FontProblem('This font has no Latin letters (A to Z), which rules are written in.');
  /** The character whose shape stands for `c`: a font of capitals only has them for both. */
  const shown = (c: number): number => {
    if (has(c)) return c;
    const other = SMALL.includes(c) ? c - 32 : CAPITALS.includes(c) ? c + 32 : c === 0xa0 ? 0x20 : c;
    return other;
  };
  const most = Math.max(ASCII.length, Math.min(options.maxChars ?? 900, 20000));
  const asked = codes(options.sample ?? '').filter((c) => c >= 0xa0 && !(c >= 0xd800 && c < 0xe000));
  const chosen = new Set(ASCII.filter((c) => c === 0x20 || has(shown(c))));
  for (const c of [...asked, ...WANTED]) {
    if (chosen.size >= most) break;
    if (has(shown(c)) || c === 0xa0) chosen.add(c);
  }
  const chars = [...chosen].sort((a, b) => a - b);

  // ---------------------------------------------------------------- their shapes
  // An unusual size of em is made 1000: the marks drawn beside the letters count on whole numbers.
  const em = regular.em < 500 || regular.em > 2048 ? 1000 : regular.em;
  const scale = em / regular.em;
  const advanceOf = (c: number): number => Math.round(regular.letter(regular.glyph(shown(c)), cuts[0].at).advance * scale);
  const letters = [...CAPITALS, ...SMALL].map(advanceOf);
  const mono = letters.every((a) => a === letters[0]);
  const heightOf = (c: number): number => {
    const { shape } = regular.letter(regular.glyph(shown(c)), cuts[0].at);
    return shape.length ? reach(shape)[1] * scale : 0;
  };

  // ---------------------------------------------------------------- its lines
  const os2 = regular.may('OS/2');
  const said = (at: number, length: number): number => (os2 && os2.length >= length ? os2.i16(at) * scale : 0);
  const hhea = regular.need('hhea');
  const typo = os2 !== null && os2.length >= 78 && (os2.u16(62) & 0x80) !== 0; // the maker prefers these
  let [ascent, descent, gap] = typo ? [said(68, 78), said(70, 78), said(72, 78)] : [hhea.i16(4) * scale, hhea.i16(6) * scale, hhea.i16(8) * scale];
  if (ascent <= 0) [ascent, descent, gap] = [said(74, 78) || 0.8 * em, -said(76, 78) || -0.2 * em, 0];
  // The space between lines is shared out above and below, as a page does.
  ascent += Math.max(0, gap) / 2;
  descent = -Math.abs(descent) - Math.max(0, gap) / 2;
  const newer = os2 !== null && os2.length >= 90 && os2.u16(0) >= 2;
  const usual = cuts[0].at === null; // elsewhere on the axes the heights may differ
  const xHeight = (usual && newer && said(86, 90)) || heightOf(0x78) || 0.5 * em;
  const capHeight = (usual && newer && said(88, 90)) || heightOf(0x48) || 0.7 * em;
  const post = regular.may('post');
  const line = post && post.length >= 12 ? [post.i16(8) * scale, post.i16(10) * scale] : [0, 0];
  const underlineThickness = (line[1] as number) > 0 ? (line[1] as number) : 0.05 * em;
  const underlineY = (line[0] as number) < 0 ? (line[0] as number) : -0.1 * em;

  /** One letter of one cut, in this em. */
  const drawn = (cut: Cut, c: number): Letter => {
    const from = shown(c);
    let { face, at, thick, lean } = cut;
    let id = face.glyph(from);
    if (!id && face !== regular) {
      // A bold or italic file often holds fewer characters: the rest are made from the regular.
      const n = cuts.indexOf(cut);
      [face, at, thick, lean] = [regular, cuts[0].at, n % 2 === 1, n > 1 && !regular.facts.italic];
      id = regular.glyph(from);
    }
    if (!id) return { advance: mono ? (letters[0] as number) : Math.round(em / 4), shape: [], overlap: false }; // a font without a space
    const g = face.letter(id, at);
    const k = em / face.em;
    let advance = g.advance * k;
    let shape = move(g.shape, (p) => [p.x * k, p.y * k]);
    if (thick && shape.length) {
      const less = face.facts.weight >= 600 ? 0.5 : 1; // already heavy: its holes would close
      const [low, high] = reach(shape);
      const flat = (GAIN.flat * em * less) / 2;
      const wider = mono || !advance ? 0 : GAIN.advance * em * less;
      shape = thicker(shape, (GAIN.stem * em * less) / 2, flat);
      // Letters keep their height, so a bold word stands on the line and no taller than its
      // neighbours. A dash is only as high as its stroke, and that is what should grow.
      const [y0, k1] = high - low > 0.35 * em ? [low - flat, (high - low) / (high - low + 2 * flat)] : [low, 1];
      shape = move(shape, (p) => [p.x + wider / 2, low + (p.y - y0) * k1]);
      advance += wider;
    }
    if (lean) shape = move(shape, (p) => [p.x + (p.y - xHeight / 2) * LEAN, p.y]);
    return { advance, shape, overlap: g.overlap };
  };

  const round = Math.round;
  return {
    unitsPerEm: em,
    ascent: round(ascent),
    descent: round(descent),
    underlineY: round(underlineY),
    underlineThickness: round(underlineThickness),
    strikeY: round(said(28, 64) > 0 ? said(28, 64) : xHeight * 0.6),
    xHeight: round(xHeight),
    capHeight: round(capHeight),
    mono,
    chars,
    cuts: cuts.map((cut) =>
      chars.map((c) => {
        const g = drawn(cut, c);
        return { advance: Math.max(0, Math.min(0xffff, round(g.advance))), data: record(whole(g.shape), g.overlap) };
      }),
    ),
  };
}

function cutsOf(files: FontFiles, regular: Face): [Cut, Cut, Cut, Cut] {
  const canBold = (f: Face): boolean => (f.axis('wght')?.max ?? 0) >= 600;
  /** The slant axis leans forward below zero. */
  const canLean = (f: Face): boolean => (f.axis('slnt')?.min ?? 0) < -4 || (f.axis('ital')?.max ?? 0) > 0;
  const at = (f: Face, wght: number, italic: boolean): Place => f.place(italic ? { wght, slnt: -10, ital: 1 } : { wght });
  const cut = (face: Face, wght: number, italic: boolean, thick = false, lean = false): Cut => ({ face, at: at(face, wght, italic), thick, lean });
  const [bold, italic, both] = [files.bold, files.italic, files.boldItalic].map((f) => (f ? new Face(f) : null));

  const leaning = regular.facts.italic; // the file given is an italic: leaning it more helps nobody
  const plain = cut(regular, 400, false);
  const heavy = bold ? cut(bold, 700, false) : canBold(regular) ? cut(regular, 700, false) : { ...plain, thick: true };
  const slanted = italic ? cut(italic, 400, true) : canLean(regular) ? cut(regular, 400, true) : { ...plain, lean: !leaning };
  let last: Cut;
  if (both) last = cut(both, 700, true);
  else if (italic) last = canBold(italic) ? cut(italic, 700, true) : { ...slanted, thick: true };
  else if (!bold && canLean(regular)) last = canBold(regular) ? cut(regular, 700, true) : { ...slanted, thick: true };
  else last = { ...heavy, lean: !(bold ?? regular).facts.italic };
  return [plain, heavy, slanted, last];
}
