// A small OpenType shaper for the tests: reads the font's own bytes (cmap, GSUB, COLR, CPAL,
// hmtx) and applies the `calt` lookups as HarfBuzz does. It knows only the subtable formats the
// compiler writes, and shares no code with it, so a wrong offset or order shows up here.

export interface Shaped {
  /** Per character of the text: the colour its letter is drawn in, `#rrggbbaa`, or null for the text's own. */
  colours: (string | null)[];
  /** Per character: the glyph it became. */
  glyphs: number[];
}

type Coverage = Map<number, number>;
type Sub =
  | { type: 1; map: Map<number, number> }
  | { type: 2; map: Map<number, number[]> }
  | { type: 6; before: Coverage[]; input: Coverage[]; after: Coverage[]; apply: [number, number][] }
  | { type: 7; cover: Coverage; classes: Coverage[]; sets: { before: number[]; after: number[]; apply: [number, number][] }[][] }
  | { type: 8; before: Coverage[]; after: Coverage[]; map: Map<number, number> };

export class Shaper {
  private readonly v: DataView;
  private readonly tables = new Map<string, number>();
  private readonly cmap = new Map<number, number>();
  private readonly lookups: Sub[][] = [];
  private readonly flags: number[] = [];
  /** GDEF: what kind of glyph each is, and which marks are carriers. */
  private kinds: Coverage = new Map();
  private marks: Coverage = new Map();
  private readonly order: number[] = [];
  private readonly layers = new Map<number, [number, number][]>();
  private readonly palettes: string[][] = [];

  /** Every glyph of the last text shaped, notes and all. */
  last: { g: number; i: number }[] = [];

  constructor(bytes: Uint8Array) {
    this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const n = this.u16(4);
    for (let i = 0; i < n; i++) {
      const at = 12 + i * 16;
      this.tables.set(String.fromCharCode(...bytes.subarray(at, at + 4)), this.u32(at + 8));
    }
    this.readCmap();
    this.readGsub();
    if (this.tables.has('GDEF')) {
      const g = this.table('GDEF');
      this.kinds = this.classDef(g + this.u16(g + 4));
      this.marks = this.classDef(g + this.u16(g + 10));
    }
    this.readColours();
  }

  private u16 = (at: number): number => this.v.getUint16(at);
  private u32 = (at: number): number => this.v.getUint32(at);
  private table = (tag: string): number => this.tables.get(tag) as number;

  private readCmap(): void {
    const t = this.table('cmap');
    const s = t + this.u32(t + 8);
    const segs = this.u16(s + 6) / 2;
    for (let i = 0; i < segs; i++) {
      const to = this.u16(s + 14 + i * 2);
      const from = this.u16(s + 16 + segs * 2 + i * 2);
      const delta = this.u16(s + 16 + segs * 4 + i * 2);
      for (let c = from; c <= to && c < 0xffff; c++) this.cmap.set(c, (c + delta) & 0xffff);
    }
  }

  private readonly coverages = new Map<number, Coverage>();

  private coverage(at: number): Coverage {
    const known = this.coverages.get(at);
    if (known) return known;
    const out: Coverage = new Map();
    this.coverages.set(at, out);
    const n = this.u16(at + 2);
    if (this.u16(at) === 1) for (let i = 0; i < n; i++) out.set(this.u16(at + 4 + i * 2), i);
    else
      for (let i = 0; i < n; i++) {
        const r = at + 4 + i * 6;
        for (let g = this.u16(r); g <= this.u16(r + 2); g++) out.set(g, this.u16(r + 4) + g - this.u16(r));
      }
    return out;
  }

  private classDef(at: number): Coverage {
    const out: Coverage = new Map();
    if (this.u16(at) !== 2) throw new Error('class format');
    for (let i = 0; i < this.u16(at + 2); i++) {
      const r = at + 4 + i * 6;
      for (let g = this.u16(r); g <= this.u16(r + 2); g++) out.set(g, this.u16(r + 4));
    }
    return out;
  }

  private readClasses(at: number): Sub {
    const u = this.u16;
    const sets = Array.from({ length: u(at + 10) }, (_, k) => {
      const to = u(at + 12 + k * 2);
      if (!to) return [];
      return Array.from({ length: u(at + to) }, (_r, i) => {
        let p = at + to + u(at + to + 2 + i * 2);
        const list = (): number[] => {
          const n = u(p);
          const out = Array.from({ length: n }, (_x, j) => u(p + 2 + j * 2));
          p += 2 + n * 2;
          return out;
        };
        const before = list();
        if (u(p) !== 1) throw new Error('one glyph at a time');
        p += 2;
        const after = list();
        return { before, after, apply: Array.from({ length: u(p) }, (_x, j): [number, number] => [u(p + 2 + j * 4), u(p + 4 + j * 4)]) };
      });
    });
    return { type: 7, cover: this.coverage(at + u(at + 2)), classes: [4, 6, 8].map((o) => this.classDef(at + u(at + o))), sets };
  }

