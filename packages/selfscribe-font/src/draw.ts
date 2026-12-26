// Text that draws itself. A run of letters (what a rule with `draw bar` holds) becomes a bar, a
// chart, a switch or a row of keys, by substitution alone: the text stays what was typed, so it
// can be selected, copied and searched, and it redraws as it is written.
//
// Numbers are read digit by digit into one invisible glyph that stands for the value (`value`).
// What one number has to know about another (the largest of a list, the start of a time span)
// travels in carriers: invisible mark glyphs beside the numbers, which lookups can walk without
// seeing the letters between.

import type { Glyphs, Lookup, Subtable } from './gsub.js';
import { arc, band, box, disc, hole, path, pill, polygon, ring, slice, star, stroke, type Contour } from './shapes.js';

/** What a part of a drawing is coloured with: the text's colour, a faint one, and so on. */
export type Ink = 'ink' | 'ghost' | 'edge' | 'good' | 'bad' | 'page' | { of: number } | readonly [r: number, g: number, b: number];

/** What the font file offers a drawing. */
export interface Canvas {
  em: number;
  cap: number;
  ascent: number;
  descent: number;
  /** The run's letters, as they are drawn there. */
  letters: ReadonlyMap<string, number>;
  /** The bare outline of a letter, regular or bold. */
  face(char: string, bold?: boolean): number | null;
  advance(glyph: number): number;
  outline(key: string, advance: number, contours: readonly Contour[]): number;
  /** Outlines on top of each other, the first at the back. */
  stack(key: string, advance: number, layers: readonly (readonly [glyph: number, ink: Ink])[]): number;
  /** An outline smaller or larger, lifted, moved right, with a width of its own. */
  placed(glyph: number, scale: number, raise: number, right: number, advance: number): number;
  /** New invisible glyphs, in a row. */
  blanks(n: number): number[];
  /** New invisible carriers, in a row. */
  carriers(n: number): number[];
  /** Adds a lookup the feature runs. */
  run(l: Lookup): void;
  /** Adds a lookup that chains call. */
  sub(l: Lookup): number;
  /** What the drawings of one font share. */
  shared: Map<string, unknown>;
}

export interface Drawing {
  name: string;
  title: string;
  /** What to type, and what it is for. */
  sample: string;
  about: string;
}

/** Drawings that end up as words or figures in a sentence, so they come with book letters too. */
export const SERIF_DRAWINGS: readonly string[] = ['change', 'clock', 'sum', 'metric', 'imperial', 'roman', 'sort'];

/** Every drawing, in the order lists show them. `draw NAME` in a rule asks for one. */
export const DRAWINGS: readonly Drawing[] = [
  { name: 'bar', title: 'Progress bar', sample: '#####---', about: 'Marks, a percentage or a fraction as a bar: `#####---`, `40%`, `7/10`.' },
  { name: 'slider', title: 'Slider', sample: '40%', about: 'A percentage or a fraction on a track with a knob.' },
  { name: 'pie', title: 'Pie', sample: '40%', about: 'A percentage or a fraction as a slice of a pie.' },
  { name: 'ring', title: 'Ring', sample: '3/4', about: 'A percentage or a fraction as part of a ring.' },
  { name: 'bars', title: 'Bar chart', sample: '7 6 8 5 7 4 9', about: 'Numbers as bars, to the scale of the largest.' },
  { name: 'line', title: 'Line chart', sample: '3 5 4 8 6 9', about: 'Numbers as a line, to the scale of the largest.' },
  { name: 'heat', title: 'Heat map', sample: '1 4 2 8 5 7', about: 'Numbers as cells, darker for more.' },
  { name: 'change', title: 'Change', sample: '+12%', about: 'Up is green with an arrow, down is red.' },
  { name: 'stars', title: 'Stars', sample: '4/5', about: 'A rating: `4/5`, `3.5/5`, or `***..`.' },
  { name: 'dots', title: 'Dots', sample: '7/10', about: 'A small fraction as dots: `7/10`, or a number alone.' },
  { name: 'tick', title: 'Tick boxes', sample: '[x] [ ] (o) ( )', about: '`[x]` and `[ ]` as boxes, `(o)` and `( )` as round ones.' },
  { name: 'switch', title: 'Switch', sample: 'on', about: '`on` and `off`, `yes` and `no`, `[x]` and `[ ]` as a switch.' },
  { name: 'track', title: 'Track', sample: 'idea > [draft] > done', about: 'Steps joined by a line, the one in brackets being where things are.' },
  { name: 'tabs', title: 'Tabs', sample: '[Day] Week Month', about: 'A row of tabs, the one in brackets being open.' },
  { name: 'keys', title: 'Keys', sample: 'Ctrl+Shift+P', about: 'Key names as keys of a keyboard.' },
  { name: 'swatch', title: 'Colour', sample: '#0b7a75', about: 'A colour code with its colour beside it.' },
  { name: 'cover', title: 'Cover', sample: 'the butler', about: 'Covered up, but still there to copy.' },
  { name: 'tally', title: 'Tally', sample: '13', about: 'A number, or `|||||||`, as strokes in fives.' },
  { name: 'beats', title: 'Beats', sample: 'x--x--x-', about: 'A drum pattern: `x` is a hit, `X` a hard one, `-` a rest.' },
  { name: 'chords', title: 'Chords', sample: 'Am C G', about: 'Guitar chords with their shape beside them.' },
  { name: 'knit', title: 'Knitting', sample: 'kkppkkoo', about: 'A row of stitches: `k` knit, `p` purl, `o` a hole, `-` none.' },
  { name: 'dice', title: 'Dice', sample: '5 3', about: 'The numbers 1 to 6 as dice.' },
  { name: 'clock', title: 'Clock', sample: '14:30', about: 'A time with its clock face.' },
  { name: 'hours', title: 'Hours', sample: '9:00-17:30', about: 'From one time to another, on the bar of a day.' },
  { name: 'sum', title: 'Sum', sample: '347 + 589 =', about: 'Whole numbers added, taken away, multiplied or divided: the answer follows the `=`.' },
  { name: 'metric', title: 'Metric', sample: '26.2 miles', about: 'Miles, feet, pounds, gallons and °F shown in metric.' },
  { name: 'imperial', title: 'Imperial', sample: '42 km', about: 'Kilometres, metres, kilos, litres and °C shown in imperial.' },
  { name: 'roman', title: 'Roman numerals', sample: '2 14 99', about: 'Numbers up to 999 in Roman numerals.' },
  { name: 'morse', title: 'Morse', sample: 'sos', about: 'Letters and digits in Morse code.' },
  { name: 'sort', title: 'Sort', sample: '31415926', about: 'The digits of a number put in order.' },
];

/** Bits of a lookup's flag: what it does not see. */
const LETTERS = 0x0008; // no marks at all: the letters only
const WITH_CARRIERS = 0x0200; // letters and carriers, none of the other marks
const CARRIERS = 0x0202; // carriers only

const DIGIT = '0123456789';
const CHORDS: Record<string, readonly (number | null)[]> = {
  C: [null, 3, 2, 0, 1, 0], D: [null, null, 0, 2, 3, 2], E: [0, 2, 2, 1, 0, 0], F: [1, 3, 3, 2, 1, 1], G: [3, 2, 0, 0, 0, 3], A: [null, 0, 2, 2, 2, 0], B: [null, 2, 4, 4, 4, 2],
  Am: [null, 0, 2, 2, 1, 0], Bm: [null, 2, 4, 4, 3, 2], Cm: [null, 3, 1, 0, 1, 3], Dm: [null, null, 0, 2, 3, 1], Em: [0, 2, 2, 0, 0, 0], Fm: [1, 3, 3, 1, 1, 1], Gm: [3, 1, 0, 0, 3, 3],
  A7: [null, 0, 2, 0, 2, 0], B7: [null, 2, 1, 2, 0, 2], C7: [null, 3, 2, 3, 1, 0], D7: [null, null, 0, 2, 1, 2], E7: [0, 2, 0, 1, 0, 0], G7: [3, 2, 0, 0, 0, 1],
  Cmaj7: [null, 3, 2, 0, 0, 0], Dmaj7: [null, null, 0, 2, 2, 2], Fmaj7: [null, null, 3, 2, 1, 0], Gmaj7: [3, 2, 0, 0, 0, 2], Am7: [null, 0, 2, 0, 1, 0], Dm7: [null, null, 0, 2, 1, 1], Em7: [0, 2, 0, 0, 0, 0],
  Dsus4: [null, null, 0, 2, 3, 3], Asus4: [null, 0, 2, 2, 3, 0], Esus4: [0, 2, 2, 2, 0, 0], Cadd9: [null, 3, 2, 0, 3, 0],
  'C#m': [null, 4, 2, 1, 2, 0], 'F#m': [2, 4, 4, 2, 2, 2], 'F#': [2, 4, 4, 3, 2, 2], 'G#m': [4, 6, 6, 4, 4, 4], Bb: [null, 1, 3, 3, 3, 1], Eb: [null, null, 1, 3, 4, 3], Ab: [4, 3, 1, 1, 1, 4],
};

/** One number a glyph can stand for, and the glyphs drawn for the values of a drawing. */
const MOST = 999;
/** Tops a list of numbers is measured against, so its bars fill the height. */
const SCALES = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000, 15000, 20000, 30000, 50000, 70000, 100000, 200000, 300000, 500000, 1000000, 2000000, 5000000, 10000000];
const LOWEST = -999;
const HIGHEST = 9801;

class Run {
  private readonly singles: Map<string, number>;
  readonly digits: number[];
  readonly gone: number;
  readonly value: number[];
  /** The last digit of a number past 999. */
  readonly over: number[];
  /** Numbers past 999 to two figures: 1000, 1100 … 9900, 10000, 11000 … */
  readonly large: number[];
  /** 1000 to 9999 by ten (`four[(n / 100 - 10) * 10 + last digit]`), where the digits must come back. */
  readonly four: number[];
  readonly decimal: number[];
  /** Everything the run is made of so far, to see where it starts and ends. */
  private readonly own: Set<number>;

  constructor(readonly c: Canvas) {
    this.singles = this.share('singles', () => new Map<string, number>());
    this.digits = [...DIGIT].map((d) => c.letters.get(d) ?? 0);
    this.gone = this.share('gone', () => c.blanks(1)[0] as number);
    this.value = this.share('value', () => c.blanks(MOST + 1));
    this.over = this.share('over', () => c.blanks(10));
    this.large = this.share('large', () => c.blanks(360));
    this.four = this.share('four', () => c.blanks(900));
    this.decimal = this.share('decimal', () => c.blanks(10));
    this.own = new Set(c.letters.values());
  }

  share<T>(key: string, make: () => T): T {
    let v = this.c.shared.get(key) as T | undefined;
    if (v === undefined) this.c.shared.set(key, (v = make()));
    return v;
  }

  /** The glyphs of some characters; those the font has not are left out. */
  of(chars: string | readonly string[]): number[] {
    return [...chars].flatMap((ch) => this.c.letters.get(ch) ?? []);
  }

  all(): number[] {
    return [...this.own];
  }

  add(glyphs: Iterable<number>): void {
    for (const g of glyphs) this.own.add(g);
  }

  single(map: ReadonlyMap<number, number>): number {
    const known = this.share('single maps', () => new Map<ReadonlyMap<number, number>, number>());
    let at = known.get(map);
    if (at !== undefined) return at;
    // Glyphs in a row that all move by the same step are one part of the key.
    let key = '';
    let [from, last, step] = [-1, -1, 0];
    for (const [g, to] of map) {
      if (g === last + 1 && to - g === step) {
        last = g;
        continue;
      }
      if (from >= 0) key += `${from}-${last}+${step};`;
      [from, last, step] = [g, g, to - g];
    }
    key += `${from}-${last}+${step}`;
    at = this.singles.get(key);
    if (at === undefined) this.singles.set(key, (at = this.c.sub({ type: 1, subtables: [{ kind: 'single', map }] })));
    known.set(map, at);
    return at;
  }

