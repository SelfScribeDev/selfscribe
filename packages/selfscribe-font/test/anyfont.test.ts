// Any font file becomes the outlines a coloured font is built on. The fonts checked here are one
// this package compiles itself, a small .otf written by hand below, and, where a machine has
// them, the app's own web fonts and the ones Windows comes with. The numbers for Inter are
// fontTools' own.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FontProblem, fontBase, openFont, readFacts, type FontFiles } from '../src/anyfont.js';
import { Bytes } from '../src/bytes.js';
import { readBase, type Base } from '../src/font.js';
import { compileFont, toWoff } from '../src/index.js';

const read = (path: URL | string): Uint8Array | null => {
  try {
    return new Uint8Array(readFileSync(path));
  } catch {
    return null;
  }
};
const web = (name: string): Uint8Array | null => read(new URL(`../../../apps/editor/node_modules/${name}`, import.meta.url));
const windows = (name: string): Uint8Array | null => read(`C:/Windows/Fonts/${name}`);

/** Node's own brotli: `DecompressionStream` has it only in new versions. */
const brotli = async (packed: Uint8Array): Promise<Uint8Array> => {
  const zlib = (await import('node:zlib' as string)) as { brotliDecompressSync(b: Uint8Array): Uint8Array };
  return new Uint8Array(zlib.brotliDecompressSync(packed));
};

type Dot = [x: number, y: number, on: boolean];

/** The contours of a glyph record, read as a font engine reads them. */
function contours(d: Uint8Array): Dot[][] {
  if (!d.length) return [];
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const n = v.getInt16(0);
  expect(n).toBeGreaterThan(0);
  const ends = Array.from({ length: n }, (_, i) => v.getUint16(10 + i * 2));
  let at = 12 + n * 2;
  expect(v.getUint16(at - 2)).toBe(0); // no hinting
  const flags: number[] = [];
  while (flags.length < (ends[n - 1] as number) + 1) {
    const f = v.getUint8(at++);
    for (let k = f & 8 ? v.getUint8(at++) : 0; k >= 0; k--) flags.push(f);
  }
  const line = (short: number, same: number): number[] => {
    let last = 0;
    return flags.map((f) => {
      if (f & short) last += f & same ? v.getUint8(at++) : -v.getUint8(at++);
      else if (!(f & same)) last += v.getInt16((at += 2) - 2);
      return last;
    });
  };
  const xs = line(2, 16);
  const ys = line(4, 32);
  expect(at).toBeLessThanOrEqual(d.length);
  expect(d.length - at).toBeLessThan(4);
  let from = 0;
  return ends.map((end) => {
    const c = flags.slice(from, end + 1).map((f, i): Dot => [xs[from + i] as number, ys[from + i] as number, (f & 1) === 1]);
    from = end + 1;
    return c;
  });
}

/** Where the points of a letter reach, and the area inside: positive, as the outside runs clockwise. */
function measure(base: Base, cut: number, letter: string): { advance: number; box: [number, number, number, number]; area: number } {
  const g = base.cuts[cut]?.[base.chars.indexOf(letter.codePointAt(0) as number)];
  if (!g) throw new Error(`no ${letter}`);
  const shape = contours(g.data);
  let area = 0;
  for (const c of shape) {
    // Curves are cut into short lines, with the points TrueType leaves out put back.
    const full: Dot[] = c.flatMap((p, i): Dot[] => {
      const q = c[(i + 1) % c.length] as Dot;
      return p[2] || q[2] ? [p] : [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, true]];
    });
    full.forEach((p, i) => {
      const a = full[(i + full.length - 1) % full.length] as Dot;
      const b = full[(i + 1) % full.length] as Dot;
      if (p[2]) area += b[2] ? b[0] * p[1] - p[0] * b[1] : 0;
      else {
        const cross = (u: Dot, w: Dot): number => w[0] * u[1] - u[0] * w[1];
        area += (2 * cross(a, p) + 2 * cross(p, b) + cross(a, b)) / 3;
      }
    });
  }
  const pts = shape.flat();
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  return { advance: g.advance, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], area: area / 2 };
}

