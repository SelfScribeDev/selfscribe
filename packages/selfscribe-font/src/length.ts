// The slider in the font that makes text shorter (`selfscribe/length` does the same for a page).
// Letters that can go have copies that close up to nothing in their fifth of the slider; which
// letters those are is read from the words around them, as text is shaped.
//
//   1. Every word and sign leaves a token for its kind just before it: an invisible glyph of a
//      class of its own, so that the lookups below see tokens and nothing else.
//   2. Rules over the tokens give each word a step: 0 stays for ever, 1 goes first, 5 last. What
//      a rule of the document drops has its step already, and is one token whatever its length.
//   3. A pass from the left settles which space goes with a word that goes, and which word takes
//      the capital when the first words of a sentence do.
//   4. The tokens hand their step to the letters after them, and are taken out.
//
// A font sees one line at a time, so whole sentences do not go here; the small words take the
// steps that sentences have on a page.

import type { Glyphs, Lookup, Subtable } from './gsub.js';

/** The words that can go: `LENGTH_WORDS` of `selfscribe/length`. */
export interface LengthWords {
  /** Kinds of words, by name; a word counts for the first kind it is in. */
  kinds: readonly (readonly [string, readonly string[]])[];
  /** Phrases that carry nothing; `{a|b|}` is a choice. */
  phrases: readonly string[];
  /** Long ways to say short things. */
  swaps: readonly (readonly [string, string])[];
}

/** The tag of the slider, its name in a program that shows it, and the places worth naming. */
export const LENGTH_AXIS = { tag: 'SHRT', name: 'Shorten', stops: [[20, 'No filler'], [40, 'No asides'], [100, 'Fewest words']] } as const;

export interface ShortenHost {
  /** Base letters: character to glyph. */
  glyphOf: ReadonlyMap<number, number>;
  /** Letters the rules coloured, by whether a letter or a sign was written there. */
  words: Glyphs;
  signs: Glyphs;
  /** What the rules drop, by step (index 1 to 5). */
  dropped: Glyphs[];
  /** The first glyph made for the rules, and the one after the last: those in no list above never stand in a text. */
  made: readonly [number, number];
  /** The note that stands at the end of the text. */
  end: number;
  blank: () => number;
  /** Copies of a letter: one that goes at a step, and one that comes at a step (and goes at a later one, unless 0). */
  gone: (glyph: number, step: number) => number;
  comes: (glyph: number, step: number, goes: number) => number;
  run: (l: Lookup) => void;
  sub: (l: Lookup) => number;
}

const KINDS = [
  'neg', 'keep', 'than', 'so', 'and', 'filler', 'degree', 'praise', 'an', 'the', 'that', 'owner', 'be', 'modal', 'verb', 'to', 'as', 'it', 'i', 'times', 'unit', 'long',
  'other', 'marked', 'name', 'number', 'comma', 'stop', 'open', 'glue', 'quote', 'quoted', 'left', 'right', 'gone', 'shut',
] as const;
type Kind = (typeof KINDS)[number];
/** Words with a kind of their own here, that a page tells apart by their letters. */
const OWN: Record<string, Kind> = { than: 'than', so: 'so', and: 'and', or: 'and', but: 'and', i: 'i', we: 'i' };

interface Token {
  /** Not decided, and the same for a word with a capital. */
  raw: number;
  cap: number;
  stay: number;
  /** Goes at step 1 to 5; the same for a word with a capital. */
  goes: number[];
  goesCap: number[];
}

/** Lookup flags: only the tokens; the tokens and the letters. */
const NET = 0x0302;
const TEXT = 0x0300;
const STEPS = [1, 2, 3, 4, 5];

/** `a {b|c|}d` as every phrase it stands for. */
export function phrasesOf(pattern: string): string[] {
  const m = /\{([^{}]*)\}/.exec(pattern);
  if (!m) return [pattern.replace(/ +/g, ' ').trim()];
  return [...new Set((m[1] as string).split('|').flatMap((way) => phrasesOf(pattern.slice(0, m.index) + way + pattern.slice(m.index + m[0].length))))];
}

