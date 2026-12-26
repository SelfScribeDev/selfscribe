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
  /** What the lookup does not see (a lookup flag): 8 is marks, 0x0200 marks that are not carriers. */
  flag?: number;
}

const sorted = (g: Iterable<number>): number[] => {
  const list = [...g];
  // Most lists come in order already.
  let i = 1;
  while (i < list.length && (list[i] as number) > (list[i - 1] as number)) i++;
  return i >= list.length ? list : [...new Set(list)].sort((a, b) => a - b);
};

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

/** Many chains over one glyph as one table of classes: see `inClasses`. */
interface Classes {
  kind: 'classes';
  /** The glyphs it starts from and the classes of those before, there and after, as written. */
  parts: Uint8Array[];
  /** By class of the glyph, the contexts to try in order. */
  sets: { before: number[]; after: number[]; apply: { at: number; lookup: number }[] }[][];
}

function classDef(of: ReadonlyMap<number, number>): Uint8Array {
  const ranges: [number, number, number][] = [];
  for (const [g, k] of [...of].sort((a, b) => a[0] - b[0])) {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === g - 1 && last[2] === k) last[1] = g;
    else ranges.push([g, g, k]);
  }
  const b = new Bytes().u16(2, ranges.length);
  for (const r of ranges) b.u16(...r);
  return b.done();
}

/** Splits glyphs into classes so that every set is some of them: the classes of each set. */
function classesOf(sets: Iterable<Glyphs>): { of: Map<number, number>; per: Map<Glyphs, number[]> } {
  const list = [...new Set(sets)];
  // Each set in turn splits the classes it cuts through.
  const at = new Int32Array(0x10000);
  const seen: number[] = [];
  let next = 1;
  for (const set of list) {
    const round = next;
    const split = new Map<number, number>();
    for (const g of set) {
      const old = at[g] as number;
      if (old >= round) continue; // twice in this set
      if (old === 0) seen.push(g);
      let now = split.get(old);
      if (now === undefined) split.set(old, (now = next++));
      at[g] = now;
    }
  }
  // Numbered in the order the glyphs came.
  const ids = new Map<number, number>();
  const of = new Map<number, number>();
  for (const g of seen) {
    const k = at[g] as number;
    let id = ids.get(k);
    if (id === undefined) ids.set(k, (id = ids.size + 1));
    of.set(g, id);
  }
  const per = new Map(list.map((s): [Glyphs, number[]] => [s, [...new Set(s.map((g) => of.get(g) as number))].sort((x, y) => x - y)]));
  return { of, per };
}

/**
 * A long list of chains, each a subtable with a record in the crowded part of the table, as few
 * subtables with rules inside. The first that matches still wins. Lists that would grow too much
 * are halved, and short ones stay as they are.
 */
function inClasses(subtables: readonly Subtable[]): (Subtable | Classes)[] {
  if (subtables.length < 12 || subtables.some((s) => s.kind !== 'chain' || s.input.length !== 1)) return [...subtables];
  const list = subtables as Extract<Subtable, { kind: 'chain' }>[];
  const before = classesOf(list.flatMap((s) => s.before));
  const input = classesOf(list.map((s) => s.input[0] as Glyphs));
  const after = classesOf(list.flatMap((s) => s.after));
  const ways = (sets: Glyphs[], c: typeof before): number => sets.reduce((n, s) => n * (c.per.get(s) as number[]).length, 1);
  let size = 0;
  let count = 0;
  for (const s of list) {
    const n = ways(s.before, before) * ways(s.input, input) * ways(s.after, after);
    count += n;
    size += (12 + 2 * (s.before.length + s.after.length) + 4 * s.apply.length) * n;
  }
  // The classes themselves take room too, when the glyphs of a set lie far apart.
  const parts = count > list.length * 2.5 ? [] : [coverage([...input.of.keys()]), ...[before, input, after].map((c) => classDef(c.of))];
  if (size > Math.min(48000, parts.reduce((n, p) => n - p.length, 62000)) || count > list.length * 2.5) {
    const half = list.length >> 1;
    return [...inClasses(list.slice(0, half)), ...inClasses(list.slice(half))];
  }
  const every = (sets: Glyphs[], c: typeof before): number[][] => sets.reduce<number[][]>((all, s) => all.flatMap((x) => (c.per.get(s) as number[]).map((k) => [...x, k])), [[]]);
  const sets: Classes['sets'] = [];
  for (const s of list) {
    const contexts = every(s.before, before).flatMap((b) => every(s.after, after).map((a) => ({ before: b, after: a, apply: s.apply })));
    for (const k of input.per.get(s.input[0] as Glyphs) as number[]) (sets[k] ??= []).push(...contexts);
  }
  return [{ kind: 'classes', parts, sets: Array.from(sets, (s) => s ?? []) }];
}

