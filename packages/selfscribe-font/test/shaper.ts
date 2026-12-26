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
  | { type: 8; before: Coverage[]; after: Coverage[]; map: Map<number, number> };

export class Shaper {
  private readonly v: DataView;
  private readonly tables = new Map<string, number>();
  private readonly cmap = new Map<number, number>();
  private readonly lookups: Sub[][] = [];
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

  private readSub(type: number, at: number): Sub {
    const u = this.u16;
    const list = (p: number): [Coverage[], number] => [Array.from({ length: u(p) }, (_, i) => this.coverage(at + u(p + 2 + i * 2))), p + 2 + u(p) * 2];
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

  private matches(buf: { g: number }[], at: number, before: Coverage[], input: Coverage[], after: Coverage[]): boolean {
    if (at < before.length || at + input.length + after.length > buf.length) return false;
    const has = (c: Coverage, i: number): boolean => c.has((buf[i] as { g: number }).g);
    return input.every((c, i) => has(c, at + i)) && before.every((c, i) => has(c, at - 1 - i)) && after.every((c, i) => has(c, at + input.length + i));
  }

  shape(text: string, palette = 0): Shaped {
    let buf = [...text].map((c, i) => ({ g: this.cmap.get(c.codePointAt(0) as number) ?? 0, i }));
    const n = buf.length;
    for (const index of this.order) {
      const subs = this.lookups[index] as Sub[];
      if (subs[0]?.type === 8) {
        for (let at = buf.length - 1; at >= 0; at--) {
          for (const s of subs) {
            if (s.type !== 8) continue;
            const to = s.map.get((buf[at] as { g: number }).g);
            if (to === undefined || !this.matches(buf, at, s.before, [], []) || !s.after.every((c, i) => at + 1 + i < buf.length && c.has((buf[at + 1 + i] as { g: number }).g))) continue;
            (buf[at] as { g: number }).g = to;
            break;
          }
        }
        continue;
      }
      let at = 0;
      while (at < buf.length) at = this.apply(buf, at, subs);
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

  private isNote(g: number): boolean {
    return this.u16(this.table('hmtx') + g * 4) === 0;
  }

  advance(g: number): number {
    return this.u16(this.table('hmtx') + g * 4);
  }

  /** Applies the first subtable that matches at `at`; the place to go on from. */
  private apply(buf: { g: number; i: number }[], at: number, subs: Sub[]): number {
    const here = buf[at] as { g: number; i: number };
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
      if (s.type !== 6 || !this.matches(buf, at, s.before, s.input, s.after)) continue;
      let end = at + s.input.length;
      for (const [k, lookup] of s.apply) {
        const was = buf.length;
        this.apply(buf, at + k, this.lookups[lookup] as Sub[]);
        end += buf.length - was;
      }
      return end;
    }
    return at + 1;
  }
}