  many(map: ReadonlyMap<number, readonly number[]>): number {
    return this.c.sub({ type: 2, subtables: [{ kind: 'multiple', map }] });
  }

  /** One place of a chain: what stands around it, and what it becomes (null: it stays). */
  at(before: Glyphs[], input: Glyphs, after: Glyphs[], to: ReadonlyMap<number, number> | number | null): Subtable | null {
    if (!input.length || before.some((g) => !g.length) || after.some((g) => !g.length)) return null;
    const lookup = to === null ? null : typeof to === 'number' ? to : this.single(to);
    return { kind: 'chain', before, input: [input], after, apply: lookup === null ? [] : [{ at: 0, lookup }] };
  }

  chain(flag: number, subtables: readonly (Subtable | null)[]): void {
    const real = subtables.filter((s): s is Subtable => s !== null);
    if (real.length) this.c.run({ type: 6, flag, subtables: real });
  }

  back(flag: number, subtables: readonly { after: Glyphs[]; map: ReadonlyMap<number, number> }[]): void {
    const real = subtables.filter((s) => s.map.size && s.after.every((g) => g.length));
    if (real.length) this.c.run({ type: 8, flag, subtables: real.map((s) => ({ kind: 'reverse', before: [], ...s })) });
  }

  map(m: ReadonlyMap<number, number>, flag = LETTERS): void {
    if (m.size) this.c.run({ type: 1, flag, subtables: [{ kind: 'single', map: m }] });
  }

  /** A lookup that writes one glyph as several, wherever it stands. */
  expand(m: ReadonlyMap<number, readonly number[]>, flag = LETTERS): void {
    // A subtable holds 64 KB, so a long list is several.
    const list = [...m].sort((a, b) => a[0] - b[0]);
    const subtables: Subtable[] = [];
    for (let i = 0; i < list.length; i += 2500) subtables.push({ kind: 'multiple', map: new Map(list.slice(i, i + 2500)) });
    if (list.length) this.c.run({ type: 2, flag, subtables });
  }

  to(from: Glyphs, g: number): Map<number, number> {
    return new Map(from.map((x) => [x, g]));
  }

  /** A word as typed, in small letters, with a capital, or all in capitals; `apply` is its first letter. */
  word(spellings: readonly string[], to: number): (Subtable | null)[] {
    const letter = this.of([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ']);
    const all = new Set(spellings.flatMap((s) => [s, s.toLowerCase(), s.toUpperCase(), (s[0] ?? '').toUpperCase() + s.slice(1).toLowerCase()]));
    return [...all].flatMap((s) => {
      const input = [...s].map((ch) => this.of([ch]));
      if (input.some((g) => !g.length)) return [];
      const alpha = /[a-z]/i.test(s.at(-1) ?? '');
      const first = this.single(this.to(input[0] as number[], to));
      const rest = this.single(this.to([...new Set(input.slice(1).flat())], this.gone));
      const apply = [{ at: 0, lookup: first }, ...input.slice(1).map((_g, i) => ({ at: i + 1, lookup: rest }))];
      return [
        ...(alpha ? [{ kind: 'chain', before: [], input, after: [letter], apply: [] } as Subtable] : []),
        ...(/[a-z]/i.test(s[0] ?? '') ? [{ kind: 'chain', before: [letter], input, after: [], apply: [] } as Subtable] : []),
        { kind: 'chain', before: [], input, after: [], apply } as Subtable,
      ];
    });
  }

  // ------------------------------------------------------------------ numbers
  /** Reads every number: its last digit becomes its value, the digits after a point are kept apart. */
  numbers(past: 'none' | 'large' | 'four' = 'none', comma: Glyphs = []): void {
    const { value: V, decimal: K, over: O, large: B } = this;
    const any = [...V, ...O, ...B, ...this.four];
    const from = (before: number[]): Glyphs[][] => (comma.length ? [[before], [comma, before]] : [[before]]);
    // Every run's digits are read as the same ten, so the lookups that read them are shared.
    const D = this.share('digits', () => this.c.blanks(10));
    this.map(mapOf(this.digits, (_g, d) => D[d] as number));
    const upTo = (f: (d: number) => number): Map<number, number> => new Map(D.map((g, d) => [g, V[f(d)] as number]));
    const point = this.of('.');
    const tens: (Subtable | null)[] = [];
    for (let a = 1; a <= 99; a++) for (const b of from([V[a] as number])) tens.push(this.at(b, D, [], upTo((d) => a * 10 + d)));
    this.chain(LETTERS, [
      this.at([K], D, [], new Map(D.map((g, d) => [g, K[d] as number]))),
      this.at([point, any], D, [], new Map(D.map((g, d) => [g, K[d] as number]))),
      ...tens,
      ...(past === 'large'
        ? [
            ...Array.from({ length: 90 }, (_, i) => this.at([V.slice(100 + i * 10, 110 + i * 10)], D, [], this.to(D, B[i] as number))),
            ...B.slice(0, 270).map((g, i) => this.at([[g]], D, [], this.to(D, B[i + 90] as number))),
            this.at([B.slice(270)], D, [], this.to(D, B[359] as number)),
          ]
        : [
            ...(past === 'four' ? Array.from({ length: 90 }, (_, i) => from(V.slice(100 + i * 10, 110 + i * 10)).map((b) => this.at(b, D, [], new Map(D.map((g, d) => [g, this.four[i * 10 + d] as number]))))).flat() : []),
            ...from([...V.slice(100), ...O, ...this.four]).map((b) => this.at(b, D, [], new Map(D.map((g, d) => [g, O[d] as number])))),
          ]),
      this.at([], D, [], upTo((d) => d)),
    ]);
  }

  /** The digits before a number's last are what they were, or nothing. */
  firstDigits(show: boolean): void {
    const any = [...this.value, ...this.over, ...this.large, ...this.four];
    this.chain(LETTERS, [this.at([], any, [any], this.shown(show))]);
  }

  private shown(show: boolean): Map<number, number> {
    const last = (list: number[]): [number, number][] => list.map((g, v) => [g, show ? (this.digits[v % 10] as number) : this.gone]);
    return new Map([...last(this.value), ...last(this.over), ...last(this.four), ...this.large.map((g): [number, number] => [g, this.gone])]);
  }

  /** What is left of the numbers goes back to digits, or goes. */
  lastDigits(show: boolean): void {
    this.map(new Map([...this.shown(show), ...this.decimal.map((g, d): [number, number] => [g, show ? (this.digits[d] as number) : this.gone])]));
  }

  // ------------------------------------------------------------------ ends of a run
  /** Glyphs of the first kind get a glyph before the first of a row and after the last. */
  ends(of: Glyphs, start: number, end: number): void {
    const first = this.many(new Map(of.map((g) => [g, [start, g]])));
    const last = this.many(new Map(of.map((g) => [g, [g, end]])));
    const near = [...of, this.gone];
    this.chain(LETTERS, [this.at([near], of, [], null), this.at([], of, [], first)]);
    this.chain(LETTERS, [this.at([], of, [near], null), this.at([], of, [], last)]);
  }
}

type Draw = (r: Run) => void;

const mapOf = <T>(from: readonly number[], f: (g: number, i: number) => T): Map<number, T> => new Map(from.map((g, i) => [g, f(g, i)]));

/** A share of a whole, drawn after the number: `40%`, `7/10`, `3 of 4`. */
function level(name: string, glyph: (r: Run, part: number) => number): Draw {
  return (r) => {
    const { c, value: V } = r;
    const G = Array.from({ length: 101 }, (_, v) => glyph(r, v / 100));
    const P = r.share('level %', () => c.blanks(101));
    const W = r.share('level /', () => c.blanks(101));
    const pct = r.of('%');
    const slash = r.of('/');
    const space = r.of(' ');
    const [o, f] = [r.of('o'), r.of('f')];
    // `1,200/2,000`: the commas that only group digits look the same and are read past.
    const comma = r.of(',');
    const group = comma.length ? [c.stack('comma', c.advance(comma[0] as number), [[c.face(',') ?? (comma[0] as number), 'ink']])] : [];
    const d3 = [r.digits, r.digits, r.digits];
    if (group.length) r.chain(LETTERS, [r.at([], comma, [...d3, r.digits], null), r.at([r.digits], comma, d3, r.to(comma, group[0] as number))]);
    r.numbers('four', group);
    // Before a comma stands a number that is only the start of one.
    if (group.length) r.chain(LETTERS, [r.at([], V, [group], mapOf(V, (_g, v) => r.digits[v % 10] as number))]);
    r.firstDigits(true);
    const small = V.slice(0, 101);
    const hundreds = V.slice(101);
    const any = [...V, ...r.over, ...r.four];
    // Past 100 a fraction is worked out in tens.
    const H = r.share('level tens', () => c.blanks(101));
    const tens = r.many(mapOf(hundreds, (_g, i) => [r.digits[(i + 101) % 10] as number, H[Math.round((i + 101) / 10)] as number]));
    // The second number of a fraction is followed by a copy of itself, which then looks back.
    const Q = r.share('level hundreds', () => c.blanks(90));
    const fours = r.many(mapOf(r.four, (_g, i) => [r.digits[i % 10] as number, Q[Math.floor(i / 10)] as number]));
    const twice = r.many(mapOf(small, (_g, v) => [r.digits[v % 10] as number, W[v] as number]));
    const alone = r.many(mapOf(small, (g, v) => [g, G[v] as number]));
    // The first digits of the number may stand between.
    const before: Glyphs[][] = [[], [r.digits], [r.digits, r.digits], ...(group.length ? [[r.digits, r.digits, group, r.digits]] : []), [r.digits, r.digits, r.digits]];
    r.chain(LETTERS, [
      ...before.flatMap((d) => [[slash, any], [space, f, o, space, any]].flatMap((from) => [r.at([...d, ...from], small, [], twice), r.at([...d, ...from], hundreds, [], tens), r.at([...d, ...from], r.four, [], fours)])),
      r.at([], any, [slash], null),
      r.at([], any, [space, o, f], null),
      r.at([], any, [pct], null),
      r.at([], any, [r.of('.')], null),
      r.at([[...slash, ...r.digits, ...group]], any, [], null),
      r.at([], small, [], alone),
    ]);
    const share = (a: number): Map<number, number> => mapOf(W, (_g, b) => P[b === 0 ? 0 : Math.round((Math.min(a, b) / b) * 100)] as number);
    r.chain(LETTERS, [
      ...V.slice(0, 101).flatMap((g, a) => before.flatMap((d) => [r.at([r.digits, ...d, slash, [g]], W, [], share(a)), r.at([r.digits, ...d, space, f, o, space, [g]], W, [], share(a))])),
      r.at([], W, [], r.to(W, P[100] as number)),
    ]);
    const inTens = (a: number): Map<number, number> => mapOf(H, (_g, b) => P[b === 0 ? 0 : Math.round((Math.min(a, b) / b) * 100)] as number);
    r.chain(
      LETTERS,
      Array.from({ length: 101 }, (_, k) => V.slice(Math.max(0, k * 10 - 5), k * 10 + 5)).flatMap((g, k) =>
        before.flatMap((d) => [r.at([r.digits, ...d, slash, g], H, [], inTens(k)), r.at([r.digits, ...d, space, f, o, space, g], H, [], inTens(k))]),
      ),
    );
    const mantissa = (k: number): Glyphs => (k < 10 ? V.slice(Math.max(0, k * 100 - 50), k * 100 + 50) : [...(k === 10 ? V.slice(950) : []), ...r.four.slice((k - 10) * 10, (k - 9) * 10)]);
    const inHundreds = (a: number): Map<number, number> => mapOf(Q, (_g, b) => P[Math.round((Math.min(a, b + 10) / (b + 10)) * 100)] as number);
    r.chain(
      LETTERS,
      Array.from({ length: 100 }, (_, k) => mantissa(k)).flatMap((g, k) => before.flatMap((d) => [r.at([r.digits, ...d, slash, g], Q, [], inHundreds(k)), r.at([r.digits, ...d, space, f, o, space, g], Q, [], inHundreds(k))])),
    );
    // `40%`: a note after the sign takes the number's value.
    const [after] = r.share('level sign', () => c.blanks(1)) as [number];
    if (pct.length) r.expand(mapOf(pct, (g) => [g, after]));
    const to = (v: number): Map<number, number> => new Map([[after, P[Math.min(100, v)] as number]]);
    r.chain(LETTERS, [
      ...V.slice(0, 100).flatMap((g, v) => [r.at([pct, [g]], [after], [], to(v)), r.at([pct, r.decimal, r.of('.'), [g]], [after], [], to(v))]),
      r.at([pct, [...V.slice(100), ...r.over]], [after], [], to(100)),
      r.at([pct, r.decimal, r.of('.'), [...V.slice(100), ...r.over]], [after], [], to(100)),
      r.at([], [after], [], new Map([[after, r.gone]])),
    ]);
    r.map(mapOf(P, (_g, v) => G[v] as number));
    r.lastDigits(true);
    void name;
  };
}

// ---------------------------------------------------------------- shapes for a share
const middle = (r: Run): number => r.c.cap / 2;
const key = (...x: (string | number)[]): string => x.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)).join(' ');