  private readSub(type: number, at: number): Sub {
    const u = this.u16;
    if (type === 6 && u(at) === 2) return this.readClasses(at);
    const list = (p: number): [Coverage[], number] => [Array.from({ length: u(p) }, (_, i) => this.coverage(at + u(p + 2 + i * 2))), p + 2 + u(p) * 2];
    if (type === 1 && u(at) === 1) return { type: 1, map: new Map([...this.coverage(at + u(at + 2)).keys()].map((g) => [g, (g + u(at + 4)) & 0xffff])) };
    if (type === 1) return { type: 1, map: new Map([...this.coverage(at + u(at + 2))].map(([g, i]) => [g, u(at + 6 + i * 2)])) };
    if (type === 2) {
      return {
        type: 2,
        map: new Map(
          [...this.coverage(at + u(at + 2))].map(([g, i]) => {
            const q = at + u(at + 6 + i * 2);
            return [g, Array.from({ length: u(q) }, (_, k) => u(q + 2 + k * 2))];
          }),
        ),
      };
    }
    if (type === 6) {
      const [before, a] = list(at + 2);
      const [input, b] = list(a);
      const [after, c] = list(b);
      return { type: 6, before, input, after, apply: Array.from({ length: u(c) }, (_, i) => [u(c + 2 + i * 4), u(c + 4 + i * 4)]) };
    }
    const [before, a] = list(at + 4);
    const [after, b] = list(a);
    return { type: 8, before, after, map: new Map([...this.coverage(at + u(at + 2))].map(([g, i]) => [g, u(b + 2 + i * 2)])) };
  }

  private readGsub(): void {
    const t = this.table('GSUB');
    const f = t + this.u16(t + 6);
    const feature = f + this.u16(f + 6);
    for (let i = 0; i < this.u16(feature + 2); i++) this.order.push(this.u16(feature + 4 + i * 2));
    const l = t + this.u16(t + 8);
    const seen = new Map<number, Sub>();
    for (let i = 0; i < this.u16(l); i++) {
      const look = l + this.u16(l + 2 + i * 2);
      const subs: Sub[] = [];
      for (let k = 0; k < this.u16(look + 4); k++) {
        const near = look + this.u16(look + 6 + k * 2);
        const far = this.u16(look) === 7;
        const type = far ? this.u16(near + 2) : this.u16(look);
        // Windows misreads a reverse chain behind an extension record.
        if (far && type === 8) throw new Error('a reverse chain behind an extension');
        const at = far ? near + this.u32(near + 4) : near;
        let s = seen.get(at);
        if (!s) seen.set(at, (s = this.readSub(type, at)));
        subs.push(s);
      }
      this.lookups.push(subs);
      this.flags.push(this.u16(look + 2));
    }
  }

  private readColours(): void {
    if (!this.tables.has('COLR')) return;
    const c = this.table('COLR');
    const bases = c + this.u32(c + 4);
    const recs = c + this.u32(c + 8);
    for (let i = 0; i < this.u16(c + 2); i++) {
      const b = bases + i * 6;
      this.layers.set(this.u16(b), Array.from({ length: this.u16(b + 4) }, (_, k): [number, number] => [this.u16(recs + (this.u16(b + 2) + k) * 4), this.u16(recs + (this.u16(b + 2) + k) * 4 + 2)]));
    }
    const p = this.table('CPAL');
    const hex = (n: number): string => n.toString(16).padStart(2, '0');
    for (let i = 0; i < this.u16(p + 4); i++) {
      const from = p + this.u32(p + 8) + this.u16(p + 12 + i * 2) * 4;
      this.palettes.push(Array.from({ length: this.u16(p + 2) }, (_, k) => `#${[2, 1, 0, 3].map((o) => hex(this.v.getUint8(from + k * 4 + o))).join('')}`));
    }
  }

  /** Whether a lookup with this flag passes over a glyph. */
  private skips(flag: number, g: number): boolean {
    const kind = this.kinds.get(g) ?? 0;
    if (kind === 1) return (flag & 2) !== 0;
    if (kind !== 3) return false;
    return (flag & 8) !== 0 || (flag >> 8 !== 0 && (this.marks.get(g) ?? 0) !== flag >> 8);
  }

