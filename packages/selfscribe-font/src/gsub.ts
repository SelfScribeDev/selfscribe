// Writes an OpenType GSUB table: single, multiple, chained-context and reverse-chained
// substitutions. Subtables sit behind 32-bit extensions so the table can be large, all but the
// reverse chains: Windows' own text (DirectWrite, so Notepad and Office) misreads those behind an
// extension. They are written straight after their lookups and share one set of coverages, which
// keeps them within the 16 bits they have. Equal coverages and subtables are written once.

import { Bytes } from './bytes.js';

/** Glyph ids that may stand at one position. */
export type Glyphs = readonly number[];

/** One subtable. Contexts are listed as read: `before` nearest first, `after` nearest first. */
export type Subtable =
  | { kind: 'single'; map: ReadonlyMap<number, number> }
  | { kind: 'multiple'; map: ReadonlyMap<number, readonly number[]> }
  | { kind: 'chain'; before: Glyphs[]; input: Glyphs[]; after: Glyphs[]; apply: { at: number; lookup: number }[] }
  | { kind: 'reverse'; before: Glyphs[]; after: Glyphs[]; map: ReadonlyMap<number, number> };

export interface Lookup {
  type: 1 | 2 | 6 | 8;
  subtables: Subtable[];
}

const sorted = (g: Iterable<number>): number[] => [...new Set(g)].sort((a, b) => a - b);

function coverage(glyphs: Glyphs): Uint8Array {
  const g = sorted(glyphs);
  const ranges: [number, number][] = [];
  for (const id of g) {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === id - 1) last[1] = id;
    else ranges.push([id, id]);
  }
  const b = new Bytes();
  if (ranges.length * 6 < g.length * 2) {
    b.u16(2, ranges.length);
    let index = 0;
    for (const [from, to] of ranges) {
      b.u16(from, to, index);
      index += to - from + 1;
    }
  } else {
    b.u16(1, g.length, ...g);
  }
  return b.done();
}

/** A subtable's own part, then the coverages it points at, each written once. */
class Pool {
  private readonly blobs: Uint8Array[] = [];
  private readonly at = new Map<string, number>();
  private size = 0;

  constructor(private readonly header: number, private readonly shared: Map<Glyphs, Uint8Array>) {}

  add(glyphs: Glyphs): number {
    let blob = this.shared.get(glyphs);
    if (!blob) this.shared.set(glyphs, (blob = coverage(glyphs)));
    const key = blob.join();
    const hit = this.at.get(key);
    if (hit !== undefined) return hit;
    const offset = this.header + this.size;
    this.at.set(key, offset);
    this.blobs.push(blob);
    this.size += blob.length;
    return offset;
  }

  after(head: Bytes): Uint8Array {
    for (const b of this.blobs) head.bytes(b);
    const out = head.done();
    if (out.length > 0xffff) throw new Error('a font subtable is too large');
    return out;
  }
}

function write(s: Subtable, shared: Map<Glyphs, Uint8Array>): Uint8Array {
  const b = new Bytes();
  if (s.kind === 'single') {
    const from = sorted(s.map.keys());
    const pool = new Pool(6 + from.length * 2, shared);
    b.u16(2, pool.add(from), from.length, ...from.map((g) => s.map.get(g) as number));
    return pool.after(b);
  }
  if (s.kind === 'multiple') {
    const from = sorted(s.map.keys());
    const head = 6 + from.length * 2;
    const seqs = from.map((g) => s.map.get(g) as readonly number[]);
    const seqSize = seqs.reduce((n, q) => n + 2 + q.length * 2, 0);
    const pool = new Pool(head + seqSize, shared);
    b.u16(1, pool.add(from), from.length);
    let at = head;
    for (const q of seqs) {
      b.u16(at);
      at += 2 + q.length * 2;
    }
    for (const q of seqs) b.u16(q.length, ...q);
    return pool.after(b);
  }
  if (s.kind === 'chain') {
    const n = s.before.length + s.input.length + s.after.length;
    const pool = new Pool(10 + n * 2 + s.apply.length * 4, shared);
    b.u16(3, s.before.length, ...s.before.map((g) => pool.add(g)));
    b.u16(s.input.length, ...s.input.map((g) => pool.add(g)));
    b.u16(s.after.length, ...s.after.map((g) => pool.add(g)));
    b.u16(s.apply.length);
    for (const a of s.apply) b.u16(a.at, a.lookup);
    return pool.after(b);
  }
  throw new Error('reverse chains are written by reverseBlock');
}