function barGlyph(r: Run, part: number): number {
  const { c } = r;
  const { em } = c;
  const [gap, w, h] = [0.24 * em, 2.7 * em, 0.4 * em];
  const [y0, y1] = [middle(r) - h / 2, middle(r) + h / 2];
  const advance = Math.round(gap + w + 0.08 * em);
  const track = c.outline('bar track', advance, [pill(gap, y0, gap + w, y1, h / 2)]);
  if (part <= 0) return c.stack('bar 0', advance, [[track, 'ghost']]);
  const fill = c.outline(key('bar', part), advance, [pill(gap, y0, gap + Math.max(h * 0.5, w * part), y1, h / 2)]);
  return c.stack(key('bar', part), advance, [[track, 'ghost'], [fill, 'ink']]);
}

function sliderGlyph(r: Run, part: number): number {
  const { c } = r;
  const { em } = c;
  const [gap, w, t, k] = [0.3 * em, 2.6 * em, 0.11 * em, 0.22 * em];
  const y = middle(r);
  const advance = Math.round(gap + w + 0.12 * em);
  const x = gap + k + (w - 2 * k) * part;
  const track = c.outline('slider track', advance, [pill(gap, y - t / 2, gap + w, y + t / 2, t / 2)]);
  const fill = c.outline(key('slider', part), advance, [pill(gap, y - t / 2, x, y + t / 2, t / 2, 0), disc(x, y, k)]);
  return c.stack(key('slider', part), advance, [[track, 'ghost'], [fill, 'ink']]);
}

function pieGlyph(r: Run, part: number): number {
  const { c } = r;
  const { em } = c;
  const [gap, R] = [0.2 * em, 0.41 * em];
  const advance = Math.round(gap + 2 * R + 0.06 * em);
  const [x, y] = [gap + R, middle(r)];
  const back = c.outline('pie back', advance, [disc(x, y, R)]);
  const cut = slice(x, y, R, part);
  return c.stack(key('pie', part), advance, [[back, 'ghost'], ...(cut.length ? [[c.outline(key('pie', part), advance, cut), 'ink'] as const] : [])]);
}

function ringGlyph(r: Run, part: number): number {
  const { c } = r;
  const { em } = c;
  const [gap, R, t] = [0.2 * em, 0.41 * em, 0.14 * em];
  const advance = Math.round(gap + 2 * R + 0.06 * em);
  const [x, y] = [gap + R, middle(r)];
  const back = c.outline('ring back', advance, ring(x, y, R, t));
  const top = Math.PI / 2;
  const cut: Contour[] = part <= 0 ? [] : part >= 1 ? ring(x, y, R, t) : [band(x, y, R, t, top, top - Math.PI * 2 * part), disc(x, y + R - t / 2, t / 2), disc(x + (R - t / 2) * Math.cos(top - Math.PI * 2 * part), y + (R - t / 2) * Math.sin(top - Math.PI * 2 * part), t / 2)];
  return c.stack(key('ring', part), advance, [[back, 'ghost'], ...(cut.length ? [[c.outline(key('ring', part), advance, cut), 'ink'] as const] : [])]);
}

/** `#####---`: a cell for each mark, joined into one bar with round ends. */
const cells: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const [w, h] = [Math.round(0.4 * em), 0.4 * em];
  const [y0, y1] = [middle(r) - h / 2, middle(r) + h / 2];
  const full = r.of('#=█■▓*');
  const none = r.of('-._░□▒·');
  const head = r.of('>');
  const cell = (filled: boolean, first: boolean, last: boolean, tip: boolean): number => {
    const back = c.outline(key('cell', +first, +last), w, [pill(0, y0, w, y1, first ? h / 2 : 0, last ? h / 2 : 0)]);
    if (!filled) return c.stack(key('cell -', +first, +last), w, [[back, 'ghost']]);
    const ink = c.outline(key('cell', +first, +(last || tip)), w, [pill(0, y0, w + (last || tip ? 0 : 0.02 * em), y1, first ? h / 2 : 0, last || tip ? h / 2 : 0)]);
    return c.stack(key('cell #', +first, +last, +tip), w, [...(tip && !last ? [[back, 'ghost'] as const] : []), [ink, 'ink']]);
  };
  const [F, E] = r.share('cells', () => [c.blanks(4), c.blanks(4)] as const); // by 1 = first, 2 = last
  const f = (i: number): number => F[i] as number;
  const e = (i: number): number => E[i] as number;
  const both = [...full, ...none];
  const start = new Map([...full.map((g): [number, number] => [g, f(0)]), ...none.map((g): [number, number] => [g, e(0)])]);
  r.chain(LETTERS, [r.at([[...F, ...E]], both, [], start), r.at([], both, [both], start), r.at([[f(0)]], head, [[...both, ...E]], r.to(head, f(0)))]);
  r.chain(LETTERS, [r.at([[...F, ...E]], [f(0), e(0)], [], null), r.at([], [f(0), e(0)], [], new Map([[f(0), f(1)], [e(0), e(1)]]))]);
  r.chain(LETTERS, [
    r.at([], [...F, ...E], [[...F, ...E]], null),
    r.at([], [...F, ...E], [], new Map([[f(0), f(2)], [e(0), e(2)], [f(1), f(3)], [e(1), e(3)]])),
  ]);
  const drawn = (tip: boolean): Map<number, number> => mapOf(F, (_g, i) => cell(true, i % 2 === 1, i > 1, tip));
  const [open, close] = [r.of('['), r.of(']')];
  r.chain(LETTERS, [r.at([], open, [[...F, ...E]], r.to(open, r.gone)), r.at([[...F, ...E]], close, [], r.to(close, r.gone))]);
  r.chain(LETTERS, [r.at([], F, [E], drawn(true)), r.at([], F, [], drawn(false))]);
  r.map(mapOf(E, (_g, i) => cell(false, i % 2 === 1, i > 1, false)));
};

/** Every number is measured against the largest: `then` gets the levels, 0 to `steps`. */
function measured(r: Run, steps: number, name: string): { levels: number[]; carriers: number[] } {
  const { c, value: V } = r;
  const M = r.share('scale', () => c.carriers(SCALES.length + 1));
  const stop = M[SCALES.length] as number;
  const scaleOf = (v: number): number => SCALES.findIndex((s) => v <= s);
  const levels = r.share(`levels ${name}`, () => c.blanks(steps + 1));
  // Every value a number can have, smallest first: 0 to 999, then to two figures.
  const A = [...V, ...r.large];
  const worth = (i: number): number => (i <= MOST ? i : (10 + ((i - MOST - 1) % 90)) * 10 ** (2 + Math.floor((i - MOST - 1) / 90)));
  // `1,200`: a comma before exactly three digits only groups them.
  const [comma, digit] = [r.of(','), r.digits];
  const grouped = r.share('grouped', () => c.carriers(1)) as [number];
  if (comma.length) r.chain(LETTERS, [r.at([], comma, [digit, digit, digit, digit], null), r.at([digit], comma, [digit, digit, digit], r.to(comma, grouped[0]))]);
  r.numbers('large');
  r.firstDigits(false);
  const point = r.of('.');
  r.chain(LETTERS, [r.at([A], point, [r.decimal], r.to(point, r.gone))]);
  r.map(r.to(r.decimal, r.gone));
  // Two charts side by side do not measure each other: a stop stands before each.
  const parts = [...r.of([...c.letters.keys()].filter((ch) => ch.charCodeAt(0) < 0x180)), ...A, r.gone];
  r.chain(LETTERS, [r.at([parts], parts, [], null), r.at([], parts, [], r.many(mapOf(parts, (g) => [stop, g])))]);
  r.expand(mapOf(A, (g, i) => [g, M[scaleOf(worth(i))] as number]));
  const lower = (b: number): Map<number, number> => r.to(M.slice(0, b), M[b] as number);
  const wide = [...SCALES.keys()].filter((b) => b > 0).reverse();
  r.chain(CARRIERS, wide.map((b) => r.at([[M[b] as number]], M.slice(0, b), [], lower(b))));
  r.back(CARRIERS, wide.map((b) => ({ after: [[M[b] as number]], map: lower(b) })));
  r.chain(
    WITH_CARRIERS,
    SCALES.map((top, b) => {
      const fits = A.filter((_g, i) => worth(i) <= top);
      return r.at([], fits, [[M[b] as number]], mapOf(fits, (_g, i) => levels[Math.round((worth(i) / top) * steps)] as number));
    }),
  );
  return { levels, carriers: M.slice(0, SCALES.length) };
}

/** The spaces and commas between numbers go once the numbers are drawn; a word before them keeps its space. */
function closeUp(r: Run, drawn: Glyphs): void {
  const gaps = r.of(' ,;[]()|');
  const near = [...drawn, r.gone];
  const text = r.of([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:']);
  r.chain(LETTERS, [r.at([text], r.of(' '), [], null), r.at([near], gaps, [text], null), r.at([near], gaps, [], r.to(gaps, r.gone)), r.at([], gaps, [[...near, ...gaps]], r.to(gaps, r.gone))]);
}

const bars: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const { levels } = measured(r, 40, 'bars');
  const w = 0.22 * em;
  const advance = Math.round(w + 0.08 * em);
  const top = Math.max(c.cap * 1.18, 0.82 * em);
  const drawn = levels.map((_g, i) => {
    const h = Math.max(0.045 * em, (top * i) / 40);
    return c.stack(key('column', i), advance, [[c.outline(key('column', i), advance, [pill(0.04 * em, 0, 0.04 * em + w, h, Math.min(0.05 * em, h / 2))]), 'ink']]);
  });
  closeUp(r, levels);
  r.map(mapOf(levels, (_g, i) => drawn[i] as number));
};

const line: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const n = 14;
  const { levels, carriers } = measured(r, n, 'line');
  const Q = r.share('points', () => c.carriers(n + 1));
  r.chain(WITH_CARRIERS, levels.map((g, i) => r.at([[g]], carriers, [], r.to(carriers, Q[i] as number))));
  closeUp(r, levels);
  r.map(r.to(levels, r.gone));
  const w = 0.5 * em;
  const t = 0.085 * em;
  const y = (i: number): number => t + ((Math.max(c.cap * 1.12, 0.8 * em) - 2 * t) * i) / n;
  const advance = Math.round(w);
  const part = (i: number, j: number): number =>
    c.stack(key('line', i, j), advance, [
      [c.outline(key('under', i, j), advance, [polygon([[0, 0], [0, y(i)], [w, y(j)], [w, 0]])]), 'ghost'],
      [c.outline(key('line', i, j), advance, path([[0, y(i)], [w, y(j)]], t)), 'ink'],
    ]);
  const last = Math.round(0.2 * em);
  r.chain(CARRIERS, Q.map((g, j) => r.at([], Q, [[g]], mapOf(Q, (_g, i) => part(i, j)))));
  r.map(mapOf(Q, (_g, i) => c.stack(key('line end', i), last, [[c.outline(key('line end', i), last, [disc(0, y(i), t * 1.25)]), 'ink']])), CARRIERS);
};