  /** The places of the glyphs a lookup sees on one side of `at`, nearest first. */
  private near(buf: { g: number }[], at: number, step: 1 | -1, n: number, flag: number): number[] | null {
    const out: number[] = [];
    for (let i = at + step; out.length < n; i += step) {
      const b = buf[i];
      if (!b) return null;
      if (!this.skips(flag, b.g)) out.push(i);
    }
    return out;
  }

  /** Where the input stands when the context fits, or null. */
  private matches(buf: { g: number }[], at: number, before: Coverage[], input: Coverage[], after: Coverage[], flag: number): number[] | null {
    const back = this.near(buf, at, -1, before.length, flag);
    const on = this.near(buf, at, 1, input.length - 1 + after.length, flag);
    if (!back || !on) return null;
    const has = (c: Coverage | undefined, i: number): boolean => c !== undefined && c.has((buf[i] as { g: number }).g);
    const own = [at, ...on.slice(0, input.length - 1)];
    return own.every((i, k) => has(input[k], i)) && back.every((i, k) => has(before[k], i)) && on.slice(input.length - 1).every((i, k) => has(after[k], i)) ? own : null;
  }

  shape(text: string, palette = 0): Shaped {
    let buf = [...text].map((c, i) => ({ g: this.cmap.get(c.codePointAt(0) as number) ?? 0, i }));
    const n = buf.length;
    for (const index of this.order) {
      const subs = this.lookups[index] as Sub[];
      const flag = this.flags[index] as number;
      if (subs[0]?.type === 8) {
        for (let at = buf.length - 1; at >= 0; at--) {
          if (this.skips(flag, (buf[at] as { g: number }).g)) continue;
          for (const s of subs) {
            if (s.type !== 8) continue;
            const to = s.map.get((buf[at] as { g: number }).g);
            if (to === undefined || !this.matches(buf, at, s.before, [s.map as unknown as Coverage], s.after, flag)) continue;
            (buf[at] as { g: number }).g = to;
            break;
          }
        }
        continue;
      }
      let at = 0;
      while (at < buf.length) at = this.apply(buf, at, subs, flag);
      buf = [...buf];
    }
    this.last = buf;
    const glyphs = Array<number>(n).fill(0);
    const colours = Array<string | null>(n).fill(null);
    for (const b of buf) {
      // The letter is the first glyph of its character that is not one of the notes.
      if (glyphs[b.i]) continue;
      if (b.g > 0 && this.isNote(b.g)) continue;
      glyphs[b.i] = b.g;
      const top = this.layers.get(b.g)?.at(-1);
      colours[b.i] = top && top[1] !== 0xffff ? ((this.palettes[palette] as string[])[top[1]] as string) : null;
    }
    return { colours, glyphs };
  }

  /** The points of a letter and its width with the slider at `at` (0 to 100). */
  private pointsAt(g: number, at: number): { points: [number, number][]; width: number } {
    const { u16, u32, v } = this;
    const s16 = (x: number): number => v.getInt16(x);
    const glyf = this.table('glyf');
    const loca = this.table('loca');
    const start = glyf + u32(loca + g * 4);
    let points: [number, number][] = [];
    if (u32(loca + g * 4 + 4) > u32(loca + g * 4)) {
      const n = s16(start);
      if (n < 0) {
        for (let p = start + 10, more = true; more; ) {
          const flags = u16(p);
          const scale = flags & 8 ? s16(p + 8) / 0x4000 : 1;
          const part = this.pointsAt(u16(p + 2), at).points;
          points.push(...part.map(([x, y]): [number, number] => [x * scale + s16(p + 4), y * scale + s16(p + 6)]));
          p += flags & 8 ? 10 : 8;
          more = (flags & 0x20) !== 0;
        }
      } else {
        const count = u16(start + 10 + (n - 1) * 2) + 1;
        let p = start + 10 + n * 2;
        p += 2 + u16(p);
        const flags: number[] = [];
        while (flags.length < count) {
          const f = v.getUint8(p++);
          flags.push(f);
          if (f & 8) for (let k = v.getUint8(p++); k > 0; k--) flags.push(f);
        }
        const axis = (short: number, same: number): number[] => {
          let last = 0;
          return flags.map((f) => {
            if (f & short) last += f & same ? v.getUint8(p++) : -v.getUint8(p++);
            else if (!(f & same)) {
              last += s16(p);
              p += 2;
            }
            return last;
          });
        };
        const xs = axis(2, 16);
        const ys = axis(4, 32);
        points = xs.map((x, i) => [x, ys[i] as number]);
      }
    }
    let width = this.advance(g);
    if (!this.tables.has('gvar')) return { points, width };
    const t = this.table('gvar');
    const from = t + u32(t + 16) + u32(t + 20 + g * 4);
    if (u32(t + 24 + g * 4) === u32(t + 20 + g * 4)) return { points, width };
    let p = from + u16(from + 2);
    for (let i = 0; i < u16(from); i++) {
      const h = from + 4 + i * 10;
      const [peak, low, high] = [4, 6, 8].map((o) => s16(h + o) / 0x4000) as [number, number, number];
      const x = at / 100;
      const by = x === peak ? 1 : x <= low || x >= high ? 0 : x < peak ? (x - low) / (peak - low) : (high - x) / (high - peak);
      let q = p + 1;
      const deltas = (): number[] => {
        const out: number[] = [];
        while (out.length < points.length + 4) {
          const c = v.getUint8(q++);
          for (let k = (c & 63) + 1; k > 0; k--) {
            if (c & 0x80) out.push(0);
            else if (c & 0x40) {
              out.push(s16(q));
              q += 2;
            } else out.push(v.getInt8(q++));
          }
        }
        return out;
      };
      const [dx, dy] = [deltas(), deltas()];
      if (q !== p + u16(h)) throw new Error('the changes of a letter do not add up');
      points = points.map(([a, b], k) => [a + by * (dx[k] as number), b + by * (dy[k] as number)]);
      width += by * (dx[points.length + 1] as number);
      p = q;
    }
    return { points, width };
  }