/** A sound base: every record reads back, and every letter is there in four cuts. */
function sound(base: Base): void {
  expect(base.chars).toContain(0x20);
  expect([...base.chars].sort((a, b) => a - b)).toEqual(base.chars);
  expect(base.cuts).toHaveLength(4);
  for (const cut of base.cuts) {
    expect(cut).toHaveLength(base.chars.length);
    for (const g of cut) {
      expect(g.data.length % 2).toBe(0);
      contours(g.data);
    }
  }
  for (const c of 'AzRk') for (const cut of [0, 1, 2, 3]) expect(measure(base, cut, c).area, `${c} ${cut}`).toBeGreaterThan(0);
  expect(base.ascent).toBeGreaterThan(base.xHeight);
  expect(base.descent).toBeLessThan(0);
  expect(base.capHeight).toBeGreaterThan(base.xHeight);
}

/** A made bold: heavier, no taller, and as wide as before where every letter is as wide. */
function bolder(base: Base): void {
  for (const c of 'HoxW') {
    const [plain, bold] = [measure(base, 0, c), measure(base, 1, c)];
    expect(bold.area, c).toBeGreaterThan(plain.area * 1.08);
    expect(bold.area, c).toBeLessThan(plain.area * 1.8);
    expect(Math.abs(bold.box[3] - plain.box[3]), c).toBeLessThanOrEqual(2);
    expect(Math.abs(bold.box[1] - plain.box[1]), c).toBeLessThanOrEqual(2);
    if (base.mono) expect(bold.advance).toBe(plain.advance);
    else expect(bold.advance).toBeGreaterThan(plain.advance);
  }
}

const mono = readFileSync(new URL('../assets/mono.bin', import.meta.url));
const serif = readFileSync(new URL('../assets/serif.bin', import.meta.url));
const made = (base: Uint8Array | Base, family = 'Test Face'): Uint8Array => compileFont({ rules: [], base, family, copyright: 'Copyright Test' } as Parameters<typeof compileFont>[0]).bytes;

/** Changes one table of a font in place. */
function patched(font: Uint8Array, tag: string, change: (v: DataView) => void): Uint8Array {
  const out = font.slice();
  const v = new DataView(out.buffer);
  for (let row = 12; row < 12 + v.getUint16(4) * 16; row += 16) {
    if (String.fromCharCode(...out.subarray(row, row + 4)) === tag) change(new DataView(out.buffer, v.getUint32(row + 8), v.getUint32(row + 12)));
  }
  return out;
}

/** A file from its tables, for the small font below. */
function pack(kind: number, tables: Record<string, Uint8Array>): Uint8Array {
  const tags = Object.keys(tables).sort();
  const out = new Bytes().u32(kind).u16(tags.length, 0, 0, 0);
  let at = 12 + tags.length * 16;
  for (const t of tags) {
    const b = tables[t] as Uint8Array;
    out.tag(t).u32(0, at, b.length);
    at += (b.length + 3) & ~3;
  }
  for (const t of tags) out.bytes(tables[t] as Uint8Array).pad(4);
  return out.done();
}