const change: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const chars = [...c.letters.keys()].filter((ch) => /[\d.,%\p{Sc}a-zA-Z]/u.test(ch) && ch.charCodeAt(0) < 0x2100);
  const from = chars.map((ch) => c.letters.get(ch) as number);
  const set = (ink: 'good' | 'bad'): number[] =>
    chars.map((ch) => {
      const f = c.face(ch, true);
      const g = c.letters.get(ch) as number;
      return f === null ? g : c.stack(key(ink, ch), c.advance(f), [[f, ink]]);
    });
  const [good, bad] = [set('good'), set('bad')];
  const w = Math.round(0.68 * em);
  const arrow = (up: boolean): number => {
    const [x0, x1, y0, y1] = [0.08 * em, 0.56 * em, middle(r) - 0.2 * em, middle(r) + 0.2 * em];
    const shape = up ? [[x0, y0], [(x0 + x1) / 2, y1], [x1, y0]] : [[x0, y1], [(x0 + x1) / 2, y0], [x1, y1]];
    return c.stack(up ? 'up' : 'down', w, [[c.outline(up ? 'up' : 'down', w, [polygon(shape as [number, number][])]), up ? 'good' : 'bad']]);
  };
  const [up, down] = [arrow(true), arrow(false)];
  const [plus, minus] = [r.of('+▲↑'), r.of('-−–▼↓')];
  const any = [...from, up, down, ...good, ...bad];
  r.chain(LETTERS, [
    r.at([any], [...plus, ...minus], [], null),
    r.at([], [...plus, ...minus], [], new Map([...plus.map((g): [number, number] => [g, up]), ...minus.map((g): [number, number] => [g, down])])),
    r.at([[up, ...good]], from, [], mapOf(from, (_g, i) => good[i] as number)),
    r.at([[down, ...bad]], from, [], mapOf(from, (_g, i) => bad[i] as number)),
  ]);
};

const stars: Draw = (r) => {
  const { c, value: V, decimal: K } = r;
  const { em } = c;
  const w = Math.round(0.92 * em);
  const [x, y, R] = [w / 2, middle(r) - 0.01 * em, 0.47 * em];
  const whole = c.outline('star', w, [star(x, y, R)]);
  const left = c.outline('star left', w, [star(x, y, R, 'left')]);
  const one = c.stack('star full', w, [[whole, 'ink']]);
  const none = c.stack('star none', w, [[whole, 'ghost']]);
  const half = c.stack('star half', w, [[whole, 'ghost'], [left, 'ink']]);
  const [full, empty] = [r.of('*★✦'), r.of('.-_☆·')];
  // A row of marks. One full stop or dash by itself is just that.
  const marks = [...full, ...empty, one, none];
  const row = new Map([...full.map((g): [number, number] => [g, one]), ...empty.map((g): [number, number] => [g, none])]);
  r.chain(LETTERS, [r.at([marks], [...full, ...empty], [], row), r.at([], [...full, ...empty], [marks], row), r.at([], full, [], row)]);
  r.numbers();
  r.firstDigits(false);
  const slash = r.of('/');
  // By twice the rating, 0 to 20, and what it is out of, 1 to 10.
  const S = r.share('rating', () => c.blanks(21 * 10));
  const at = (twice: number, of: number): number => S[twice * 10 + of - 1] as number;
  const outOf = V.slice(1, 11);
  const some = (twice: number): Map<number, number> => mapOf(outOf, (_g, i) => at(Math.min(twice, 2 * (i + 1)), i + 1));
  const [low, mid, high] = [K.slice(0, 3), K.slice(3, 8), K.slice(8)];
  r.chain(
    LETTERS,
    V.slice(0, 11).flatMap((g, a) =>
      // `4/10`: the 1 of the ten, already gone, stands between.
      [[], [[r.gone]]].flatMap((d) => [
        r.at([...d, slash, [g]], outOf, [], some(Math.min(20, a * 2))),
        r.at([...d, slash, low, r.of('.'), [g]], outOf, [], some(Math.min(20, a * 2))),
        r.at([...d, slash, mid, r.of('.'), [g]], outOf, [], some(Math.min(20, a * 2 + 1))),
        r.at([...d, slash, high, r.of('.'), [g]], outOf, [], some(Math.min(20, a * 2 + 2))),
      ]),
    ),
  );
  r.chain(LETTERS, [r.at([], r.of('.'), [K], r.to(r.of('.'), r.gone))]);
  r.chain(LETTERS, [r.at([[...V, ...K]], slash, [S], r.to(slash, r.gone)), r.at([[...V, ...K]], slash, [[r.gone], S], r.to(slash, r.gone))]);
  r.chain(LETTERS, [r.at([], [...V, ...K], [[r.gone, ...K]], r.to([...V, ...K], r.gone))]);
  r.expand(mapOf(S, (_g, i) => Array.from({ length: (i % 10) + 1 }, (_, k) => (2 * k + 2 <= Math.floor(i / 10) ? one : 2 * k + 1 === Math.floor(i / 10) ? half : none))));
  r.lastDigits(true);
};

const toggle: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const [w, h, pad] = [1.12 * em, 0.64 * em, 0.08 * em];
  const [y0, y1] = [middle(r) - h / 2, middle(r) + h / 2];
  const advance = Math.round(w + 0.06 * em);
  const R = h / 2 - pad;
  const on = c.stack('switch on', advance, [[c.outline('switch on', advance, [pill(0.02 * em, y0, w, y1, h / 2), hole(disc(w - h / 2, middle(r), R))]), 'ink']]);
  const off = c.stack('switch off', advance, [[c.outline('switch track', advance, [pill(0.02 * em, y0, w, y1, h / 2)]), 'ghost'], [c.outline('switch knob', advance, [disc(0.02 * em + h / 2, middle(r), R)]), 'edge']]);
  r.chain(LETTERS, [...r.word(['[x]', 'on', 'yes', 'true', '✓', 'done'], on), ...r.word(['[ ]', 'off', 'no', 'false', '✗', 'todo'], off)]);
};

const track: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const [T0, T1, here] = r.share('steps', () => c.carriers(3)) as [number, number, number];
  const arrow = r.of('>→');
  const w = Math.round(1.5 * em);
  const y = middle(r);
  const t = 0.09 * em;
  const [x0, x1] = [0.16 * em, w - 0.16 * em];
  const join = c.outline('join', w, [pill(x0, y - t / 2, x1, y + t / 2, t / 2)]);
  const dot = c.outline('join dot', w, [disc(w / 2, y, 0.17 * em)]);
  const open = c.outline('join ring', w, [pill(x0, y - t / 2, w / 2 - 0.12 * em, y + t / 2, t / 2, 0), pill(w / 2 + 0.12 * em, y - t / 2, x1, y + t / 2, 0, t / 2), ...ring(w / 2, y, 0.17 * em, 0.07 * em)]);
  const done = c.stack('join done', w, [[join, 'ink'], [dot, 'ink']]);
  const todo = c.stack('join todo', w, [[open, 'edge']]);
  const dash = r.of('-');
  r.chain(LETTERS, [r.at([], dash, [r.of('>')], r.to(dash, r.gone))]);
  const [l, e] = [r.of('['), r.of(']')];
  // The step in brackets gets a frame; the joins after it are still to come.
  const chars = [...c.letters.keys()].filter((ch) => !'[]>→'.includes(ch) && ch.charCodeAt(0) < 0x250);
  const from = chars.map((ch) => c.letters.get(ch) as number);
  const [lo, hi, edge] = [-0.25 * em, c.cap + 0.2 * em, 0.07 * em];
  const framed = chars.map((ch) => {
    const f = c.face(ch, true);
    if (f === null) return c.letters.get(ch) as number;
    const a = c.advance(f);
    const lines = c.outline(key('frame', a), a, [box(0, lo, a + 0.02 * em, lo + edge), box(0, hi - edge, a + 0.02 * em, hi)]);
    return c.stack(key('framed', ch), a, [[lines, 'ink'], [f, 'ink']]);
  });
  const cw = Math.round(0.3 * em);
  const side = (left: boolean): number => {
    const [a, b] = [0.03 * em, cw];
    const R = 0.22 * em;
    const outer = left ? pill(a, lo, b, hi, R, 0) : pill(0, lo, b - a, hi, 0, R);
    const inner = left ? pill(a + edge, lo + edge, b, hi - edge, R - edge, 0) : pill(0, lo + edge, b - a - edge, hi - edge, 0, R - edge);
    return c.stack(left ? 'frame [' : 'frame ]', cw, [[c.outline(left ? 'frame [' : 'frame ]', cw, [outer, hole(inner)]), 'ink']]);
  };
  const [left, right] = [side(true), side(false)];
  r.chain(LETTERS, [
    r.at([[...arrow, r.gone, ...r.of(' ')]], l, [], r.to(l, left)),
    r.at([[...from, ...r.of(']'), left]], l, [], null),
    r.at([], l, [], r.to(l, left)),
    r.at([[left, ...framed]], from, [], mapOf(from, (_g, i) => framed[i] as number)),
    r.at([[left, ...framed]], e, [], r.to(e, right)),
  ]);
  r.expand(new Map([...arrow.map((g): [number, number[]] => [g, [g, T0]]), [left, [left, here]]]));
  r.chain(CARRIERS, [r.at([[here, T1]], [T0], [], new Map([[T0, T1]]))]);
  r.chain(WITH_CARRIERS, [r.at([], arrow, [[T1]], r.to(arrow, todo)), r.at([], arrow, [], r.to(arrow, done))]);
  const space = r.of(' ');
  r.chain(LETTERS, [r.at([], space, [[done, todo, r.gone]], r.to(space, r.gone)), r.at([[done, todo]], space, [], r.to(space, r.gone))]);
};