function write(s: Subtable | Classes, shared: Map<Glyphs, Uint8Array>): Uint8Array {
  const b = new Bytes();
  if (s.kind === 'classes') {
    const { parts } = s;
    const head = 12 + s.sets.length * 2;
    b.u16(2);
    let at = head;
    for (const p of parts) {
      b.u16(at);
      at += p.length;
    }
    const sets = s.sets.map((rules) => {
      const body = new Bytes();
      const set = new Bytes().u16(rules.length);
      let to = 2 + rules.length * 2;
      for (const r of rules) {
        set.u16(to);
        to += 8 + 2 * (r.before.length + r.after.length) + 4 * r.apply.length;
        body.u16(r.before.length, ...r.before, 1, r.after.length, ...r.after, r.apply.length);
        for (const a of r.apply) body.u16(a.at, a.lookup);
      }
      return set.bytes(body.done()).done();
    });
    b.u16(sets.length);
    for (const [i, set] of sets.entries()) {
      b.u16((s.sets[i] as unknown[]).length ? at : 0);
      if ((s.sets[i] as unknown[]).length) at += set.length;
    }
    if (at > 0xffff) throw new Error('a font subtable is too large');
    for (const p of parts) b.bytes(p);
    for (const [i, set] of sets.entries()) if ((s.sets[i] as unknown[]).length) b.bytes(set);
    return b.done();
  }
  if (s.kind === 'single') {
    const from = sorted(s.map.keys());
    // Every glyph the same step away needs no list.
    const step = from.length ? (s.map.get(from[0] as number) as number) - (from[0] as number) : 0;
    if (from.length > 1 && from.every((g) => (s.map.get(g) as number) - g === step)) {
      const pool = new Pool(6, shared);
      b.u16(1, pool.add(from), step);
      return pool.after(b);
    }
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

/** A feature a program or a stylesheet switches on, and the lookups it runs. */
export interface Feature {
  tag: string;
  order: readonly number[];
}

/**
 * The GSUB table. `lookups` are all of them; a feature runs its own in index order (an index
 * may not repeat: a lookup that must run twice is listed twice and shares its data).
 */
export function gsubTable(given: readonly Lookup[], features: readonly Feature[]): Uint8Array {
  interface Packed {
    type: number;
    flag: number;
    subtables: (Subtable | Classes)[];
  }
  const packed = new Map([...new Set(given)].map((l): [Lookup, Packed] => [l, { type: l.type, flag: l.flag ?? 0, subtables: l.type === 6 ? inClasses(l.subtables) : l.subtables }]));
  const lookups = given.map((l) => packed.get(l) as Packed);
  const head = new Bytes();
  // One script list for both the default script and Latin; each names the same features.
  const scripts = ['DFLT', 'cyrl', 'grek', 'latn'];
  const langSys = 6 + features.length * 2;
  const scriptList = new Bytes().u16(scripts.length);
  for (const [i, tag] of scripts.entries()) scriptList.tag(tag).u16(2 + scripts.length * 6 + i * (4 + langSys));
  for (const _ of scripts) scriptList.u16(4, 0, 0, 0xffff, features.length, ...features.map((_f, i) => i));

  const tags = [...features].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const featureList = new Bytes().u16(tags.length);
  let featureAt = 2 + tags.length * 6;
  for (const f of tags) {
    featureList.tag(f.tag).u16(featureAt);
    featureAt += 4 + f.order.length * 2;
  }
  for (const f of tags) featureList.u16(0, f.order.length, ...f.order);

  const shared = new Map<Glyphs, Uint8Array>();
  const written = new Map<Subtable | Classes, number>();
  const data: Uint8Array[] = [];
  let size = 0;
  const place = (s: Subtable | Classes): number => {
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

  // Lookup list: offsets, the lookups, then their extension records in the same order, the
  // reverse chains, then everything the extensions point at. A lookup reaches 64 KB from where
  // it stands, and so does the list of offsets: with very many records, those of the first
  // lookups stand right behind their own lookup instead.
  const isReverse = (l: Packed): boolean => l.type === 8;
  const sequence = [...new Set([...lookups.filter((l) => !isReverse(l)), ...lookups.filter(isReverse)])];
  const reverse = reverseBlock(lookups.filter(isReverse).flatMap((l) => l.subtables as Subtable[]), shared);
  const tablesAt = new Map<Packed, number>();
  const recordsAt = new Map<Packed, number>();
  const recordsOf = (l: Packed): number => (isReverse(l) ? 0 : l.subtables.length * 8);
  let early = sequence.reduce((n, l) => n + recordsOf(l), 0) + reverse.bytes.length - 60000;
  let at = 2 + lookups.length * 2;
  for (const l of sequence) {
    tablesAt.set(l, at);
    at += 6 + l.subtables.length * 2;
    if (early <= 0 || isReverse(l)) continue;
    recordsAt.set(l, at);
    at += recordsOf(l);
    early -= recordsOf(l);
  }
  const first = [...recordsAt.keys()];
  for (const l of sequence) {
    if (isReverse(l) || recordsAt.has(l)) continue;
    recordsAt.set(l, at);
    at += recordsOf(l);
  }
  const reverseAt = at;
  const extBase = at + reverse.bytes.length;
  const near = (n: number): number => {
    if (n > 0xffff) throw new Error('too many rules for one font');
    return n;
  };
  const list = new Bytes().u16(lookups.length, ...lookups.map((l) => near(tablesAt.get(l) as number)));
  const record = (l: Packed): void => {
    const records = recordsAt.get(l) as number;
    for (const [k, s] of l.subtables.entries()) list.u16(1, l.type).u32(extBase + place(s) - (records + k * 8));
  };
  const behind = new Set(first);
  for (const [l, here] of tablesAt) {
    const records = recordsAt.get(l);
    if (records === undefined) list.u16(8, l.flag, l.subtables.length, ...l.subtables.map((s) => near(reverseAt + (reverse.at.get(s as Subtable) as number) - here)));
    else list.u16(7, l.flag, l.subtables.length, ...l.subtables.map((_s, k) => near(records + k * 8 - here)));
    if (behind.has(l)) record(l);
  }
  for (const l of recordsAt.keys()) if (!behind.has(l)) record(l);
  list.bytes(reverse.bytes);
  for (const d of data) list.bytes(d);

  const sl = scriptList.done();
  const fl = featureList.done();
  head.u16(1, 0, 10, 10 + sl.length, 10 + sl.length + fl.length);
  return head.bytes(sl).bytes(fl).bytes(list.done()).done();
}