  private letters: { c: string; points: [number, number][] }[] | null = null;

  /** What the text reads as with the slider at `at`: each letter by its outline. */
  read(text: string, at: number): string {
    this.letters ??= [...this.cmap].map(([c, g]) => ({ c: String.fromCodePoint(c), points: this.pointsAt(g, 0).points }));
    const letterOf = (points: [number, number][]): string =>
      this.letters?.find((l) => l.points.length === points.length && l.points.every(([x, y], i) => Math.abs(x - (points[i] as [number, number])[0]) < 2 && Math.abs(y - (points[i] as [number, number])[1]) < 2))?.c ?? '?';
    this.shape(text);
    let out = '';
    for (const b of this.last) {
      const { points, width } = this.pointsAt(b.g, at);
      if (width < 1) {
        if (points.some(([x, y]) => Math.abs(x) > 1 || Math.abs(y - (points[0] as [number, number])[1]) > 1)) throw new Error('a letter with no width still shows');
        continue;
      }
      out += points.length ? letterOf(points) : ' ';
    }
    return out;
  }

  private isNote(g: number): boolean {
    return this.u16(this.table('hmtx') + g * 4) === 0;
  }

  advance(g: number): number {
    return this.u16(this.table('hmtx') + g * 4);
  }

  /** Applies the first subtable that matches at `at`; the place to go on from. */
  private apply(buf: { g: number; i: number }[], at: number, subs: Sub[], flag: number): number {
    const here = buf[at] as { g: number; i: number };
    if (this.skips(flag, here.g)) return at + 1;
    for (const s of subs) {
      if (s.type === 1) {
        const to = s.map.get(here.g);
        if (to === undefined) continue;
        here.g = to;
        return at + 1;
      }
      if (s.type === 2) {
        const to = s.map.get(here.g);
        if (to === undefined) continue;
        buf.splice(at, 1, ...to.map((g) => ({ g, i: here.i })));
        return at + to.length;
      }
      if (s.type === 7) {
        if (!s.cover.has(here.g)) continue;
        const [before, input, after] = s.classes as [Coverage, Coverage, Coverage];
        const rules = s.sets[input.get(here.g) ?? 0] ?? [];
        const fits = (list: number[], of: Coverage, step: 1 | -1): boolean => {
          const places = this.near(buf, at, step, list.length, flag);
          return places !== null && places.every((i, k) => (of.get((buf[i] as { g: number }).g) ?? 0) === list[k]);
        };
        const rule = rules.find((r) => fits(r.before, before, -1) && fits(r.after, after, 1));
        if (!rule) continue;
        const was = buf.length;
        for (const [, lookup] of rule.apply) this.apply(buf, at, this.lookups[lookup] as Sub[], this.flags[lookup] as number);
        return at + 1 + buf.length - was;
      }
      if (s.type !== 6) continue;
      const own = this.matches(buf, at, s.before, s.input, s.after, flag);
      if (!own) continue;
      let end = (own.at(-1) as number) + 1;
      for (const [k, lookup] of s.apply) {
        const was = buf.length;
        const place = own[k] as number;
        this.apply(buf, place, this.lookups[lookup] as Sub[], this.flags[lookup] as number);
        const more = buf.length - was;
        for (const [n, o] of own.entries()) if (o > place) own[n] = o + more;
        end += more;
      }
      return end;
    }
    return at + 1;
  }
}