/** All reverse chains together: where each starts in the block, and the block. */
function reverseBlock(subs: Iterable<Subtable>, shared: Map<Glyphs, Uint8Array>): { at: Map<Subtable, number>; bytes: Uint8Array } {
  const list = [...new Set(subs)].flatMap((s) => (s.kind === 'reverse' ? [{ s, from: sorted(s.map.keys()) }] : []));
  const at = new Map<Subtable, number>();
  let size = 0;
  for (const { s, from } of list) {
    at.set(s, size);
    size += 10 + (s.before.length + s.after.length + from.length) * 2;
  }
  const pool = new Pool(size, shared);
  const b = new Bytes();
  for (const { s, from } of list) {
    const here = at.get(s) as number;
    const cover = (g: Glyphs): number => pool.add(g) - here;
    b.u16(1, cover(from));
    b.u16(s.before.length, ...s.before.map(cover));
    b.u16(s.after.length, ...s.after.map(cover));
    b.u16(from.length, ...from.map((g) => s.map.get(g) as number));
  }
  return { at, bytes: pool.after(b) };
}

/**
 * The GSUB table. `lookups` are all of them, `order` those the feature runs, in index order
 * (an index may not repeat: a lookup that must run twice is listed twice and shares its data).
 */
export function gsubTable(lookups: readonly Lookup[], order: readonly number[], features: readonly string[]): Uint8Array {
  const head = new Bytes();
  // One script list for both the default script and Latin; each names the same features.
  const scripts = ['DFLT', 'cyrl', 'grek', 'latn'];
  const langSys = 6 + features.length * 2;
  const scriptList = new Bytes().u16(scripts.length);
  for (const [i, tag] of scripts.entries()) scriptList.tag(tag).u16(2 + scripts.length * 6 + i * (4 + langSys));
  for (const _ of scripts) scriptList.u16(4, 0, 0, 0xffff, features.length, ...features.map((_f, i) => i));

  const tags = [...features].sort();
  const featureSize = 4 + order.length * 2;
  const featureList = new Bytes().u16(tags.length);
  for (const [i, tag] of tags.entries()) featureList.tag(tag).u16(2 + tags.length * 6 + i * featureSize);
  for (const _ of tags) featureList.u16(0, order.length, ...order);

  const shared = new Map<Glyphs, Uint8Array>();
  const written = new Map<Subtable, number>();
  const data: Uint8Array[] = [];
  let size = 0;
  const place = (s: Subtable): number => {
    let at = written.get(s);
    if (at === undefined) {
      const bytes = write(s, shared);
      written.set(s, (at = size));
      data.push(bytes);
      size += bytes.length;
      if (bytes.length % 2) throw new Error('odd subtable');
    }
    return at;
  };

  // Lookup list: offsets, the lookups with their extension records, the reverse lookups, the
  // reverse chains, then everything the extensions point at.
  const isReverse = (l: Lookup): boolean => l.type === 8;
  const tablesAt = new Map<Lookup, number>();
  const sequence = [...lookups.filter((l) => !isReverse(l)), ...lookups.filter(isReverse)];
  let at = 2 + lookups.length * 2;
  for (const l of sequence) {
    if (tablesAt.has(l)) continue;
    tablesAt.set(l, at);
    at += 6 + l.subtables.length * (isReverse(l) ? 2 : 10);
  }
  const reverse = reverseBlock(lookups.filter(isReverse).flatMap((l) => l.subtables), shared);
  const reverseAt = at;
  const extBase = at + reverse.bytes.length;
  const near = (n: number): number => {
    if (n > 0xffff) throw new Error('too many rules for one font');
    return n;
  };
  const list = new Bytes().u16(lookups.length, ...lookups.map((l) => near(tablesAt.get(l) as number)));
  for (const [l, here] of tablesAt) {
    if (isReverse(l)) {
      list.u16(8, 0, l.subtables.length, ...l.subtables.map((s) => near(reverseAt + (reverse.at.get(s) as number) - here)));
      continue;
    }
    const own = 6 + l.subtables.length * 2;
    list.u16(7, 0, l.subtables.length, ...l.subtables.map((_s, k) => near(own + k * 8)));
    for (const [k, s] of l.subtables.entries()) list.u16(1, l.type).u32(extBase + place(s) - (here + own + k * 8));
  }
  list.bytes(reverse.bytes);
  for (const d of data) list.bytes(d);

  const sl = scriptList.done();
  const fl = featureList.done();
  head.u16(1, 0, 10, 10 + sl.length, 10 + sl.length + fl.length);
  return head.bytes(sl).bytes(fl).bytes(list.done()).done();
}