/** Small pictures for the keys that have one. */
function keySign(name: string, r: Run): { contours: Contour[]; width: number } | null {
  const { em, cap } = r.c;
  const t = 0.07 * em;
  const y = cap / 2 - 0.02 * em;
  const s = 0.62 * em;
  const at = (points: [number, number][]): [number, number][] => points.map(([a, b]) => [a * s, y + (b - 0.5) * s]);
  switch (name) {
    case 'shift':
      return { width: s, contours: path(at([[0.5, 1], [0.95, 0.48], [0.7, 0.48], [0.7, 0.06], [0.3, 0.06], [0.3, 0.48], [0.05, 0.48], [0.5, 1]]), t) };
    case 'enter':
      return { width: s * 1.1, contours: path(at([[1, 0.9], [1, 0.4], [0.12, 0.4]]), t).concat(path(at([[0.38, 0.68], [0.1, 0.4], [0.38, 0.12]]), t)) };
    case 'tab':
      return { width: s * 1.1, contours: path(at([[0.06, 0.5], [0.84, 0.5]]), t).concat(path(at([[0.58, 0.78], [0.86, 0.5], [0.58, 0.22]]), t), path(at([[1.04, 0.82], [1.04, 0.18]]), t)) };
    case 'backspace':
      return { width: s * 1.3, contours: path(at([[0.05, 0.5], [0.36, 0.9], [1.22, 0.9], [1.22, 0.1], [0.36, 0.1], [0.05, 0.5]]), t).concat(path(at([[0.62, 0.68], [0.96, 0.32]]), t), path(at([[0.62, 0.32], [0.96, 0.68]]), t)) };
    case 'cmd': {
      const q = 0.2 * s;
      const k = (a: number, b: number): Contour[] => ring(a * s, y + (b - 0.5) * s, q + t / 2, t);
      return { width: s, contours: [...k(0.2, 0.8), ...k(0.8, 0.8), ...k(0.2, 0.2), ...k(0.8, 0.2), ...path(at([[0.4, 0.8], [0.4, 0.2]]), t), ...path(at([[0.6, 0.8], [0.6, 0.2]]), t), ...path(at([[0.2, 0.6], [0.8, 0.6]]), t), ...path(at([[0.2, 0.4], [0.8, 0.4]]), t)] };
    }
    case 'opt':
      return { width: s * 1.05, contours: path(at([[0, 0.86], [0.3, 0.86], [0.72, 0.14], [1.04, 0.14]]), t).concat(path(at([[0.62, 0.86], [1.04, 0.86]]), t)) };
    case 'up':
    case 'down':
    case 'left':
    case 'right': {
      const turn = (a: number, b: number): [number, number] => (name === 'up' ? [a, b] : name === 'down' ? [a, 1 - b] : name === 'right' ? [b, a] : [1 - b, a]);
      return { width: s, contours: path(at([turn(0.5, 0.08), turn(0.5, 0.92)]), t).concat(path(at([turn(0.2, 0.62), turn(0.5, 0.92), turn(0.8, 0.62)]), t)) };
    }
    default:
      return null;
  }
}

const keys: Draw = (r) => {
  const { c } = r;
  const { em, cap } = c;
  const k = 0.84;
  const [lo, hi, edge, foot, R] = [-0.27 * em, cap + 0.17 * em, 0.05 * em, 0.11 * em, 0.17 * em];
  const face = (a: number): number => c.outline(key('key', a), a, [box(0, lo, a, hi)]);
  const lines = (a: number): number => c.outline(key('key lines', a), a, [box(0, lo, a, lo + foot), box(0, hi - edge, a, hi)]);
  const chars = [...c.letters.keys()].filter((ch) => !' +,'.includes(ch) && ch.charCodeAt(0) < 0x250);
  const from = chars.map((ch) => c.letters.get(ch) as number);
  const caps = chars.map((ch) => {
    const f = c.face(ch);
    if (f === null) return c.letters.get(ch) as number;
    const a = Math.round(c.advance(f) * k);
    return c.stack(key('key', ch), a, [[face(a), 'ghost'], [lines(a), 'edge'], [c.placed(f, k, 0.05 * em, 0, a), 'ink']]);
  });
  const cw = Math.round(0.24 * em);
  const sideShapes = (left: boolean, w: number, x: number): Contour[] => {
    const outer = left ? pill(x, lo, w, hi, R, 0) : pill(0, lo, w - x, hi, 0, R);
    return [outer];
  };
  const frame = (left: boolean, w: number, x: number): Contour[] => {
    const outer = left ? pill(x, lo, w, hi, R, 0) : pill(0, lo, w - x, hi, 0, R);
    const inner = left ? pill(x + edge, lo + foot, w, hi - edge, R - edge, 0) : pill(0, lo + foot, w - x - edge, hi - edge, 0, R - edge);
    return [outer, hole(inner)];
  };
  const side = (left: boolean): number => {
    const n = left ? 'cap left' : 'cap right';
    return c.stack(n, cw, [[c.outline(n, cw, sideShapes(left, cw, 0.02 * em)), 'ghost'], [c.outline(`${n} edge`, cw, frame(left, cw, 0.02 * em)), 'edge']]);
  };
  const named: [string, string[]][] = [
    ['cmd', ['cmd', 'command', '⌘']], ['shift', ['shift', '⇧']], ['enter', ['enter', 'return', '↵']], ['tab', ['tab']], ['backspace', ['backspace']], ['opt', ['option', 'opt', '⌥']],
    ['up', ['up', '↑']], ['down', ['down', '↓']], ['left', ['left', '←']], ['right', ['right', '→']],
  ];
  const signs: (Subtable | null)[] = [];
  for (const [name, spellings] of named) {
    const sign = keySign(name, r);
    if (!sign) continue;
    const pad = 0.22 * em;
    const w = Math.round(sign.width + pad * 2 + 0.04 * em);
    const x = 0.02 * em;
    const g = c.stack(`sign ${name}`, w, [
      [c.outline(key('sign key', w), w, [pill(x, lo, w - x, hi, R)]), 'ghost'],
      [c.outline(key('sign edge', w), w, [pill(x, lo, w - x, hi, R), hole(pill(x + edge, lo + foot, w - x - edge, hi - edge, R - edge))]), 'edge'],
      [c.placed(c.outline(`sign ${name}`, Math.round(sign.width), sign.contours), 1, 0.05 * em, x + pad, w), 'ink'],
    ]);
    signs.push(...r.word(spellings, g));
  }
  r.chain(LETTERS, signs);
  // `+` joins two keys, unless it is a key itself (`Ctrl++`).
  const plus = r.of('+');
  const small = c.face('+');
  const joinWidth = Math.round(0.5 * em);
  if (plus.length && small !== null) {
    const p = c.stack('key join', joinWidth, [[c.placed(small, 0.6, 0.16 * em, (joinWidth - c.advance(small) * 0.6) / 2, joinWidth), 'edge']]);
    const a = Math.round(c.advance(small) * k);
    const own = c.stack('key +', a, [[face(a), 'ghost'], [lines(a), 'edge'], [c.placed(small, k, 0.05 * em, 0, a), 'ink']]);
    r.chain(LETTERS, [r.at([[p]], plus, [], r.to(plus, own)), r.at([], plus, [], r.to(plus, p))]);
    caps.push(own);
  }
  r.map(mapOf(from, (_g, i) => caps[i] as number));
  r.ends(caps, side(true), side(false));
};

const swatch: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const hash = r.of('#');
  const hex = [...'0123456789abcdef'].map((d) => [...new Set([...r.of(d), ...r.of(d.toUpperCase())])]);
  const any = hex.flat();
  if (!hash.length || hex.some((h) => !h.length)) return;
  const f = c.face('#');
  if (f === null) return;
  const [side, gap] = [0.74 * em, 0.16 * em];
  const y0 = middle(r) - side / 2;
  const advance = Math.round(side + gap + c.advance(f));
  const square = c.outline('swatch', advance, [pill(0.02 * em, y0, side, y0 + side, 0.16 * em)]);
  const rim = c.outline('swatch rim', advance, [pill(0.02 * em, y0, side, y0 + side, 0.16 * em), hole(pill(0.05 * em, y0 + 0.03 * em, side - 0.03 * em, y0 + side - 0.03 * em, 0.13 * em))]);
  const sign = c.placed(f, 1, 0, side + gap, advance);
  const dots = r.share('dots', () => c.blanks(4096));
  const [long1, short1, long2, short2] = r.share('hex', () => [c.blanks(16), c.blanks(16), c.blanks(256), c.blanks(256)]) as [number[], number[], number[], number[]];
  const h = (n: number): number[][] => Array.from({ length: n }, () => any);
  r.chain(LETTERS, [
    r.at([], hash, h(7), null),
    ...hex.map((d, i) => r.at([], hash, [d, ...h(5)], r.to(hash, long1[i] as number))),
    r.at([], hash, h(4), null),
    ...hex.map((d, i) => r.at([], hash, [d, ...h(2)], r.to(hash, short1[i] as number))),
  ]);
  r.chain(LETTERS, hex.flatMap((d, g) => [r.at([], long1, [...h(2), d], mapOf(long1, (_x, i) => long2[i * 16 + g] as number)), r.at([], short1, [any, d], mapOf(short1, (_x, i) => short2[i * 16 + g] as number))]));
  r.chain(LETTERS, hex.flatMap((d, b) => [r.at([], long2, [...h(4), d], mapOf(long2, (_x, i) => dots[i * 16 + b] as number)), r.at([], short2, [...h(2), d], mapOf(short2, (_x, i) => dots[i * 16 + b] as number))]));
  r.map(
    mapOf(dots, (_g, i) => {
      const rgb: Ink = [(i >> 8) * 17, ((i >> 4) & 15) * 17, (i & 15) * 17];
      return c.stack(key('swatch', i), advance, [[square, rgb], [rim, 'edge'], [sign, 'ink']]);
    }),
  );
};

const cover: Draw = (r) => {
  const { c } = r;
  const { em, cap } = c;
  const from = [...c.letters].filter(([ch]) => ch !== '\n').map(([, g]) => g);
  const [lo, hi, R] = [-0.2 * em, cap + 0.12 * em, 0.12 * em];
  const block = (a: number, l: number, e: number): number => c.stack(key('cover', a, l, e), a, [[c.outline(key('cover', a, l, e), a, [pill(0, lo, a + (e ? 0 : 0.06 * em), hi, l, e)]), 'ink']]);
  const set = (l: number, e: number): Map<number, number> => mapOf(from, (g) => (c.advance(g) ? block(c.advance(g), l, e) : g));
  const [mid, first, last, only] = [set(0, 0), set(R, 0), set(0, R), set(R, R)];
  const drawn = [...new Set([...mid.values(), ...first.values()])];
  r.chain(LETTERS, [r.at([drawn], from, [from], mid), r.at([drawn], from, [], last), r.at([], from, [from], first), r.at([], from, [], only)]);
};

const tally: Draw = (r) => {
  const { c, value: V } = r;
  const { em } = c;
  const [step, t] = [0.2 * em, 0.075 * em];
  const [y0, y1] = [-0.04 * em, c.cap + 0.06 * em];
  const strokes = (n: number): Contour[] => Array.from({ length: n }, (_, i) => stroke((i + 0.7) * step, y0, (i + 0.8) * step, y1, t));
  const group = (n: number): number => {
    const w = Math.round((n === 5 ? 4 : n) * step + 0.3 * em);
    return c.stack(key('tally', n), w, [[c.outline(key('tally', n), w, n === 5 ? [...strokes(4), stroke(0.1 * step, y0 + 0.1 * em, 4.5 * step, y1 - 0.1 * em, t)] : strokes(n)), 'ink']]);
  };
  const G = [1, 2, 3, 4, 5].map(group);
  const bar = r.of('|');
  if (bar.length) {
    const rest = r.single(r.to(bar, r.gone));
    r.chain(LETTERS, [5, 4, 3, 2, 1].map((n) => ({ kind: 'chain', before: [], input: Array.from({ length: n }, () => bar), after: [], apply: [{ at: 0, lookup: r.single(r.to(bar, G[n - 1] as number)) }, ...Array.from({ length: n - 1 }, (_, i) => ({ at: i + 1, lookup: rest }))] })));
  }
  r.numbers();
  const few = V.slice(1, 61);
  const big = [V[0] as number, ...V.slice(61), ...r.over];
  const digits = mapOf(V, (_g, v) => r.digits[v % 10] as number);
  r.chain(LETTERS, [r.at([], V, [V, big], digits), r.at([], V, [big], digits), r.at([], V, [few], r.to(V, r.gone))]);
  r.expand(mapOf(few, (_g, i) => [...Array.from({ length: Math.floor((i + 1) / 5) }, () => G[4] as number), ...((i + 1) % 5 ? [G[((i + 1) % 5) - 1] as number] : [])]));
  r.firstDigits(true);
  r.lastDigits(true);
};