/** An .otf whose letters are the outlines given, by character; every other letter is `other`. */
function cffFont(drawn: Record<string, number[]>, other: number[], local: number[][], global: number[][]): Uint8Array {
  const index = (items: number[][]): Uint8Array => {
    if (!items.length) return new Uint8Array(2);
    const b = new Bytes().u16(items.length).u8(2);
    let at = 1;
    b.u16(at);
    for (const i of items) b.u16((at += i.length));
    for (const i of items) b.u8(...i);
    return b.done();
  };
  const long = (n: number): number[] => [29, (n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const letters = Array.from({ length: 0x7f - 0x20 }, (_, i) => String.fromCharCode(0x20 + i));
  const glyphs = [[14], ...letters.map((c) => (c === ' ' ? [14] : (drawn[c] ?? other)))];
  const text = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
  const [names, strings, shared, shapes] = [index([text('Test')]), index([]), index(global), index(glyphs)];
  const top = (chars: number, own: number): number[] => [...long(chars), 17, ...long(3), ...long(own), 18];
  const from = 4 + names.length + index([top(0, 0)]).length + strings.length + shared.length;
  const own = from + shapes.length;
  // The private part says only where its subroutines are: right behind it.
  const cff = new Bytes().u8(1, 0, 4, 2).bytes(names).bytes(index([top(from, own)])).bytes(strings).bytes(shared).bytes(shapes).u8(139 + 3, 19, 0).bytes(index(local)).done();
  const n = glyphs.length;
  return pack(0x4f54544f, {
    'CFF ': cff,
    head: new Bytes().u16(1, 0).u32(0, 0, 0x5f0f3cf5).u16(0, 1000).u32(0, 0, 0, 0).u16(0, 0, 0, 0, 0, 6, 2, 0, 0).done(),
    hhea: new Bytes().u16(1, 0, 800, -200, 0, 600, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, n).done(),
    hmtx: new Bytes().u16(...glyphs.flatMap(() => [600, 0])).done(),
    maxp: new Bytes().u32(0x5000).u16(n).done(),
    cmap: new Bytes().u16(0, 1, 3, 10).u32(12).u16(12, 0).u32(28, 0, 1, 0x20, 0x7e, 1).done(),
  });
}

/** Type 2 numbers. */
const num = (...v: number[]): number[] =>
  v.flatMap((n) => (n >= -107 && n <= 107 ? [n + 139] : n >= 108 && n <= 1131 ? [247 + ((n - 108) >> 8), (n - 108) & 255] : n <= -108 && n >= -1131 ? [251 + ((-n - 108) >> 8), (-n - 108) & 255] : [28, (n >> 8) & 255, n & 255]));

describe('any font as a base', () => {
  it('reads back a font made here exactly', () => {
    for (const bin of [mono, serif]) {
      const was = readBase(bin);
      const base = fontBase({ regular: made(bin) });
      sound(base);
      bolder(base);
      expect([base.unitsPerEm, base.mono, base.ascent, base.descent, base.xHeight, base.capHeight]).toEqual([was.unitsPerEm, was.mono, was.ascent, was.descent, was.xHeight, was.capHeight]);
      for (const [i, c] of was.chars.entries()) {
        const now = base.cuts[0]?.[base.chars.indexOf(c)];
        const then = was.cuts[0]?.[i];
        expect(now?.advance, `U+${c.toString(16)}`).toBe(then?.advance);
        expect(contours(now?.data as Uint8Array), `U+${c.toString(16)}`).toEqual(contours(then?.data as Uint8Array));
      }
    }
  });

  it('makes a font that is a font again', () => {
    const bytes = made(fontBase({ regular: made(serif) }), 'Again');
    expect(readFacts(bytes).family).toBe('Again');
    sound(fontBase({ regular: bytes }));
  });

  it('leans a made italic to the right, by the same amount at every width', () => {
    const base = fontBase({ regular: made(mono) });
    const [plain, italic] = [measure(base, 0, 'H'), measure(base, 2, 'H')];
    expect(italic.advance).toBe(plain.advance);
    expect(italic.box[2] - plain.box[2]).toBeGreaterThan(0);
    expect(italic.box[0] - plain.box[0]).toBeLessThan(0);
    expect(Math.abs(italic.area / plain.area - 1)).toBeLessThan(0.02);
  });

  it('takes a cut from its own file, and what that file lacks from the regular', () => {
    const base = fontBase({ regular: made(serif), bold: made(mono) });
    expect(measure(base, 1, 'H').advance).toBe(measure(fontBase({ regular: made(mono) }), 0, 'H').advance);
    sound(base);
  });

  it('keeps the characters a document uses first when there is room for few', () => {
    const base = fontBase({ regular: made(serif) }, { maxChars: 98, sample: 'Łódź 世界' });
    expect(base.chars).toHaveLength(98);
    for (const c of 'Łóź') expect(base.chars).toContain(c.codePointAt(0));
    expect(base.chars).not.toContain(0x4e16);
  });

  it('makes an unusual em 1000, and keeps the shapes', () => {
    const small = patched(made(mono), 'head', (v) => v.setUint16(18, 4000));
    const base = fontBase({ regular: small });
    expect(base.unitsPerEm).toBe(1000);
    expect(Math.abs(measure(base, 0, 'H').advance - 150)).toBeLessThanOrEqual(1);
  });
});

describe('what a font says about itself', () => {
  it('its name, its maker, and whether it may be changed', () => {
    const font = made(mono);
    const facts = readFacts(font);
    expect(facts).toMatchObject({ family: 'Test Face', style: 'Regular', weight: 400, italic: false, variable: false, copyright: 'Copyright Test', mayChange: true });
    expect(facts.licence).toContain('Open Font License');
    expect(facts.licenceUrl).toContain('https://');
    const with_ = (rights: number): boolean => readFacts(patched(font, 'OS/2', (v) => v.setUint16(8, rights))).mayChange;
    expect([0, 2, 4, 8, 0x100, 0x200].map(with_)).toEqual([true, false, true, true, false, false]);
  });
});

describe('outlines of an .otf', () => {
  const box = [...num(50, 0), 21, ...num(500), 6, ...num(700), 7, ...num(-500), 6, 14];
  const end = [14];
  const letters: Record<string, number[]> = {
    // A width in front, then lines that take turns.
    B: [...num(20, 50, 0), 21, ...num(500, 700, -500), 6, 14],
    // The same box from a subroutine of the font's own, and from one shared by all.
    C: [...num(50, 0), 21, ...num(-107), 10, 14],
    D: [...num(50, 0), 21, ...num(-107), 29, 14],
    // Hints first: three of them and one byte that picks some, which must not be read as drawing.
    E: [...num(0, 20, 30, 20), 18, ...num(0, 40), 19, 0xe0, ...num(50, 0), 21, ...num(500, 700, -500), 6, 14],
    // A circle of four cubic curves.
    O: [...num(300, 0), 21, ...num(166, 0, 134, 134, 0, 166), 8, ...num(0, 166, -134, 134, -166, 0), 8, ...num(-166, 0, -134, -134, 0, -166), 8, ...num(0, -166, 134, -134, 166, 0), 8, 14],
    // The same circle by the two operators that leave the noughts out.
    Q: [...num(300, 0), 21, ...num(166, 134, 134, 166, 166, -134, 134, -166, -166, -134, -134, -166, -166, 134, -134, 166), 31, 14],
    // A flex: two shallow curves that make one edge.
    F: [...num(50, 0), 21, ...num(100, 150, 10, 100, 100, 50, 0), 12, 34, ...num(700, -500), 7, 14],
    // Sums before drawing: 25 x 2 = 50.
    G: [...num(25, 2), 12, 24, ...num(0), 21, ...num(500, 700, -500), 6, 14],
  };
  const font = cffFont(letters, box, [[...num(500, 700, -500), 6, 11]], [[...num(500, 700, -500), 6, 11]]);
  const base = fontBase({ regular: font });

  it('draws a box the same in every way it can be written', () => {
    for (const c of 'ABCDEG') expect(measure(base, 0, c), c).toEqual({ advance: 600, box: [50, 0, 550, 700], area: 350000 });
  });

  it('turns cubic curves into quadratic ones within a thousandth of the em', () => {
    for (const c of 'OQ') {
      const o = measure(base, 0, c);
      expect(o.box).toEqual([0, 0, 600, 600]);
      expect(Math.abs(o.area / (Math.PI * 300 * 300) - 1)).toBeLessThan(0.004);
    }
    const f = measure(base, 0, 'F');
    expect(f.box[1]).toBe(0);
    expect(f.box[2]).toBe(550);
  });

  it('makes the other cuts from them', () => {
    expect(base.mono).toBe(true);
    expect(measure(base, 1, 'O').area).toBeGreaterThan(measure(base, 0, 'O').area);
    expect(contours(base.cuts[0]?.[0]?.data as Uint8Array)).toEqual([]);
  });

  it('says so when a letter calls itself for ever', () => {
    const loop = cffFont({}, [...num(50, 0), 21, ...num(-107), 10, ...end], [[...num(-107), 10, 11]], []);
    expect(() => fontBase({ regular: loop })).toThrow(FontProblem);
  });
});

describe('files that are not usable', () => {
  it('says what is wrong with a file that is no font', async () => {
    for (const bytes of [new Uint8Array(0), new Uint8Array(5), new TextEncoder().encode('<html>This is a web page</html>')]) {
      await expect(openFont(bytes)).rejects.toThrow(FontProblem);
      expect(() => fontBase({ regular: bytes })).toThrow(FontProblem);
      expect(() => readFacts(bytes)).toThrow(FontProblem);
    }
  });

  it('says so when there are no Latin letters', () => {
    const font = patched(made(mono), 'cmap', (v) => {
      for (let i = 0; i < v.getUint16(2); i++) v.setUint16(4 + i * 8, 9); // a platform nobody knows
    });
    expect(() => fontBase({ regular: font })).toThrow(FontProblem);
  });

  it('ends in a FontProblem or a base for a cut or spoiled file, and soon', () => {
    const whole = [made(mono), cffFont({}, [...num(50, 0), 21, ...num(500, 700, -500), 6, 14], [], [])];
    let seed = 11;
    const pick = (n: number): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) % n;
    const start = Date.now();
    let problems = 0;
    for (let i = 0; i < 160; i++) {
      let bad = (whole[i % 2] as Uint8Array).slice();
      if (i % 5 === 0) bad = bad.slice(0, pick(bad.length));
      else for (let k = 0; k < 8; k++) bad[pick(k % 2 ? bad.length : 1200) % bad.length] = [0, 255, 127, 128, pick(256)][pick(5)] as number;
      try {
        readFacts(bad);
        fontBase({ regular: bad }, { maxChars: 95 });
      } catch (err) {
        expect(err).toBeInstanceOf(FontProblem);
        problems++;
      }
    }
    expect(problems).toBeGreaterThan(20);
    expect(Date.now() - start).toBeLessThan(20_000);
  });
});

describe('packed files', () => {
  it('packs a font for the web, and reads it back', async () => {
    const font = made(mono);
    const woff = await toWoff(font);
    expect(woff.length).toBeLessThan(font.length * 0.6);
    expect(new DataView(woff.buffer).getUint32(8)).toBe(woff.length);
    expect(readFacts(await openFont(woff)).family).toBe(readFacts(font).family);
    const tables = (b: Uint8Array): Map<string, string> => {
      const v = new DataView(b.buffer, b.byteOffset);
      return new Map(Array.from({ length: v.getUint16(4) }, (_, i) => [String.fromCharCode(...b.subarray(12 + i * 16, 16 + i * 16)), b.slice(v.getUint32(20 + i * 16), v.getUint32(20 + i * 16) + v.getUint32(24 + i * 16)).join()]));
    };
    expect(tables(await openFont(woff))).toEqual(tables(font));
  });

  it('unpacks a .woff', async () => {
    const font = made(mono);
    const v = new DataView(font.buffer, font.byteOffset);
    const n = v.getUint16(4);
    const rows: { tag: string; packed: Uint8Array; size: number }[] = [];
    for (let i = 0; i < n; i++) {
      const row = 12 + i * 16;
      const raw = font.slice(v.getUint32(row + 8), v.getUint32(row + 8) + v.getUint32(row + 12));
      const packed = new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      rows.push({ tag: String.fromCharCode(...font.subarray(row, row + 4)), packed: packed.length < raw.length ? packed : raw, size: raw.length });
    }
    const out = new Bytes().tag('wOFF').u32(0x00010000, 0).u16(n, 0).u32(font.length, 0, 0, 0, 0, 0, 0);
    let at = 44 + n * 20;
    for (const r of rows) {
      out.tag(r.tag).u32(at, r.packed.length, r.size, 0);
      at += (r.packed.length + 3) & ~3;
    }
    for (const r of rows) out.bytes(r.packed).pad(4);
    const opened = await openFont(out.done());
    expect(fontBase({ regular: opened })).toEqual(fontBase({ regular: font }));
    await expect(openFont(out.done().slice(0, 9000))).rejects.toThrow(FontProblem);
  });

  const inter = web('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2');
  it.skipIf(!inter)('unpacks a .woff2 and moves a variable font along its weights', async () => {
    const font = await openFont(inter as Uint8Array, { brotli });
    expect(readFacts(font)).toMatchObject({ variable: true, mayChange: true });
    const base = fontBase({ regular: font });
    sound(base);
    // fontTools: advance, bounds and area at 400 and at 700.
    const said: [number, string, number, number[], number][] = [
      [0, 'a', 1150, [90, -26, 992, 1132], 549742],
      [0, '@', 1978, [122, -395, 1856, 1438], 1194005],
      [1, 'a', 1188.88, [68.4, -21.7, 1061.1, 1132], 765607],
      [1, 'R', 1345, [134.6, 0, 1302.4, 1490], 1188342],
      [1, 'é', 1219.92, [81.3, -21.8, 1142.6, 1571], 872178],
      [1, '@', 2080.6, [93.9, -427.9, 1986.7, 1479], 1794287],
    ];
    for (const [cut, c, advance, box, area] of said) {
      const m = measure(base, cut, c);
      expect(Math.abs(m.advance - advance), `${c} ${cut}`).toBeLessThanOrEqual(0.5);
      m.box.forEach((x, i) => expect(Math.abs(x - (box[i] as number)), `${c} ${cut} ${i}`).toBeLessThanOrEqual(1.1));
      expect(Math.abs(m.area / area - 1), `${c} ${cut}`).toBeLessThan(0.002);
    }
  });

  it.skipIf(!inter)('says so where .woff2 cannot be unpacked, or is spoiled', async () => {
    await expect(openFont(inter as Uint8Array, { brotli: () => new Uint8Array(40) })).rejects.toThrow(FontProblem);
    await expect(openFont((inter as Uint8Array).slice(0, 4000), { brotli })).rejects.toThrow(FontProblem);
  });

  const plex = ['woff', 'woff2'].map((k) => web(`@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-normal.${k}`));
  it.skipIf(!plex[0] || !plex[1])('gets the same letters from a .woff and a .woff2', async () => {
    const [a, b] = await Promise.all(plex.map((f) => openFont(f as Uint8Array, { brotli })));
    expect(fontBase({ regular: a as Uint8Array }).cuts).toEqual(fontBase({ regular: b as Uint8Array }).cuts);
  });
});

describe('fonts Windows comes with', () => {
  const cases: [name: string, mono: boolean][] = [['arial.ttf', false], ['consola.ttf', true], ['georgia.ttf', false], ['segoeui.ttf', false], ['cambria.ttc', false]];
  for (const [name, fixed] of cases) {
    const file = windows(name);
    it.skipIf(!file)(name, async () => {
      const base = fontBase({ regular: await openFont(file as Uint8Array) });
      sound(base);
      bolder(base);
      expect(base.mono).toBe(fixed);
      expect(base.chars.length).toBeGreaterThan(400);
      expect(made(base).length).toBeGreaterThan(20_000);
    });
  }

  const four = ['arial.ttf', 'arialbd.ttf', 'ariali.ttf', 'arialbi.ttf'].map(windows);
  it.skipIf(four.some((f) => !f))('uses the real bold and italic when they are given', () => {
    const [regular, bold, italic, boldItalic] = four as [Uint8Array, Uint8Array, Uint8Array, Uint8Array];
    const files: FontFiles = { regular, bold, italic, boldItalic };
    const base = fontBase(files);
    sound(base);
    expect(measure(base, 1, 'a')).toEqual(measure(fontBase({ regular: bold }), 0, 'a'));
    expect(measure(base, 2, 'a')).toEqual(measure(fontBase({ regular: italic }), 0, 'a'));
    expect(measure(base, 3, 'a')).toEqual(measure(fontBase({ regular: boldItalic }), 0, 'a'));
  });

  const variable = windows('bahnschrift.ttf');
  it.skipIf(!variable)('bahnschrift.ttf, a variable font', () => {
    const base = fontBase({ regular: variable as Uint8Array });
    sound(base);
    expect(readFacts(variable as Uint8Array).variable).toBe(true);
    // Its own bold: heavier than the regular, and taller by nothing.
    const [plain, bold] = [measure(base, 0, 'H'), measure(base, 1, 'H')];
    expect(bold.area).toBeGreaterThan(plain.area * 1.2);
    expect(bold.box[3]).toBe(plain.box[3]);
  });
});