/** Adds the lookups; the tokens it made, for the font to mark as such. */
export function shorten(h: ShortenHost, words: LengthWords | null): number[] {
  const tokens: number[] = [];
  const token = (): number => {
    const g = h.blank();
    tokens.push(g);
    return g;
  };
  const five = (): number[] => [0, ...STEPS.map(token)];
  const t = Object.fromEntries(KINDS.map((k) => [k, { raw: token(), cap: token(), stay: token(), goes: five(), goesCap: five() }])) as Record<Kind, Token>;
  const all = (k: Kind): number[] => [t[k].raw, t[k].cap, t[k].stay, ...t[k].goes.slice(1), ...t[k].goesCap.slice(1)];
  const of = (...kinds: Kind[]): number[] => kinds.flatMap(all);
  const but = (...kinds: Kind[]): number[] => of(...KINDS.filter((k) => !kinds.includes(k)));
  const every = of(...KINDS);

  const one = (map: ReadonlyMap<number, number>): number => h.sub({ type: 1, subtables: [{ kind: 'single', map }] });
  const many = (map: ReadonlyMap<number, readonly number[]>): number => h.sub({ type: 2, subtables: [{ kind: 'multiple', map }] });
  const chain = (before: Glyphs[], input: Glyphs, after: Glyphs[], lookup: number | null): Subtable => ({ kind: 'chain', before, input: [input], after, apply: lookup === null ? [] : [{ at: 0, lookup }] });
  /** Lookups run in one after another; a set with no letters matches nothing. */
  const run = (flag: number, subtables: Subtable[]): void => {
    const real = subtables.filter((s) => s.kind !== 'chain' || [...s.before, ...s.input, ...s.after].every((g) => g.length > 0));
    if (real.length) h.run({ type: 6, flag, subtables: real });
  };

  // ---------------------------------------------------------------- the letters
  const g = (c: string): number | undefined => h.glyphOf.get(c.codePointAt(0) as number);
  const at = (s: string): number[] => [...s].flatMap((c) => g(c) ?? []);
  const where = (test: RegExp): number[] => [...h.glyphOf].filter(([c]) => test.test(String.fromCodePoint(c))).map(([, id]) => id);
  // A set in one piece is a small table, so what never stands in a text goes with its neighbour.
  const lists = [h.words, h.signs, ...h.dropped.slice(1)];
  const wide = lists.map((): number[] => []);
  const listOf = new Map(lists.flatMap((ids, i) => ids.map((id): [number, number] => [id, i])));
  for (let id = h.made[0], last = 0; id < h.made[1]; id++) {
    last = listOf.get(id) ?? last;
    if ((lists[last] as Glyphs).length) (wide[last] as number[]).push(id);
  }
  const [coloured, signs, ...drops] = wide as [number[], number[], ...number[][]];
  const wordish = where(/[\p{L}\p{M}\p{N}_]/u);
  const digits = where(/\p{N}/u);
  const capitals = new Set(where(/\p{Lu}/u));
  const apostrophes = at("'\u2019");
  const spaces = at(' \u00a0');
  const space = new Set(spaces);
  const solid = [...h.glyphOf.values()].filter((id) => !space.has(id));
  /** Letters no word of the lists has: an aside with one of them in it stays. */
  const known = (c: number): boolean => c < 0x7f || (c >= 0xc0 && c <= 0xff) || (c >= 0x2010 && c <= 0x2026);
  const rare = [...h.glyphOf].filter(([c]) => !known(c) && c !== 0xa0).map(([, id]) => id);
  const letter = new Set([...wordish, ...apostrophes]);
  const dropped = drops.flat();
  /** What can stand after the last letter of a word. */
  const gap = [...[...h.glyphOf.values()].filter((id) => !letter.has(id)), h.end];
  const edge = [...gap, ...signs, ...dropped];
  const inWord = [...wordish, ...coloured];
  const before = (k: Kind, ids: Glyphs): number => many(new Map(ids.map((id) => [id, [capitals.has(id) ? t[k].cap : t[k].raw, id]])));

  // ---------------------------------------------------------------- 1. tokens
  const spelled = (s: string): number[] | null => {
    const ids = [...s].map((c) => g(c));
    return ids.every((id) => id !== undefined) ? (ids as number[]) : null;
  };
  const either = (first: string): number[] => [...new Set(at(first.toLowerCase() + first.toUpperCase()))];
  if (words) {
    // Set phrases, the longest first: all their letters go at the first step.
    const phrases = [...words.phrases.flatMap(phrasesOf).map((long): [string, string] => [long, '']), ...words.swaps].sort((a, b) => b[0].length - a[0].length);
    const goneOne = one(new Map([...new Set(phrases.flatMap(([long]) => at(long)))].concat(apostrophes).map((id) => [id, h.gone(id, 1)])));
    const starts = new Map<string, number>();
    const startOf = (first: string, short: string): number => {
      const key = `${first} ${short}`;
      let l = starts.get(key);
      if (l === undefined) {
        const map = new Map<number, number[]>();
        for (const id of either(first)) {
          const big = capitals.has(id);
          const put = spelled(big ? short.slice(0, 1).toUpperCase() + short.slice(1) : short) ?? [];
          map.set(id, [short ? (big ? t.other.cap : t.other.raw) : big ? (t.gone.goesCap[1] as number) : (t.gone.goes[1] as number), ...put.map((p) => h.comes(p, 1, 0)), h.gone(id, 1)]);
        }
        starts.set(key, (l = many(map)));
      }
      return l;
    };
    run(0, [
      chain([inWord], wordish, [], null),
      // `(as you know)` goes as an aside, brackets and all.
      chain([at('(')], wordish, [], null),
      ...phrases.flatMap(([long, short]): Subtable[] => {
        const ids = spelled(long);
        if (!ids || ids.length > 48 || (short && !spelled(short))) return [];
        const input = ids.map((id, i): Glyphs => (i === 0 ? either(long[0] as string) : long[i] === "'" ? apostrophes : [id]));
        // The first last: it turns into several, and moves the others along.
        return [{ kind: 'chain', before: [], input, after: [gap], apply: [...ids.map((_id, i) => ({ at: i, lookup: goneOne })).slice(1).reverse(), { at: 0, lookup: startOf(long[0] as string, short) }] }];
      }),
    ]);
  }

  // The words of the lists, and all others.
  const kindOf = new Map<string, Kind>();
  for (const [kind, list] of words?.kinds ?? [])
    for (const w of list) if (!kindOf.has(w)) kindOf.set(w, OWN[w] ?? ((KINDS as readonly string[]).includes(kind) ? (kind as Kind) : 'keep'));
  const leaves = new Map<Kind, number>();
  const leave = (k: Kind): number => {
    let l = leaves.get(k);
    if (l === undefined) leaves.set(k, (l = before(k, wordish)));
    return l;
  };
  const rareWords = rare.filter((id) => letter.has(id));
  run(0, [
    chain([], rareWords, [], leave('keep')),
    chain([inWord], wordish, [], null),
    chain([apostrophes, inWord], wordish, [], null),
    ...[...kindOf].flatMap(([w, kind]): Subtable[] => {
      const ids = spelled(w);
      return ids ? [chain([], either(w[0] as string), [...ids.slice(1).map((id, i): Glyphs => (w[i + 1] === "'" ? apostrophes : [id])), edge], leave(kind))] : [];
    }),
    chain([], digits, [], leave('number')),
    chain([], wordish, [], leave('other')),
  ]);

  // Signs, and what the rules coloured or drop.
  const kindsOfSigns: [Kind, number[]][] = [
    ['comma', at(',')],
    ['stop', at('.!?:;]}\u2026\u2013\u2014|\u00bb')],
    ['open', at('[{\u00ab\u201e\u2018*#>~`')],
    ['glue', at('-/\u2010\u2011&+=@\\')],
    ['quoted', at('\u201c')],
    ['quote', at('"\u201d')],
    ['left', at('(')],
    ['right', at(')')],
  ];
  const closing = new Map(at('*~`').map((id): [number, number[]] => [id, [t.name.raw, id]]));
  const rareSigns = rare.filter((id) => !letter.has(id) && !kindsOfSigns.some(([, ids]) => ids.includes(id)));
  const named = new Set([...kindsOfSigns.flatMap(([, ids]) => ids), ...wordish, ...spaces, ...rareSigns]);
  const others = solid.filter((id) => !named.has(id));
  const anything = [...h.glyphOf.values(), ...coloured, ...signs, ...dropped];
  /** Puts a token before some letters; a table holds no more than so many. */
  const mark = (id: number, ids: Glyphs): Subtable[] =>
    Array.from({ length: Math.ceil(ids.length / 6000) }, (_, i) => ids.slice(i * 6000, (i + 1) * 6000)).map((some) => chain([], some, [], many(new Map(some.map((x) => [x, [id, x]])))));
  run(0, [
    chain([inWord], apostrophes, [inWord], null),
    // After a letter a mark closes, as the second in `x` does: a sentence goes on after it.
    chain([[...inWord, ...digits]], at('*~`'), [], many(closing)),
    chain([at('*~`'), [t.name.raw]], at('*~`'), [], many(closing)),
    ...kindsOfSigns.flatMap(([k, ids]) => mark(t[k].raw, ids)),
    ...mark(t.keep.raw, rareSigns),
    ...mark(t.name.raw, others),
    chain([inWord], coloured, [], null),
    ...mark(t.marked.raw, h.words),
    // A bullet, a tick box: what comes after it begins a sentence.
    chain([anything], signs, [], null),
    ...mark(t.open.raw, h.signs),
    ...STEPS.flatMap((s) => {
      const ids = h.dropped[s] ?? [];
      const own = drops[s - 1] as number[];
      // The letters of a set phrase are the same, and have theirs.
      return [chain([[...own, t.gone.goes[s] as number, t.gone.goesCap[s] as number]], own, [], null), ...mark(t.gone.goes[s] as number, ids)];
    }),
  ]);

  // ---------------------------------------------------------------- 2. steps
  if (words) {
    const raws = (kinds: readonly Kind[]): number[] => kinds.map((k) => t[k].raw);
    const caps = (kinds: readonly Kind[]): number[] => kinds.map((k) => t[k].cap);
    // Between quotation marks the words are someone's own.
    const inside = [t.quoted.raw, t.quoted.stay];
    const open = [...raws(KINDS), ...caps(KINDS)].filter((id) => id !== t.quoted.raw && id !== t.quote.raw);
    run(NET, [
      chain([inside], [t.quote.raw], [], one(new Map([[t.quote.raw, t.quote.stay]]))),
      chain([], [t.quote.raw], [], one(new Map([[t.quote.raw, t.quoted.raw]]))),
      chain([inside], open, [], one(new Map(open.map((id) => [id, t.quoted.stay])))),
    ]);
    // An aside in brackets goes whole, unless a number, a `not` or a condition is in it.
    const light = KINDS.filter((k) => !['neg', 'keep', 'modal', 'number', 'quote', 'quoted', 'left', 'right', 'gone', 'shut'].includes(k));
    const lights = [...raws(light), ...caps(light)];
    const aside = t.gone.stay; // for now: the step comes when the bracket closes
    run(NET, [
      ...Array.from({ length: 14 }, (_, n) => chain([], [t.left.raw], [...Array.from({ length: n + 1 }, () => lights), [t.right.raw]], one(new Map([[t.left.raw, aside]])))),
      chain([[aside]], lights, [], one(new Map(lights.map((id) => [id, aside])))),
      chain([[aside]], [t.right.raw], [], one(new Map([[t.right.raw, t.shut.goes[2] as number]]))),
    ]);
    // A capital inside a sentence is a name, whatever the word. And a program may break a line in
    // the middle of a sentence and shape what follows alone: a small letter at the start stays.
    const small = raws(KINDS.filter((k) => !['gone', 'shut', 'comma', 'stop', 'open', 'glue', 'quote', 'quoted', 'left', 'right'].includes(k)));
    const capital = caps(KINDS);
    run(NET, [
      chain([but('stop', 'open', 'left', 'gone', 'shut')], capital, [], one(new Map(capital.map((id) => [id, t.name.stay])))),
      chain([every], small, [], null),
      chain([], small, [], one(new Map(small.map((id) => [id, t.keep.stay])))),
      chain([], [aside], [], one(new Map([[aside, t.gone.goes[2] as number]]))),
    ]);

    const rules: Subtable[] = [];
    /** `step` 0 stays. `back` and `ahead` are the words around it, nearest first. */
    const rule = (kinds: Kind[], step: number, back: number[][] = [], ahead: number[][] = [], which: 'small' | 'cap' | 'both' = 'both'): void => {
      const map = new Map<number, number>();
      for (const k of kinds) {
        if (which !== 'cap') map.set(t[k].raw, step ? (t[k].goes[step] as number) : t[k].stay);
        if (which !== 'small') map.set(t[k].cap, step ? (t[k].goesCap[step] as number) : t[k].stay);
      }
      rules.push(chain(back, [...map.keys()], ahead, one(map)));
    };
    const folding: Kind[] = ['filler', 'degree', 'praise', 'an', 'the', 'that', 'owner', 'be', 'it', 'i'];
    const says: Kind[] = ['filler', 'degree', 'praise'];
    const begins = of('stop', 'open', 'left', 'gone', 'shut');
    const verbs = of('be', 'verb', 'modal');
    const link = of('to', 'as');
    const extra = of('degree', 'filler');
    const article = of('an', 'the');
    /** Something comes after it: what a sentence ends on is its point. */
    const on = but('stop', 'comma', 'right');
    rule(folding, 0, [of('glue')]);
    rule(folding, 0, [], [of('glue')]);
    // `not unreasonably late` must not become `not late`.
    for (let n = 0; n < 8; n++) rule(says, 0, [...Array.from({ length: n }, () => but('stop', 'neg')), of('neg')]);
    rule(says, 0, [], [of('than')]);
    rule(says, 0, [of('as', 'so')]);
    rule(['degree', 'praise'], 0, [of('to')]);
    rule(['filler', 'degree'], 1, [of('comma')], [of('comma')]);
    rule(['filler', 'degree'], 1, [begins], [of('comma')]);
    rule(['filler', 'degree'], 1, [], [of('comma')], 'cap');
    // `very, very quickly`
    rule(['filler'], 1, [], [of('comma'), of('filler')]);
    rule(['degree'], 0, [begins]);
    rule(['degree'], 0, [], [], 'cap');
    // `This is an important change` is about being important.
    const about = [...verbs, ...link];
    for (const back of [[about], [[...extra, ...article], about], [extra, article, about]]) rule(['praise'], 0, back);
    // `a really important` would leave `a important`: these wait for the article to go.
    rule(['praise'], 3, [of('an')], [of('other', 'marked', 'praise')]);
    rule(['filler', 'degree'], 3, [of('an')], [on]);
    rule(['praise'], 2, [], [of('other', 'marked', 'praise')]);
    rule(['filler'], 1, [], [on]);
    rule(['degree'], 2, [], [on]);
    // A word with a look of its own cannot take the capital: `The **boat**` keeps its `The`.
    rule(['an', 'the', 'that', 'owner'], 0, [], [of('marked')], 'cap');
    rule(['an'], 0, [], [of('unit', 'long')]);
    rule(['the'], 0, [], [of('number')]);
    rule(['an', 'the'], 0, [of('times')]);
    rule(['an', 'the'], 3, [], [on]);
    rule(['that'], 0, [], [[...verbs, ...of('neg', 'to', 'keep', 'than', 'and', 'unit')]]);
    rule(['that'], 0, [link]);
    rule(['that'], 4, [], [on]);
    rule(['be'], 0, [], [of('neg')]);
    rule(['be'], 0, [], [], 'cap');
    rule(['be'], 0, [of('stop', 'open', 'left', 'comma', 'modal', 'that', 'owner', 'verb', 'neg', 'so')]);
    // `It late` is no better than `It is late`: the two go together, or stay.
    rule(['be'], 5, [(['it', 'i'] as const).flatMap((k) => [t[k].goes[5] as number, t[k].goesCap[5] as number])], [on]);
    rule(['be'], 0, [of('it', 'i')]);
    rule(['be'], 4, [], [on]);
    rule(['owner'], 0, [], [[...verbs, ...link]]);
    rule(['owner'], 5, [], [on]);
    // Only where a clause begins, and never so that `We pay` becomes the order `Pay`.
    for (const back of [begins, of('comma', 'and')]) {
      rule(['it', 'i'], 5, [back], [verbs]);
      rule(['it'], 5, [back], [of('other', 'marked')]);
    }
    rule(['it', 'i'], 5, [], [verbs], 'cap');
    rule(['it'], 5, [], [of('other', 'marked')], 'cap');
    // Whatever no rule takes, stays.
    rule([...KINDS], 0);
    run(NET, rules);
  }

  // ---------------------------------------------------------------- 3. spaces and capitals
  // Down to what matters now: goes at a step (with a capital or not), stays, or is a sign.
  const lead = { small: five(), cap: five() };
  const [stay, comma, stop, opens] = [token(), token(), token(), token()];
  const plain = new Map<number, number>();
  for (const k of KINDS) {
    const as = k === 'comma' ? comma : k === 'stop' ? stop : k === 'open' || k === 'left' ? opens : stay;
    for (const id of [t[k].raw, t[k].cap, t[k].stay]) plain.set(id, as);
    for (const s of STEPS) {
      plain.set(t[k].goes[s] as number, lead.small[s] as number);
      plain.set(t[k].goesCap[s] as number, lead.cap[s] as number);
    }
  }
  h.run({ type: 1, subtables: [{ kind: 'single', map: plain }] });

  /**
   * `goes`: the step this word goes at, 0 for never. `gap`: the step the space before it goes at.
   * `up`: the step it takes the capital at. `start`: it is among the first words of a sentence,
   * all of which go; the last of those is gone at `most` (0: the sentence had no capital).
   */
  interface State {
    goes: number;
    gap: number;
    up: number;
    start: 'line' | 'sentence' | null;
    most: number;
    sign: 'open' | 'stop' | 'comma' | null;
  }
  const states = new Map<string, { id: number; s: State }>();
  const state = (s: State): number => {
    const key = JSON.stringify([s.goes, s.gap, s.up, s.start, s.most, s.sign]);
    let x = states.get(key);
    if (!x) states.set(key, (x = { id: token(), s }));
    return x.id;
  };
  const inner = (goes: number): State => ({ goes, gap: goes, up: 0, start: null, most: 0, sign: null });
  /** After what stands: a word that goes takes the space before it. */
  const middle = new Map(STEPS.flatMap((s) => [[lead.small[s] as number, state(inner(s))], [lead.cap[s] as number, state(inner(s))]] as const));
  const fresh = (start: 'line' | 'sentence'): Map<number, number> =>
    new Map(
      STEPS.flatMap((s) => [
        // With no space before it, a word at the start of a line takes the one after it.
        [lead.cap[s] as number, state({ goes: s, gap: start === 'line' ? 0 : s, up: 0, start, most: s, sign: null })] as const,
        [lead.small[s] as number, state(start === 'line' ? { goes: s, gap: 0, up: 0, start, most: 0, sign: null } : inner(s))] as const,
      ]),
    );
  const [atLine, atSentence] = [fresh('line'), fresh('sentence')];
  // What follows the first words, until no new state appears.
  const after = new Map<string, { from: number[]; map: Map<number, number> }>();
  const done = new Set<number>();
  for (let again = true; again; ) {
    again = false;
    for (const { id, s } of [...states.values()]) {
      if (done.has(id) || !s.start) continue;
      done.add(id);
      again = true;
      const key = `${s.start} ${s.most} ${s.goes}`;
      const has = after.get(key);
      if (has) {
        has.from.push(id);
        continue;
      }
      const line = s.start === 'line';
      const gap = line ? s.goes : 0;
      const map = new Map<number, number>();
      for (const n of STEPS) {
        const up = s.most > 0 && s.most < n ? s.most : 0;
        const to = state({ goes: n, gap: line ? s.goes : n, up, start: s.start, most: s.most ? Math.max(s.most, n) : 0, sign: null });
        map.set(lead.small[n] as number, to).set(lead.cap[n] as number, to);
      }
      map.set(stay, state({ goes: 0, gap, up: s.most, start: null, most: 0, sign: null }));
      map.set(opens, state({ goes: 0, gap, up: 0, start: null, most: 0, sign: 'open' }));
      map.set(stop, state({ goes: 0, gap, up: 0, start: null, most: 0, sign: 'stop' }));
      // `Unfortunately, the …` loses its comma too.
      map.set(comma, state({ goes: s.goes, gap: 0, up: 0, start: s.start, most: s.most, sign: 'comma' }));
      after.set(key, { from: [id], map });
    }
  }
  const pick = (test: (s: State) => boolean): number[] => [...states.values()].filter((x) => test(x.s)).map((x) => x.id);
  // `The plan, however, works` loses both.
  const gone = STEPS.map((s) => ({ s, first: state({ goes: s, gap: 0, up: 0, start: null, most: 0, sign: 'comma' }), word: state(inner(s)) }));
  const leads = [...lead.small.slice(1), ...lead.cap.slice(1)];
  run(NET, [
    ...[...after.values()].map((a) => chain([a.from], [...a.map.keys()], [], one(a.map))),
    ...gone.map((x) => chain([], [comma], [[lead.small[x.s] as number, lead.cap[x.s] as number], [comma]], one(new Map([[comma, x.first]])))),
    ...gone.map((x) => chain([[x.word], [x.first]], [comma], [], one(new Map([[comma, x.first]])))),
    ...gone.map((x) => chain([[x.word]], [comma], [[lead.small[x.s] as number]], one(new Map([[comma, x.first]])))),
    chain([[opens, ...pick((s) => s.sign === 'open')]], leads, [], one(atLine)),
    chain([[stop, ...pick((s) => s.sign === 'stop')]], leads, [], one(atSentence)),
    chain([tokens], leads, [], one(middle)),
    chain([], leads, [], one(atLine)),
  ]);

  // ---------------------------------------------------------------- 4. letters
  // Only the letters that words of a step have get copies for it.
  const goesAt: Record<number, Kind[]> = { 1: ['filler', 'degree'], 2: ['degree', 'praise'], 3: ['filler', 'degree', 'praise', 'an', 'the'], 4: ['that', 'be'], 5: ['owner', 'it', 'i', 'be'] };
  const spread: Subtable[] = [];
  const close: Subtable[] = [];
  for (const s of STEPS) {
    const list = [...kindOf].filter(([, k]) => goesAt[s]?.includes(k)).map(([w]) => w);
    const firsts = new Set(list.map((w) => w[0] as string));
    const letters = new Set([...at([...new Set(list.join(''))].join('')), ...at([...firsts].join('').toUpperCase()), ...at(','), ...apostrophes]);
    if (s === 2 && words) for (const [c, id] of h.glyphOf) if (known(c) && !space.has(id)) letters.add(id);
    // A word that takes the capital for a while is two letters: the small one goes, and the
    // capital comes in its place.
    const rise = (up: number, goes: number, from: readonly string[]): number[] => {
      const states = pick((x) => x.up === up && x.goes === goes);
      const map = new Map<number, number[]>();
      if (states.length)
        for (const c of from) {
          const [small, big] = [g(c), g(c.toUpperCase())];
          if (small !== undefined && big !== undefined && small !== big) map.set(small, [h.gone(small, up), h.comes(big, up, goes)]);
        }
      if (map.size) spread.push(chain([states], [...map.keys()], [], many(map)));
      return [...map.values()].map((x) => x[1] as number);
    };
    if (words) rise(s, 0, [...'abcdefghijklmnopqrstuvwxyz']);
    const risen = STEPS.filter((up) => up < s).flatMap((up) => rise(up, s, [...firsts]));
    const from = pick((x) => x.goes === s);
    if (!from.length) continue;
    const map = new Map([...letters].map((id) => [id, h.gone(id, s)]));
    close.push(chain([[...from, ...map.values(), ...risen]], [...map.keys()], [], one(map)));
  }
  spread.push(...close);
  for (const s of STEPS) {
    const from = pick((x) => x.gap === s);
    const to = one(new Map(spaces.map((id) => [id, h.gone(id, s)])));
    // The marks of a coloured word may stand between the space and the word.
    for (let n = 0; n < 4; n++) spread.push(chain([], spaces, [...Array.from({ length: n }, () => signs), from], to));
  }
  run(TEXT, spread);
  h.run({ type: 2, subtables: [{ kind: 'multiple', map: new Map([...tokens, h.end].map((id) => [id, []])) }] });
  return tokens;
}