const beats: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const w = Math.round(0.66 * em);
  const y = middle(r);
  const pad = (s: number): Contour => pill(w / 2 - s, y - s, w / 2 + s, y + s, 0.1 * em);
  const hit = c.stack('hit', w, [[c.outline('hit', w, [pad(0.27 * em)]), 'ink']]);
  const hard = c.stack('hard', w, [[c.outline('hard', w, [pad(0.3 * em), hole(disc(w / 2, y, 0.11 * em))]), 'ink']]);
  const rest = c.stack('rest', w, [[c.outline('rest', w, [pad(0.27 * em)]), 'ghost']]);
  const bw = Math.round(0.24 * em);
  const bar = c.stack('beat bar', bw, [[c.outline('beat bar', bw, [box(bw / 2 - 0.02 * em, y - 0.4 * em, bw / 2 + 0.02 * em, y + 0.4 * em)]), 'edge']]);
  const [hits, hards, rests] = [r.of('xo'), r.of('XO'), r.of('-.')];
  const all = [...hits, ...hards, ...rests, hit, hard, rest, ...r.of('|'), bar];
  const to = new Map([...hits.map((g): [number, number] => [g, hit]), ...hards.map((g): [number, number] => [g, hard]), ...rests.map((g): [number, number] => [g, rest]), ...r.of('|').map((g): [number, number] => [g, bar])]);
  const from = [...to.keys()];
  // A word with an `x` in it is not a pattern: a beat stands beside another.
  r.chain(LETTERS, [r.at([all], from, [], to), r.at([r.of([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'])], from, [], null), r.at([], from, [all], to)]);
};

const chords: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const letter = r.of([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#']);
  const subtables: (Subtable | null)[] = [];
  for (const [name, frets] of Object.entries(CHORDS).sort((a, b) => b[0].length - a[0].length)) {
    const input = [...name].map((ch) => r.of([ch]));
    if (input.some((g) => !g.length)) continue;
    const low = Math.min(...frets.filter((f): f is number => !!f));
    const from = Math.max(...frets.map((f) => f ?? 0)) > 4 ? low : 1;
    const [gap, x0, sx, sy, top] = [0.12 * em, 0.18 * em, 0.165 * em, 0.255 * em, c.cap + 0.1 * em];
    const w = Math.round(x0 + sx * 5 + 0.16 * em);
    const grid: Contour[] = [];
    const t = 0.022 * em;
    for (let i = 0; i < 6; i++) grid.push(box(gap + 0.06 * em + i * sx - t / 2, top - sy * 4, gap + 0.06 * em + i * sx + t / 2, top));
    for (let i = 0; i < 5; i++) grid.push(box(gap + 0.06 * em - t / 2, top - sy * i - t / 2, gap + 0.06 * em + 5 * sx + t / 2, top - sy * i + t / 2));
    const dots: Contour[] = from === 1 ? [box(gap + 0.06 * em - t / 2, top, gap + 0.06 * em + 5 * sx + t / 2, top + 0.05 * em)] : [];
    for (const [i, f] of frets.entries()) {
      const x = gap + 0.06 * em + i * sx;
      if (f) dots.push(disc(x, top - sy * (f - from + 0.5), 0.085 * em));
      else if (f === null) dots.push(stroke(x - 0.035 * em, top + 0.08 * em, x + 0.035 * em, top + 0.15 * em, 0.026 * em), stroke(x - 0.035 * em, top + 0.15 * em, x + 0.035 * em, top + 0.08 * em, 0.026 * em));
      else dots.push(...ring(x, top + 0.115 * em, 0.042 * em, 0.02 * em));
    }
    const picture = c.stack(`chord ${name}`, w, [[c.outline('chord grid', w, grid), 'edge'], [c.outline(`chord ${name}`, w, dots), 'ink']]);
    const end = input.at(-1) as number[];
    subtables.push(
      { kind: 'chain', before: [letter], input, after: [], apply: [] },
      { kind: 'chain', before: [], input, after: [letter], apply: [] },
      { kind: 'chain', before: [], input, after: [], apply: [{ at: input.length - 1, lookup: r.many(new Map(end.map((g) => [g, [g, picture]]))) }] },
    );
  }
  r.chain(LETTERS, subtables);
};

const dice: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const w = Math.round(0.98 * em);
  const s = 0.88 * em;
  const [x0, y0] = [0.05 * em, middle(r) - s / 2];
  const P: Record<number, [number, number][]> = {
    1: [[1, 1]], 2: [[0, 2], [2, 0]], 3: [[0, 2], [1, 1], [2, 0]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
  };
  const to = new Map<number, number>();
  for (let n = 1; n <= 6; n++) {
    const pips = (P[n] as [number, number][]).map(([a, b]) => hole(disc(x0 + s * (0.25 + a * 0.25), y0 + s * (0.25 + b * 0.25), 0.095 * em)));
    const g = r.of(String(n))[0];
    if (g) to.set(g, c.stack(key('die', n), w, [[c.outline(key('die', n), w, [pill(x0, y0, x0 + s, y0 + s, 0.18 * em), ...pips]), 'ink']]));
  }
  const digit = r.digits;
  const from = [...to.keys()];
  r.chain(LETTERS, [r.at([digit], from, [], null), r.at([], from, [digit], null), r.at([], from, [], to)]);
};

const clock: Draw = (r) => {
  const { c, value: V } = r;
  const { em } = c;
  const colon = r.of(':');
  if (!colon.length) return;
  r.numbers();
  r.firstDigits(true);
  const [gap, R, t] = [0.16 * em, 0.45 * em, 0.065 * em];
  const w = Math.round(gap + 2 * R + 0.06 * em);
  const [x, y] = [gap + R, middle(r)];
  const dial = c.outline('dial', w, [disc(x, y, R)]);
  const rim = c.outline('dial rim', w, ring(x, y, R, 0.05 * em));
  const hand = (turn: number, l: number): Contour[] => path([[x, y], [x + l * Math.sin(turn * Math.PI * 2), y + l * Math.cos(turn * Math.PI * 2)]], t);
  const face = (h: number, m: number): number => c.stack(key('clock', h, m), w, [[dial, 'ghost'], [rim, 'edge'], [c.outline(key('clock', h, m), w, [...hand((h + m / 12) / 12, 0.23 * em), ...hand(m / 12, 0.33 * em)]), 'ink']]);
  const minutes = V.slice(0, 60);
  const lookups = Array.from({ length: 12 }, (_, h) =>
    r.many(
      mapOf(minutes, (_g, m) => {
        const five = Math.round(m / 5);
        return [r.digits[m % 10] as number, five === 12 ? face((h + 1) % 12, 0) : face(h, five)];
      }),
    ),
  );
  r.chain(LETTERS, V.slice(0, 25).map((g, h) => r.at([r.digits, colon, [g]], minutes, [], lookups[h % 12] as number)));
  r.lastDigits(true);
};

const hours: Draw = (r) => {
  const { c, value: V } = r;
  const { em } = c;
  const colon = r.of(':');
  r.numbers();
  r.firstDigits(true);
  // Half hours, 0 to 48; one more for a time not read yet.
  const T = r.share('half hours', () => c.carriers(50));
  const unread = T[49] as number;
  const hour = V.slice(0, 25);
  const [am, pm, m, blank] = [r.of('aA'), r.of('pP'), r.of('mM'), r.of(' ')];
  // The time is known after its last letter: after `pm` when there is one.
  const noted = r.many(mapOf(V, (g) => [g, unread]));
  r.chain(LETTERS, [
    r.at([], V, [[...am, ...pm], m], null),
    r.at([], V, [blank, [...am, ...pm], m], null),
    r.at([], V, [], noted),
    ...[[V], [blank, V]].map((v) => r.at([[...am, ...pm], ...v], m, [], r.many(mapOf(m, (g) => [g, unread])))),
  ]);
  const minute = [V.slice(0, 30), V.slice(30, 60)];
  const hourOf = (h: number, half: string): number => (half === 'pm' ? (h % 12) + 12 : half === 'am' ? h % 12 : h) * 2;
  const reads: (Subtable | null)[] = [];
  const plain: Subtable[] = [];
  for (const [half, end] of [['pm', [m, pm]], ['pm', [m, pm, blank]], ['am', [m, am]], ['am', [m, am, blank]], ['', []]] as [string, Glyphs[]][]) {
    for (const [h, g] of hour.entries()) {
      if (half && (h < 1 || h > 12)) continue;
      const set = (add: number): Map<number, number> => new Map([[unread, T[Math.min(48, hourOf(h, half) + add)] as number]]);
      if (colon.length) for (const [add, mm] of minute.entries()) reads.push(r.at([...end, mm, r.digits, colon, [unread, ...T], [g]], [unread], [], set(add)));
      plain.push({ kind: 'chain', before: [...end, [g]], input: [[unread]], after: [], apply: [{ at: 0, lookup: r.single(set(0)) }] });
    }
  }
  r.chain(WITH_CARRIERS, [colon.length ? r.at([], [unread], [colon], null) : null, ...reads, ...plain]);
  const [gap, u, h] = [0.26 * em, 0.066 * em, 0.4 * em];
  const [y0, y1] = [middle(r) - h / 2, middle(r) + h / 2];
  const unit = Math.round(u);
  const wide = unit * 48;
  const back = c.stack('day', 0, [[c.outline('day', 0, [pill(gap, y0, gap + wide, y1, 0.12 * em), ...[12, 24, 36].map((q) => hole(box(gap + q * unit - 0.012 * em, y0, gap + q * unit + 0.012 * em, y1)))]), 'ghost']]);
  const piece = Array.from({ length: 49 }, (_, n) => (n ? c.stack(key('span', n), n * unit, [[c.outline(key('span', n), n * unit, [pill(0, y0, n * unit, y1, 0.12 * em)]), 'ink']]) : 0));
  const space = Array.from({ length: 49 }, (_, n) => (n ? c.outline(key('blank', n), n * unit, []) : 0));
  const lead = c.outline('blank lead', Math.round(gap), []);
  const S = r.share('spans', () => c.carriers(49 * 49));
  const real = T.slice(0, 49);
  // The second time of a pair knows the first; the first draws nothing.
  r.chain(
    CARRIERS,
    real.flatMap((g, i) => {
      const to = mapOf(real.slice(i + 1), (_x, k) => S[i * 49 + i + 1 + k] as number);
      // The hour of `17:30` has a note of its own that says nothing.
      return [r.at([[g]], real.slice(i + 1), [], to), r.at([[unread], [g]], real.slice(i + 1), [], to)];
    }),
  );
  const drawn = new Map<number, number[]>();
  for (let i = 0; i < 49; i++) for (let j = i + 1; j < 49; j++) drawn.set(S[i * 49 + j] as number, [back, lead, space[i], piece[j - i], space[48 - j], c.outline('blank end', Math.round(0.08 * em), [])].filter((g): g is number => !!g));
  r.expand(drawn, CARRIERS);
  r.lastDigits(true);
};

const sum: Draw = (r) => {
  const { c, value: V } = r;
  const equals = r.of('=');
  if (!equals.length) return;
  const { em } = c;
  r.numbers();
  r.firstDigits(true);
  const count = HIGHEST - LOWEST + 1;
  const N = r.share('numbers', () => c.carriers(MOST + 1));
  const [add, take, times, over, bad, ask] = r.share('signs', () => c.carriers(6)) as [number, number, number, number, number, number];
  const R = r.share('results', () => c.carriers(count));
  const zero = R[-LOWEST] as number;
  const digit = r.digits;
  const space = r.of(' ');
  // A number beside a point or a comma is not whole: no answer rather than a wrong one.
  r.chain(LETTERS, [
    r.at([], r.over, [], r.many(mapOf(r.over, (g) => [g, bad]))),
    r.at([], V, [r.of('.,'), [...r.decimal, ...V, ...digit]], r.many(mapOf(V, (g) => [g, bad]))),
    r.at([r.of('.,')], V, [], r.many(mapOf(V, (g) => [g, bad]))),
    r.at([], V, [], r.many(mapOf(V, (g, v) => [g, N[v] as number]))),
  ]);
  const signs = new Map<number, number[]>();
  for (const [chars, m] of [['+', add], ['-−–', take], ['×x*', times], ['÷/', over]] as const) for (const g of r.of(chars)) signs.set(g, [g, m]);
  r.expand(signs);
  const question = r.many(mapOf(equals, (g) => [g, ask]));
  const typed = [...digit, ...V];
  r.chain(LETTERS, [r.at([], equals, [typed], null), r.at([], equals, [space, typed], null), r.at([], equals, [], question)]);
  const [plusMinus, timesOver] = [[add, take], [times, over]];
  const pairs = (n: number): Glyphs[] => Array.from({ length: n }, () => [N, plusMinus]).flat();
  const start = new Map([[ask, zero]]);
  r.chain(CARRIERS, [
    r.at([N, timesOver, N, [add, take, times, over, bad]], [ask], [], null),
    r.at([N.slice(100), [times], N.slice(10)], [ask], [], null),
    r.at([N.slice(10), [times], N.slice(100)], [ask], [], null),
    r.at([N, timesOver, N], [ask], [], start),
    ...[1, 2, 3, 4].map((n) => r.at([...pairs(n), N, [times, over, bad]], [ask], [], null)),
    r.at(pairs(5), [ask], [], null),
    r.at([N, plusMinus, N], [ask], [], start),
  ]);
  const steps = new Map<number, Map<number, number>>();
  const by = (n: number): Map<number, number> => {
    let m = steps.get(n);
    if (!m) steps.set(n, (m = shifted(n)));
    return m;
  };
  const shifted = (n: number): Map<number, number> => {
    const map = new Map<number, number>();
    for (let i = Math.max(0, -n); i < R.length && i + n < R.length; i++) map.set(R[i] as number, R[i + n] as number);
    return map;
  };
  const place = (p: number, d: number): number[] => N.filter((_g, v) => Math.floor(v / 10 ** p) % 10 === d);
  for (let k = 0; k < 5; k++) {
    for (let p = 0; p < 3; p++) {
      const steps: (Subtable | null)[] = [];
      for (let d = 1; d <= 9; d++) {
        const here = [...pairs(k), place(p, d)];
        const n = d * 10 ** p;
        steps.push(r.at([...here, [add]], R, [], by(n)), r.at([...here, [take]], R, [], by(-n)));
        if (k > 0) steps.push(r.at([...here, timesOver], R, [], null), r.at(here, R, [], by(n)));
      }
      r.chain(CARRIERS, steps);
    }
  }
  for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [0, 2]] as const) {
    const steps: (Subtable | null)[] = [];
    for (let x = 1; x <= 9; x++) for (let y = 1; y <= 9; y++) steps.push(r.at([place(b, y), [times], place(a, x)], R, [], by(x * y * 10 ** (a + b))));
    r.chain(CARRIERS, steps);
  }
  // A division: the first number is read, then shared out.
  for (let p = 0; p < 3; p++) r.chain(CARRIERS, Array.from({ length: 9 }, (_, i) => r.at([N, [over], place(p, i + 1)], R, [], by((i + 1) * 10 ** p))));
  const parts = r.share('parts', () => new Map<string, number>());
  const pool = r.share('part glyphs', () => c.carriers(6000));
  const share = (n: number): Map<number, number> => {
    const map = new Map<number, number>();
    for (let v = 0; v <= MOST; v++) {
      const q = v / n;
      const from = R[v - LOWEST] as number;
      if (Number.isInteger(q)) map.set(from, R[q - LOWEST] as number);
      else {
        const text = q.toFixed(2).replace(/0$/, '');
        let g = parts.get(text);
        if (g === undefined && parts.size < pool.length) parts.set(text, (g = pool[parts.size] as number));
        map.set(from, g ?? bad);
      }
    }
    return map;
  };
  r.chain(CARRIERS, [
    r.at([[N[0] as number], [over]], R, [], r.to(R, bad)),
    ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map((n) => r.at([[N[n] as number], [over]], R.slice(-LOWEST, -LOWEST + MOST + 1), [], share(n))),
    r.at([N.slice(2), [over]], R, [], r.to(R, bad)),
  ]);
  const thin = c.outline('blank thin', Math.round(0.24 * em), []);
  const answer = new Map<string, number>();
  for (const ch of `${DIGIT}.-`) {
    const f = c.face(ch, true);
    if (f !== null) answer.set(ch, c.stack(key('answer', ch), c.advance(f), [[f, 'ink']]));
  }
  const write = (s: string): number[] => [thin, ...[...s].flatMap((ch) => answer.get(ch) ?? [])];
  r.expand(new Map([...R.map((g, i): [number, number[]] => [g, write(String(i + LOWEST))]), ...[...parts].map(([s, g]): [number, number[]] => [g, write(s)])]), CARRIERS);
  r.lastDigits(true);
};

const heat: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const n = 8;
  const { levels } = measured(r, n, 'heat');
  const w = Math.round(0.72 * em);
  const [y0, y1] = [middle(r) - 0.34 * em, middle(r) + 0.34 * em];
  const cell = c.outline('heat', w, [pill(0.02 * em, y0, w - 0.02 * em, y1, 0.1 * em)]);
  closeUp(r, levels);
  r.map(mapOf(levels, (_g, i) => c.stack(key('heat', i), w, [[cell, { of: 0.08 + (0.92 * i) / n }]])));
};

/** `7/10` as dots, or a number alone. */
const dots: Draw = (r) => {
  const { c, value: V } = r;
  const { em } = c;
  const w = Math.round(0.5 * em);
  const [x, y, R] = [w / 2, middle(r), 0.19 * em];
  const full = c.stack('dot full', w, [[c.outline('dot', w, [disc(x, y, R)]), 'ink']]);
  const empty = c.stack('dot empty', w, [[c.outline('dot', w, [disc(x, y, R)]), 'ghost']]);
  r.numbers();
  r.firstDigits(false);
  const slash = r.of('/');
  const most = 20;
  const S = r.share('dots of', () => c.blanks(21 * 21));
  const outOf = V.slice(1, most + 1);
  r.chain(LETTERS, V.slice(0, most + 1).flatMap((g, a) => [[], [[r.gone]]].map((d) => r.at([...d, slash, [g]], outOf, [], mapOf(outOf, (_g, i) => S[Math.min(a, i + 1) * 21 + i + 1] as number)))));
  r.chain(LETTERS, [r.at([V], slash, [S], r.to(slash, r.gone)), r.at([V], slash, [[r.gone], S], r.to(slash, r.gone))]);
  r.chain(LETTERS, [r.at([], V, [[r.gone]], r.to(V, r.gone)), r.at([], V.slice(1, 31), [], r.many(mapOf(V.slice(1, 31), (_g, i) => Array.from({ length: i + 1 }, () => full))))]);
  r.expand(new Map(S.flatMap((g, i): [number, number[]][] => (i % 21 ? [[g, Array.from({ length: i % 21 }, (_, k) => (k < Math.floor(i / 21) ? full : empty))]] : []))));
  r.lastDigits(true);
};

/** Boxes and rounds to tick: `[x]`, `[ ]`, `(o)`, `( )`. */
const tick: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const s = 0.74 * em;
  const w = Math.round(s + 0.1 * em);
  const [x0, y0] = [0.04 * em, middle(r) - s / 2];
  const [x, y] = [x0 + s / 2, middle(r)];
  const t = 0.07 * em;
  const frame = c.outline('tick box', w, [pill(x0, y0, x0 + s, y0 + s, 0.16 * em), hole(pill(x0 + t, y0 + t, x0 + s - t, y0 + s - t, 0.1 * em))]);
  const full = c.outline('tick full', w, [pill(x0, y0, x0 + s, y0 + s, 0.16 * em)]);
  const sign = c.outline('tick sign', w, path([[x0 + s * 0.24, y - s * 0.02], [x0 + s * 0.43, y - s * 0.21], [x0 + s * 0.77, y + s * 0.2]], 0.095 * em));
  const round = c.outline('tick round', w, ring(x, y, s / 2, t));
  const point = c.outline('tick point', w, [disc(x, y, s * 0.27)]);
  const boxes = [c.stack('tick on', w, [[full, 'ink'], [sign, 'page']]), c.stack('tick off', w, [[frame, 'edge']])] as const;
  const rounds = [c.stack('round on', w, [[round, 'ink'], [point, 'ink']]), c.stack('round off', w, [[round, 'edge']])] as const;
  r.chain(LETTERS, [...r.word(['[x]', '[*]', '[✓]'], boxes[0]), ...r.word(['[ ]', '[]', '[_]'], boxes[1]), ...r.word(['(o)', '(x)', '(*)'], rounds[0]), ...r.word(['( )', '()'], rounds[1])]);
};

/** `[Day] Week Month`: a row of tabs, the one in brackets being open. */
const tabs: Draw = (r) => {
  const { c } = r;
  const { em, cap } = c;
  const chars = [...c.letters.keys()].filter((ch) => !'[]|'.includes(ch) && ch.charCodeAt(0) < 0x250);
  const from = chars.map((ch) => c.letters.get(ch) as number);
  const [lo, hi] = [-0.3 * em, cap + 0.26 * em];
  const over = 0.05 * em;
  const back = (a: number): number => c.outline(key('tab', a), a, [box(0, lo, a, hi)]);
  const front = (a: number): number => c.outline(key('tab on', a), a, [box(0, lo + 0.05 * em, a + over, hi - 0.05 * em)]);
  const shut = chars.map((ch) => {
    const f = c.face(ch);
    return f === null ? (c.letters.get(ch) as number) : c.stack(key('tab', ch), c.advance(f), [[back(c.advance(f)), 'ghost'], [f, 'ink']]);
  });
  const open = chars.map((ch) => {
    const f = c.face(ch, true);
    return f === null ? (c.letters.get(ch) as number) : c.stack(key('tab on', ch), c.advance(f), [[back(c.advance(f)), 'ghost'], [front(c.advance(f)), 'ink'], [f, 'page']]);
  });
  const w = Math.round(0.32 * em);
  const R = 0.18 * em;
  const end = (left: boolean): number =>
    c.stack(left ? 'tabs left' : 'tabs right', w, [[c.outline(left ? 'tabs left' : 'tabs right', w, [left ? pill(0.02 * em, lo, w, hi, R * 1.3, 0) : pill(0, lo, w - 0.02 * em, hi, 0, R * 1.3)]), 'ghost']]);
  const side = (left: boolean): number =>
    c.stack(left ? 'tab [' : 'tab ]', w, [[back(w), 'ghost'], [c.outline(left ? 'tab side [' : 'tab side ]', w, [left ? pill(0.04 * em, lo + 0.05 * em, w + over, hi - 0.05 * em, R, 0) : pill(0, lo + 0.05 * em, w - 0.04 * em, hi - 0.05 * em, 0, R)]), 'ink']]);
  const [first, last, l, e] = [end(true), end(false), side(true), side(false)];
  const [open1, close1, bar] = [r.of('['), r.of(']'), r.of('|')];
  r.chain(LETTERS, [r.at([], r.of(' '), [bar], r.to(r.of(' '), r.gone)), r.at([bar], r.of(' '), [], r.to(r.of(' '), r.gone))]);
  r.map(new Map([...open1.map((g): [number, number] => [g, l]), ...close1.map((g): [number, number] => [g, e]), ...bar.map((g): [number, number] => [g, shut[chars.indexOf(' ')] ?? g])]));
  r.chain(LETTERS, [r.at([[l, ...open]], from, [], mapOf(from, (_g, i) => open[i] as number)), r.at([], from, [], mapOf(from, (_g, i) => shut[i] as number))]);
  r.ends([...open, ...shut, l, e], first, last);
};

/** A knitting row: `k` is a plain stitch, `p` a purl, `o` a hole, `-` or `.` none. */
const knit: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const w = Math.round(0.6 * em);
  const y = middle(r);
  const [y0, y1] = [y - 0.42 * em, y + 0.42 * em];
  const cell = c.outline('stitch cell', w, [pill(0.015 * em, y0, w - 0.015 * em, y1, 0.06 * em)]);
  const leg = (s: number): Contour => polygon([[w / 2 + s * 0.02 * em, y0 + 0.08 * em], [w / 2 + s * 0.02 * em, y0 + 0.34 * em], [w / 2 + s * 0.23 * em, y1 - 0.06 * em], [w / 2 + s * 0.23 * em, y1 - 0.34 * em]]);
  const make = (name: string, contours: Contour[]): number => c.stack(`stitch ${name}`, w, [[cell, 'ghost'], ...(contours.length ? [[c.outline(`stitch ${name}`, w, contours), 'ink'] as const] : [])]);
  const to = new Map<number, number>();
  for (const [chars, g] of [
    ['kK', make('knit', [leg(1), leg(-1)])],
    ['pP', make('purl', [pill(0.1 * em, y - 0.09 * em, w - 0.1 * em, y + 0.09 * em, 0.09 * em)])],
    ['oO', make('hole', ring(w / 2, y, 0.17 * em, 0.06 * em))],
    ['-.', make('none', [])],
  ] as const) for (const x of r.of(chars)) to.set(x, g);
  const from = [...to.keys()];
  const done = [...new Set(to.values())];
  r.chain(LETTERS, [r.at([[...from, ...done]], from, [], to), r.at([r.of([...'abcdefghijlmnqrstuvwxyz'])], from, [], null), r.at([], from, [from], to)]);
};

/** Text for text: a letter each, or a number. */
const written = (r: Run, text: string, bold = false): number[] => [...text].flatMap((ch) => {
  const f = r.c.face(ch, bold);
  return f === null ? [] : [r.c.stack(key('write', bold ? 1 : 0, ch.codePointAt(0) as number), r.c.advance(f), [[f, 'ink']])];
});

const roman: Draw = (r) => {
  const { value: V } = r;
  const signs: [number, string][] = [[900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  const spell = (n: number): string => {
    let left = n;
    let out = '';
    for (const [v, s] of signs) for (; left >= v; left -= v) out += s;
    return out;
  };
  r.numbers();
  const some = V.slice(1);
  // A year is not up to 999: its digits stay.
  const digits = mapOf(some, (_g, i) => r.digits[(i + 1) % 10] as number);
  r.chain(LETTERS, [...[[V, V, r.over], [V, r.over], [r.over]].map((after) => r.at([], some, after, digits)), r.at([], some, [V], r.to(some, r.gone))]);
  r.expand(mapOf(some, (_g, i) => written(r, spell(i + 1))));
  r.lastDigits(true);
};

const MORSE: Record<string, string> = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
};
const morse: Draw = (r) => {
  const { c } = r;
  const { em } = c;
  const [y, t, gap] = [middle(r), 0.08 * em, 0.12 * em];
  const to = new Map<number, number>();
  for (const [ch, code] of Object.entries(MORSE)) {
    let x = 0.16 * em;
    const parts = [...code].map((s) => {
      const w = s === '.' ? 2 * t : 5 * t;
      const p = pill(x, y - t, x + w, y + t, t);
      x += w + gap;
      return p;
    });
    const w = Math.round(x + 0.1 * em);
    const g = c.stack(key('morse', ch), w, [[c.outline(key('morse', ch), w, parts), 'ink']]);
    for (const from of r.of([ch, ch.toUpperCase()])) to.set(from, g);
  }
  r.map(to);
};

/** Digits put in order, two neighbours at a time. */
const sort: Draw = (r) => {
  const D = r.digits;
  const swaps: { kind: 'chain'; before: []; input: Glyphs[]; after: []; apply: { at: number; lookup: number }[] }[] = [];
  for (let a = 1; a < 10; a++) for (let b = 0; b < a; b++) {
    const lookup = r.single(new Map([[D[a] as number, D[b] as number]]));
    const back = r.single(new Map([[D[b] as number, D[a] as number]]));
    swaps.push({ kind: 'chain', before: [], input: [[D[a] as number], [D[b] as number]], after: [], apply: [{ at: 0, lookup }, { at: 1, lookup: back }] });
  }
  // One pass swaps pairs that do not overlap, so a pass starts at the first and at the second digit by turns.
  for (let i = 0; i < 24; i++) r.chain(LETTERS, swaps);
};

// Units by what people type, what they become, and the sum. `metric` reads the first list.
type Unit = readonly [names: readonly string[], to: string, f: (n: number) => number];
const METRIC: readonly Unit[] = [
  [['miles', 'mile', 'mi'], 'km', (n) => n * 1.609344], [['mph'], 'km/h', (n) => n * 1.609344], [['yards', 'yard', 'yd'], 'm', (n) => n * 0.9144], [['feet', 'foot', 'ft'], 'm', (n) => n * 0.3048],
  [['inches', 'inch'], 'cm', (n) => n * 2.54], [['pounds', 'pound', 'lbs', 'lb'], 'kg', (n) => n * 0.45359237], [['ounces', 'ounce', 'oz'], 'g', (n) => n * 28.349523], [['gallons', 'gallon', 'gal'], 'l', (n) => n * 3.785412],
  [['pints', 'pint'], 'l', (n) => n * 0.473176], [['cups', 'cup'], 'ml', (n) => n * 236.588], [['acres', 'acre'], 'ha', (n) => n * 0.404686], [['°F', 'ºF', 'F'], '°C', (n) => ((n - 32) * 5) / 9],
];
const IMPERIAL: readonly Unit[] = [
  [['kilometres', 'kilometers', 'km'], 'miles', (n) => n / 1.609344], [['km/h', 'kph'], 'mph', (n) => n / 1.609344], [['metres', 'meters', 'm'], 'ft', (n) => n / 0.3048], [['centimetres', 'centimeters', 'cm'], 'in', (n) => n / 2.54],
  [['kilos', 'kilo', 'kg'], 'lb', (n) => n / 0.45359237], [['grams', 'gram', 'g'], 'oz', (n) => n / 28.349523], [['litres', 'liters', 'litre', 'liter', 'l'], 'gal', (n) => n / 3.785412], [['ml'], 'fl oz', (n) => n / 29.5735], [['°C', 'ºC', 'C'], '°F', (n) => (n * 9) / 5 + 32],
];
const convert = (units: readonly Unit[]): Draw => (r) => {
  const { value: V, decimal: K } = r;
  const point = r.of('.');
  const gap = r.of(' -');
  const letter = r.of([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ/']);
  const [done] = r.share('converted', () => r.c.blanks(1)) as [number];
  const show = (n: number): string => (Math.abs(n) >= 9.95 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, '').replace(/^-0$/, '0'));
  r.numbers();
  const all: { name: string; list: Subtable[] }[] = [];
  for (const [names, to, f] of units) {
    const whole = r.many(mapOf(V, (_g, v) => [done, ...written(r, show(f(v)))]));
    const tenths = K.map((_g, k) => r.many(mapOf(V.slice(0, 100), (_v, v) => [done, ...written(r, show(f(v + k / 10)))])));
    for (const name of new Set(names.flatMap((n) => [n, ...(n.length > 2 ? [(n[0] as string).toUpperCase() + n.slice(1)] : [])]))) {
      const unit = [...name].map((ch) => r.of([ch]));
      if (unit.some((u) => !u.length)) continue;
      const [noLetter, chains]: [Subtable[], Subtable[]] = [[], []];
      const first = r.many(new Map((unit[0] as number[]).map((g) => [g, written(r, to)])));
      const rest = (at: number): { at: number; lookup: number }[] => unit.slice(1).map((u, i) => ({ at: at + i, lookup: r.single(r.to(u, r.gone)) }));
      for (const mid of [[gap], []]) {
        const guard = (input: Glyphs[]): Subtable => ({ kind: 'chain', before: [], input, after: [letter], apply: [] });
        const plain = [V, ...mid, ...unit];
        noLetter.push(guard(plain));
        // Records run from the last glyph back, so one that grows does not move the others.
        chains.push({ kind: 'chain', before: [], input: plain, after: [], apply: [...rest(mid.length + 2), { at: mid.length + 1, lookup: first }, { at: 0, lookup: whole }] });
        for (const [k, g] of K.entries()) {
          const input = [V.slice(0, 100), point, [g], ...mid, ...unit];
          if (k === 0) noLetter.push(guard([V.slice(0, 100), point, K, ...mid, ...unit]));
          chains.push({ kind: 'chain', before: [], input, after: [], apply: [...rest(mid.length + 4), { at: mid.length + 3, lookup: first }, { at: 2, lookup: r.single(r.to([g], r.gone)) }, { at: 1, lookup: r.single(r.to(point, r.gone)) }, { at: 0, lookup: tenths[k] as number }] });
        }
      }
      all.push({ name, list: [...noLetter, ...chains] });
    }
  }
  // `miles` before `mi`, which would stop at a letter after it.
  r.chain(LETTERS, all.sort((a, b) => b.name.length - a.name.length).flatMap((u) => u.list));
  r.chain(LETTERS, [r.at([], V, [[done]], r.to(V, r.gone)), r.at([], V, [V, [done]], r.to(V, r.gone))]);
  r.lastDigits(true);
};

/** Another text in place of the one typed (`show "…"`). */
export function showRun(text: string, canvas: Canvas): void {
  const r = new Run(canvas);
  const all = r.all().filter((g) => g !== r.gone);
  const first = r.many(mapOf(all, () => written(r, text)));
  const shown = [...new Set(written(r, text))];
  r.chain(LETTERS, [r.at([[...shown, r.gone]], all, [], r.to(all, r.gone)), r.at([], all, [], first)]);
}

const DRAWS: Record<string, readonly Draw[]> = {
  bar: [cells, level('bar', barGlyph)],
  slider: [level('slider', sliderGlyph)],
  pie: [level('pie', pieGlyph)],
  ring: [level('ring', ringGlyph)],
  bars: [bars],
  line: [line],
  change: [change],
  stars: [stars],
  switch: [toggle],
  track: [track],
  keys: [keys],
  swatch: [swatch],
  cover: [cover],
  tally: [tally],
  beats: [beats],
  chords: [chords],
  dice: [dice],
  clock: [clock],
  hours: [hours],
  sum: [sum],
  heat: [heat],
  dots: [dots],
  tick: [tick],
  tabs: [tabs],
  knit: [knit],
  roman: [roman],
  morse: [morse],
  sort: [sort],
  metric: [convert(METRIC)],
  imperial: [convert(IMPERIAL)],
};

export const isDrawing = (name: string): boolean => Object.hasOwn(DRAWS, name);

/** Adds what `draw NAME` does to the letters of a run. */
export function drawRun(name: string, canvas: Canvas): void {
  for (const d of DRAWS[name] ?? []) d(new Run(canvas));
}

void arc;
