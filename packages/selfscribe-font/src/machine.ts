// The matcher: a document's line, inline and word rules as OpenType substitutions that read a
// line of text the way the engine does. Nothing is guessed. A rule applies where the engine
// applies it, because the lookups below are the engine's own passes:
//
//   1. Every character is given two invisible companions: `x`, the look it has so far, and `t`,
//      a note the passes below write on. Letters never change until the end, so a pass can
//      always see what is really written.
//   2. The line's rule is found: longest pattern first, both ends anchored (D32).
//   3. Inline and word rules are found inside it, then inside what those hold (D35). For each
//      rule a pass from the right marks where the rest of its pattern is still to come; an
//      opening mark is only one if its closing mark is there. The first mark from the left
//      wins, then the longest pattern.
//   4. The look in `x` picks the coloured letter.
//
// A line is read whole whatever its length: a pass carries its answer from letter to letter.

import type { Glyphs, Lookup, Subtable } from './gsub.js';
import { PLAIN, type Drawing, type Look, type Looks } from './looks.js';
import { DIGITS, isEmpty, segmentsOf, type CharClass, type PatElem, type Segment, type Spelling } from './patterns.js';

/** A rule in force, highest priority first (what `compileRules` of `selfscribe-cm6/pattern` gives). */
export interface FontRule {
  rule: {
    id: number;
    where: 'block' | 'line' | 'inline' | 'word';
    pattern: string;
    target: string;
    classes: readonly string[];
    content: readonly number[];
    modifiers: {
      verbatim: boolean;
      keep: boolean;
      bound: boolean;
      group: string | null;
      split: { sep: string; target: string } | null;
      input: { kind: string; checked: boolean } | null;
      url: boolean;
    };
    style: { decls: readonly string[] } | null;
    /** Where the rule was written: the document's own rules get their looks first. */
    origin?: { level: string };
  };
  pattern: { open: readonly PatElem[]; close: readonly PatElem[] | null };
}

/** What happens to the marks: as typed, quiet (some drawn, such as a tick box), or gone. */
export type Marks = 'shown' | 'quiet' | 'hidden';

/** A look a letter can end up with, and the drawing that takes a mark's place. */
export interface Context {
  look: Look;
  draw: Drawing | null;
  scan: boolean;
  link: boolean;
}

/** The letters a look is needed for: glyph ids, or every one of them. */
export type Needed = ReadonlySet<number> | 'all';

export interface MachineOptions {
  marks: Marks;
  /** How deep marks inside marks are read. */
  depth: number;
  /** The most glyphs one font holds. */
  maxGlyphs: number;
  /** The letters (glyph ids) a mark inside a mark is made for; other letters stay plain there. */
  core: ReadonlySet<number>;
}

export interface Machine {
  lookups: Lookup[];
  /** The lookups the feature runs. */
  order: number[];
  /** Glyph id of each context, and what it looks like. */
  contexts: Map<number, Context>;
  /** The letters each look is needed for, by `lookKey`. */
  needed: Map<string, Needed>;
  /** Code point of each punctuation mark's twin: the same mark after a backslash. */
  twins: Map<number, number>;
  /** The backslash of an escape, a quiet mark of its own; null when the font has none. */
  escape: number | null;
  /** The first glyph id not taken. */
  next: number;
  /** Rules the font cannot follow, with why. */
  left: { id: number; why: string }[];
  /** Rules it does follow. */
  kept: number[];
  /** The invisible companions of the letters. */
  notes: number[];
  /** The one that stands at the end of the text. */
  end: number;
}

/** What two contexts share when their letters look the same. */
export const lookKey = (c: Context): string => JSON.stringify([c.look, c.draw]);

type Cond = 'end' | 'more' | 'free';

interface Program {
  r: FontRule['rule'];
  segs: Segment[];
  /** Words only: what a slot may hold. */
  word: 'word' | 'url' | null;
  states: Map<string, number>;
}

const isWordChar = (c: number): boolean => /[\p{L}\p{N}_]/u.test(String.fromCodePoint(c));
const PUNCT = [...'!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'].map((c) => c.codePointAt(0) as number);
const cp = (c: string): number => c.codePointAt(0) as number;
const SPACE: CharClass = new Set([0x20]);

/** Lines of the rules block itself, kept free of the document's marks. */
const RULE_LINES = ['line', 'inline', 'word', 'block', 'rewrite'];

export function buildMachine(rules: readonly FontRule[], looks: Looks, glyphOf: ReadonlyMap<number, number>, first: number, options: MachineOptions): Machine {
  let next = first;
  const alloc = (): number => next++;
  const left: Machine['left'] = [];
  const kept: number[] = [];

  // ---------------------------------------------------------------- characters
  const twins = new Map<number, number>();
  for (const p of PUNCT) if (glyphOf.has(p)) twins.set(p, alloc());
  const escape = glyphOf.has(0x5c) ? alloc() : null;
  const plainChars: number[] = [...glyphOf.values()];
  const any: Glyphs = [...plainChars, ...twins.values(), ...(escape === null ? [] : [escape])];
  const classes = new Map<CharClass, Glyphs>();
  const chars = (c: CharClass): Glyphs => {
    let g = classes.get(c);
    if (!g) classes.set(c, (g = [...c].flatMap((p) => glyphOf.get(p) ?? [])));
    return g;
  };
  const except = (...sets: Glyphs[]): Glyphs => {
    const out = new Set(sets.flat());
    return any.filter((g) => !out.has(g));
  };
  const minus = (a: Glyphs, b: Glyphs): Glyphs => {
    const out = new Set(b);
    return a.filter((g) => !out.has(g));
  };
  const word: Glyphs = [...glyphOf].filter(([c]) => isWordChar(c)).map(([, g]) => g);
  const inner: Glyphs = [...'-.:/'].flatMap((c) => glyphOf.get(cp(c)) ?? []);
  /** For the edges of words an escaped underscore is still a letter of the word (D36). */
  const edge: Glyphs = [...word, ...(twins.has(0x5f) ? [twins.get(0x5f) as number] : [])];
  const notWord = except(edge);
  const urlEnds: Glyphs = [...".,;:!?'*_~)]"].flatMap((c) => glyphOf.get(cp(c)) ?? []);
  const urlStop: Glyphs = [0x20, 0xa0, cp('<'), cp('>'), cp('"'), cp('`')].flatMap((c) => glyphOf.get(c) ?? []);
  const urlBody = except(urlStop, urlEnds, [...twins.values(), ...(escape === null ? [] : [escape])]);
  const space = chars(SPACE);
  const solidChars = except(space);

  const BEG = alloc();
  const END = alloc();

  // ---------------------------------------------------------------- the rules as programs
  const programs = (list: readonly FontRule[], where: 'line' | 'inline'): Program[] =>
    list.flatMap((f): Program[] => {
      const { rule } = f;
      const hasSlot = f.pattern.open.some((e) => e.kind === 'slot');
      const segs = segmentsOf(f.pattern.open, where === 'inline');
      const drop = (why: string): Program[] => {
        left.push({ id: rule.id, why });
        return [];
      };
      if (!segs) return drop('its pattern has too many number slots');
      const usable = segs.map((s) => ({ ...s, spellings: s.spellings.filter((x) => x.classes.every((c) => chars(c).length > 0)) }));
      if (usable.some((s) => s.spellings.length === 0)) return drop('its marks are not letters this font has');
      if (usable.some((s, i) => i > 0 && i < usable.length - 1 && isEmpty(s))) return drop('its pattern has two slots side by side');
      if (where === 'inline' && isEmpty(usable[0] as Segment)) return drop('its pattern starts with a slot');
      kept.push(rule.id);
      return [{ r: rule, segs: usable, word: rule.where === 'word' && hasSlot ? (rule.modifiers.url ? 'url' : 'word') : null, states: new Map() }];
    });

  // A fence line is a line of marks; what is between two fences is on other lines, which a
  // font cannot see, so it is read like any other text.
  const fences: FontRule[] = [];
  for (const f of rules) {
    if (f.rule.where !== 'block' || !f.pattern.close) continue;
    const quiet = { ...f.rule, target: '', classes: [], style: null, content: [], modifiers: { ...f.rule.modifiers, split: null, keep: false, verbatim: true, group: null, input: null } };
    const trimmed = (elems: readonly PatElem[]): PatElem[] => elems.flatMap((e): PatElem[] => (e.kind !== 'lit' ? [e] : e.text.trim() ? [{ kind: 'lit', text: e.text.trim() }] : []));
    const open = trimmed(f.pattern.open);
    const close = trimmed(f.pattern.close);
    if (open[0]?.kind !== 'lit' || close[0]?.kind !== 'lit') {
      left.push({ id: f.rule.id, why: 'its first or last line starts with a slot' });
      continue;
    }
    if (open.every((e) => e.kind === 'lit')) fences.push({ rule: quiet, pattern: { open: [...open, { kind: 'slot', n: 1 }, ...close], close: null } });
    fences.push({ rule: quiet, pattern: { open, close: null } }, { rule: quiet, pattern: { open: close, close: null } });
  }
  const ruleLines: FontRule[] = RULE_LINES.map((w) => ({
    rule: { id: 0, where: 'line', pattern: `${w} _ -> _`, target: '', classes: [], content: [1, 2], style: null, modifiers: { verbatim: true, keep: true, bound: false, group: null, split: null, input: null, url: false } },
    pattern: { open: [{ kind: 'lit', text: `${w} ` }, { kind: 'slot', n: 1 }, { kind: 'lit', text: ' -> ' }, { kind: 'slot', n: 2 }], close: null },
  }));
  const ofWhere = (w: string): FontRule[] => rules.filter((f) => f.rule.where === w);
  const linePrograms = programs([...fences, ...ruleLines, ...ofWhere('line')], 'line');
  const inlinePrograms = programs(rules.filter((f) => f.rule.where === 'inline' || f.rule.where === 'word'), 'inline');

  // ---------------------------------------------------------------- notes (`t` glyphs)
  const maxMark = Math.max(1, ...[...linePrograms, ...inlinePrograms].map((p) => p.segs.length));
  const MARKS = Array.from({ length: maxMark + 1 }, (_, i) => i);
  type Kind = 'mid' | 'start' | 'end' | 'both';
  const kinds: Record<Kind, number[]> = { mid: MARKS.map(alloc), start: MARKS.map(alloc), end: MARKS.map(alloc), both: MARKS.map(alloc) };
  const T0 = kinds.mid[0] as number;
  const INDENT = alloc();
  const TRAIL = alloc();
  const solid: Glyphs = Object.values(kinds).flat();
  const starts: Glyphs = [...kinds.start, ...kinds.both];
  const ends: Glyphs = [...kinds.end, ...kinds.both];
  const withMark = (families: Iterable<readonly number[]>, from: number, to: number): Glyphs => [...families].flatMap((f) => f.slice(from, to + 1));

  /** For an inline rule: the note "this rule starts here", with each mark beside it. */
  const claims = new Map<string, number[]>();
  for (const [i, p] of inlinePrograms.entries()) for (const a of (p.segs[0] as Segment).spellings.keys()) claims.set(`${i}:${a}`, MARKS.map(alloc));
  const inlineFamilies: readonly number[][] = [kinds.mid, ...claims.values()];
  const neutral: Glyphs = inlineFamilies.flat();

  // Where the reader is inside a rule: which letter of a mark, or in which slot.
  const stateParts = new Map<number, { p: Program; part: 'mark' | 'slot' | 'cut'; seg: number; at: number }>();
  const state = (p: Program, part: 'mark' | 'slot' | 'cut', seg: number, spelling = 0, at = 0): number => {
    const key = `${part}:${seg}:${spelling}:${at}`;
    let g = p.states.get(key);
    if (g === undefined) {
      p.states.set(key, (g = alloc()));
      stateParts.set(g, { p, part, seg, at });
    }
    return g;
  };
  for (const p of new Set([...linePrograms, ...inlinePrograms])) {
    for (const [j, s] of p.segs.entries()) {
      for (const [a, sp] of s.spellings.entries()) for (const at of sp.classes.keys()) state(p, 'mark', j, a, at);
      if (s.slot !== null) state(p, 'slot', j);
    }
    if (p.r.modifiers.split) state(p, 'cut', 0);
  }
  const allStates = [...stateParts.keys()];
  const anyT: Glyphs = [...solid, INDENT, TRAIL, ...[...claims.values()].flat(), ...allStates];

  // ---------------------------------------------------------------- looks (`x` glyphs)
  const contexts = new Map<number, Context>();
  const byKey = new Map<string, number>();
  const needed = new Map<string, Needed>();
  let spent = next + 4 * glyphOf.size;
  const size = (n: Needed): number => (n === 'all' ? glyphOf.size : n.size);
  /** What a context costs in glyphs beyond what is there already. */
  const cost = (c: Context, letters: Needed): number => {
    const has = needed.get(lookKey(c));
    if (has === 'all' || c.look === PLAIN) return 0;
    if (has === undefined) return size(letters);
    return letters === 'all' ? glyphOf.size - has.size : [...letters].filter((g) => !has.has(g)).length;
  };
  const context = (c: Context, letters: Needed): number => {
    const look = lookKey(c);
    spent += cost(c, letters);
    const has = needed.get(look);
    needed.set(look, has === 'all' || letters === 'all' ? 'all' : new Set([...(has ?? []), ...letters]));
    const key = `${c.scan ? 1 : 0}${c.link ? 1 : 0}${look}`;
    let g = byKey.get(key);
    if (g === undefined) {
      byKey.set(key, (g = alloc()));
      contexts.set(g, c);
    }
    return g;
  };
  const X0 = context({ look: PLAIN, draw: null, scan: true, link: false }, 'all');

  /** What stands in the place of the marks of a rule, letter by letter. */
  const drawingOf = (p: Program, seg: number, at: number, len: number, text: string): Drawing | 'gone' | null => {
    if (options.marks === 'shown') return null;
    const { target, modifiers } = p.r;
    if (target === 'tr' && text === '|') return 'edge';
    if (seg !== 0) return null;
    if (target === 'hr' && p.segs.length === 1) return at === 0 ? 'rule' : 'gone';
    const box = modifiers.input && modifiers.input.kind !== 'text' ? (p.segs[0] as Segment).spellings[0] : undefined;
    if (box) {
      const written = box.classes.map((c) => String.fromCodePoint([...c][0] as number)).join('');
      const m = /[[(].?[\])]/.exec(written);
      if (m) {
        if (at === m.index) return modifiers.input?.checked ? 'ticked' : 'box';
        return at === len - 1 && text === ' ' ? null : 'gone';
      }
    }
    if (target === 'li' && at === 0 && /^[-*+]$/.test(text)) return 'bullet';
    if (/^blockquote/.test(modifiers.group ?? '') && at === 0 && text === '>') return 'bar';
    return null;
  };

  const contextFor = (from: Context, s: { p: Program; part: 'mark' | 'slot' | 'cut'; seg: number; at: number }): Context => {
    const { p } = s;
    const { r } = p;
    const outer = r.modifiers.group ? /^([\w-]+)?(?:\.([\w.-]+))?/.exec(r.modifiers.group) : null;
    const wrapped = outer ? looks.apply(from.look, outer[1] === 'blockquote' ? '' : (outer[1] ?? ''), (outer[2] ?? '').split('.').filter(Boolean), []) : from.look;
    const own = r.target === 'hidden' || r.target === '' ? looks.mark(from.look) : looks.apply(wrapped, r.target, r.classes, r.style?.decls ?? []);
    const link = from.link || r.target === 'a';
    const whole = r.where === 'word' && p.word === null;
    if (whole || (s.part !== 'slot' && r.modifiers.keep)) return { look: own, draw: null, scan: false, link };
    const slot = p.segs[s.seg]?.slot ?? null;
    if (s.part === 'slot' && slot !== null && r.content.includes(slot)) {
      let look = own;
      if (r.modifiers.split) {
        const m = /^([\w-]+)?(?:\.([\w.-]+))?/.exec(r.modifiers.split.target);
        look = looks.apply(own, m?.[1] ?? '', (m?.[2] ?? '').split('.').filter(Boolean), []);
      }
      // What draws itself is read by the drawing, not for marks inside it.
      return { look, draw: null, scan: !look.draw && !r.modifiers.verbatim && p.word === null && r.target !== 'hidden', link };
    }
    const hides = (options.marks === 'hidden' || own.draw !== null) && r.where !== 'block' && r.target !== '' && r.target !== 'hidden' && r.content.length > 0;
    if (s.part === 'slot') return { look: options.marks === 'shown' ? { ...own, draw: null } : { ...looks.aside(own), gone: hides }, draw: null, scan: false, link };
    if (options.marks === 'shown') return { look: { ...own, draw: null }, draw: null, scan: false, link };
    const sp = p.segs[s.seg]?.spellings[0] as Spelling;
    const text = s.part === 'cut' ? (r.modifiers.split?.sep ?? '') : String.fromCodePoint([...(sp.classes[s.at] ?? SPACE)][0] as number);
    const draw = drawingOf(p, s.part === 'cut' ? 1 : s.seg, s.at, sp.classes.length, text);
    const named = p.segs[s.seg]?.spellings[0]?.classes.some((c) => [...c].some((x) => isWordChar(x) && !DIGITS.has(x))) ?? false;
    const quiet = named && s.part === 'mark' ? looks.name(own, r.classes, r.style?.decls ?? []) : looks.mark(own);
    // Numbers of a list are read, not hidden.
    const digit = /\d/.test(text);
    if (draw === 'gone') return { look: { ...quiet, gone: true }, draw: null, scan: false, link };
    if (draw) return { look: { ...quiet, fg: draw === 'ticked' ? own.fg : quiet.fg, scale: 1, raise: 0, bold: false }, draw, scan: false, link };
    return { look: { ...quiet, gone: hides && !digit && !(r.target === 'li' || r.modifiers.input) }, draw: null, scan: false, link };
  };

  /** The letters that can stand at a place in a rule. */
  const lettersAt = (s: { p: Program; part: 'mark' | 'slot' | 'cut'; seg: number; at: number }): readonly number[] | null => {
    if (s.part === 'slot') return null;
    if (s.part === 'cut') return [glyphOf.get(cp(s.p.r.modifiers.split?.sep ?? '')) ?? 0].filter(Boolean);
    return (s.p.segs[s.seg]?.spellings ?? []).flatMap((sp) => (sp.classes[s.at] ? [...chars(sp.classes[s.at] as CharClass)] : []));
  };

  // Where each state leads from each look, worked out until no new look appears or the font is
  // full. A rule gets all its looks or none, so a mark is never half coloured: with no room
  // left, a rule inside another keeps the look around it.
  const leads = new Map<number, Map<number, number>>();
  const seen = new Set([X0]);
  const full = new Set<number>();
  const enter = (from: number, p: Program, slots: Needed): number[] => {
    const f = contexts.get(from) as Context;
    const parts = [...p.states.values()].map((s) => {
      const at = stateParts.get(s) as { p: Program; part: 'mark' | 'slot' | 'cut'; seg: number; at: number };
      const own = lettersAt(at);
      return { s, to: contextFor(f, at), letters: own ? new Set(own) : slots };
    });
    const fresh = new Map(parts.map((x) => [lookKey(x.to), cost(x.to, x.letters)]));
    const fits = spent + [...fresh.values()].reduce((a, b) => a + b, 0) <= options.maxGlyphs;
    if (!fits && from === X0) full.add(p.r.id);
    const found: number[] = [];
    for (const { s, to, letters } of parts) {
      const x = fits ? context(to, letters) : from;
      let m = leads.get(s);
      if (!m) leads.set(s, (m = new Map()));
      m.set(from, x);
      if (!seen.has(x)) found.push(x);
      seen.add(x);
    }
    return found;
  };
  const statesOf = (list: readonly Program[]): number[] => list.flatMap((p) => [...p.states.values()]);
  const builtIn = (p: Program): number => (p.r.origin?.level === 'builtin' || p.r.id === 0 ? 1 : 0);
  /** The document's own rules matter more than a rulebook's: their looks are made first. */
  const rank = new Map<number, number>([[X0, 0]]);
  let frontier: number[] = [X0];
  for (const p of [...linePrograms].sort((a, b) => builtIn(a) - builtIn(b)))
    for (const x of enter(X0, p, 'all')) {
      rank.set(x, builtIn(p));
      frontier.push(x);
    }
  for (let d = 0; d < options.depth; d++) {
    const pairs = frontier
      .filter((x) => contexts.get(x)?.scan)
      .flatMap((x) => inlinePrograms.filter((p) => !(contexts.get(x)?.link && p.r.target === 'a')).map((p) => ({ x, p, r: (rank.get(x) ?? 0) + builtIn(p) })))
      .sort((a, b) => a.r - b.r);
    frontier = [];
    for (const { x, p, r } of pairs)
      for (const y of enter(x, p, d === 0 && x === X0 ? 'all' : options.core)) {
        rank.set(y, r);
        frontier.push(y);
      }
  }
  for (const id of full) if (id > 0) left.push({ id, why: 'the font is full' });
  const anyX: Glyphs = [...contexts.keys()];
  const scan: Glyphs = anyX.filter((x) => contexts.get(x)?.scan);
  const noScan: Glyphs = anyX.filter((x) => !contexts.get(x)?.scan);
  const scanNoLink: Glyphs = scan.filter((x) => !contexts.get(x)?.link);

  // ---------------------------------------------------------------- lookups
  const lookups: Lookup[] = [];
  const order: number[] = [];
  const singles = new Map<string, number>();
  const single = (map: ReadonlyMap<number, number>): number => {
    const key = [...map].join(';');
    let at = singles.get(key);
    if (at === undefined) singles.set(key, (at = lookups.push({ type: 1, subtables: [{ kind: 'single', map }] }) - 1));
    return at;
  };
  // The lookups a chain calls are not run by themselves; a feature runs in index order.
  const run = (l: Lookup): void => {
    if (l.subtables.length) order.push(lookups.push(l) - 1);
  };
  const toOne = (from: Glyphs, to: number): Map<number, number> => new Map(from.map((g) => [g, to]));
  const chain = (before: Glyphs[], input: Glyphs, after: Glyphs[], map: ReadonlyMap<number, number> | null): Subtable => ({
    kind: 'chain',
    before,
    input: [input],
    after,
    apply: map ? [{ at: 0, lookup: single(map) }] : [],
  });

  // Escapes: a backslash and the punctuation after it become twins no mark matches.
  if (escape !== null) {
    const bs = glyphOf.get(0x5c) as number;
    const swap = single(new Map([...twins].map(([c, g]) => [glyphOf.get(c) as number, g])));
    run({ type: 6, subtables: [{ kind: 'chain', before: [], input: [[bs], [...twins.keys()].map((c) => glyphOf.get(c) as number)], after: [], apply: [{ at: 0, lookup: single(new Map([[bs, escape]])) }, { at: 1, lookup: swap }] }] });
  }
  // The two ends of the text, then the companions.
  const begin = lookups.push({ type: 2, subtables: [{ kind: 'multiple', map: new Map(any.map((g) => [g, [BEG, g]])) }] }) - 1;
  const finish = lookups.push({ type: 2, subtables: [{ kind: 'multiple', map: new Map(any.map((g) => [g, [g, END]])) }] }) - 1;
  run({ type: 6, subtables: [chain([any], any, [], null), { kind: 'chain', before: [], input: [any], after: [], apply: [{ at: 0, lookup: begin }] }] });
  run({ type: 6, subtables: [chain([], any, [any], null), { kind: 'chain', before: [], input: [any], after: [], apply: [{ at: 0, lookup: finish }] }] });
  run({ type: 2, subtables: [{ kind: 'multiple', map: new Map(any.map((g) => [g, [g, X0, T0]])) }] });
  // Where the line's text starts and ends, spaces aside.
  const M0 = [T0];
  const startOne = toOne(M0, kinds.start[0] as number);
  run({
    type: 6,
    subtables: [
      chain([anyX, space, [BEG]], M0, [], toOne(M0, INDENT)),
      chain([anyX, space, [INDENT]], M0, [], toOne(M0, INDENT)),
      chain([anyX, any, [BEG]], M0, [], startOne),
      chain([anyX, any, [INDENT]], M0, [], startOne),
    ],
  });
  const ending = new Map([[T0, kinds.end[0] as number], [kinds.start[0] as number, kinds.both[0] as number]]);
  run({
    type: 8,
    subtables: [
      { kind: 'reverse', before: [anyX, space], after: [[END]], map: toOne(M0, TRAIL) },
      { kind: 'reverse', before: [anyX, space], after: [space, anyX, [TRAIL]], map: toOne(M0, TRAIL) },
      { kind: 'reverse', before: [anyX, solidChars], after: [[END]], map: ending },
      { kind: 'reverse', before: [anyX, solidChars], after: [space, anyX, [TRAIL]], map: ending },
    ],
  });

  /** What must follow the last letter of a spelling: a list of alternatives. */
  const follows = (sp: Spelling, within: Glyphs, outside: Glyphs, needsBreak: boolean): { good: Glyphs[][]; bad: Glyphs[][] } => {
    const stop = sp.notNext ? chars(sp.notNext) : null;
    if (!stop && !needsBreak) return { good: [[]], bad: [] };
    const good: Glyphs[][] = [[[END]]];
    const bad: Glyphs[][] = [];
    if (needsBreak) {
      good.push([except(edge, stop ?? [])]);
      bad.push([stop ? minus(edge, stop) : edge]);
      if (stop) {
        const stopWord = stop.filter((g) => word.includes(g));
        const stopOther = minus(stop, stopWord);
        if (stopOther.length) good.push([stopOther, outside]);
        if (stopWord.length) bad.push([stopWord, outside]);
      }
    } else if (stop) {
      good.push([except(stop)], [stop, outside]);
    }
    void within;
    return { good: good.filter((g) => g.every((x) => x.length)), bad: bad.filter((g) => g.every((x) => x.length)) };
  };

  /** The letters of a spelling after the one at the caret, with the last one's note. */
  const rest = (sp: Spelling, from: number, xs: Glyphs, last: Glyphs): Glyphs[] =>
    sp.classes.slice(from).flatMap((c, i, list) => [chars(c), xs, i === list.length - 1 ? last : anyT]);

  /** Marks, from the right, where segment j and all after it are still to come (as mark j). */
  const reverseMarks = (p: Program, families: readonly (readonly number[])[], xs: Glyphs, line: boolean): { mark: Lookup; unmark: Lookup } | null => {
    const n = p.segs.length - 1;
    const real = p.segs.map((s, j) => ({ s, j })).filter(({ s, j }) => j > 0 && !isEmpty(s));
    const bare = families.map((f) => f[0] as number);
    if (real.length === 0) {
      if (!p.word) return null;
      // A word that runs into the end of what may be read (`_@ana_`) is not one: marked 1.
      const cutShort = new Map(families.map((f) => [f[0] as number, f[1] as number]));
      const body = p.word === 'word' ? [...word, ...inner] : except(urlStop);
      const subtables: Subtable[] = [
        { kind: 'reverse', before: [xs], after: [edge, noScan], map: cutShort },
        { kind: 'reverse', before: [xs], after: [body, xs, withMark(families, 1, 1)], map: cutShort },
      ];
      return { mark: { type: 8, subtables }, unmark: { type: 1, subtables: [{ kind: 'single', map: new Map(families.map((f) => [f[1] as number, f[0] as number])) }] } };
    }
    const to = (j: number): Map<number, number> => new Map(families.map((f) => [f[0] as number, f[j] as number]));
    const keep = new Map(bare.map((g) => [g, g]));
    const subtables: Subtable[] = [];
    const before: Glyphs[] = p.word === 'word' ? [xs, word] : [xs];
    for (const { s, j } of real) {
      const isLast = j === n;
      const thenSlot = !isLast && isEmpty(p.segs[j + 1] as Segment);
      const lastNote: Glyphs = line ? (isLast ? ends : thenSlot ? solid : withMark(families, 1, j + 1)) : isLast || thenSlot ? anyT : withMark(families, 1, j + 1);
      for (const sp of s.spellings) {
        const after = rest(sp, 0, xs, lastNote);
        if (line) {
          subtables.push({ kind: 'reverse', before, after, map: to(j) });
          continue;
        }
        const wordEnd = p.word !== null && isLast && (sp.classes[sp.classes.length - 1] as CharClass).size > 0 && [...(sp.classes[sp.classes.length - 1] as CharClass)].every(isWordChar);
        const ok = follows(sp, xs, noScan, isLast && (p.r.modifiers.bound || wordEnd));
        const tail = p.word && thenSlot ? [[word, xs]] : null;
        for (const g of tail ?? ok.good) subtables.push({ kind: 'reverse', before, after: [...after, ...g], map: to(j) });
        for (const g of ok.bad) subtables.push({ kind: 'reverse', before, after: [...after, ...g], map: keep });
      }
      const through: Glyphs = p.word === 'word' ? [...word, ...inner] : p.word === 'url' ? except(urlStop, [...twins.values(), ...(escape === null ? [] : [escape])]) : any;
      subtables.push({ kind: 'reverse', before: [xs], after: [through, xs, withMark(families, j, j)], map: to(j) });
    }
    const unmark = new Map(families.flatMap((f) => f.slice(1).map((g): [number, number] => [g, f[0] as number])));
    return { mark: { type: 8, subtables }, unmark: { type: 1, subtables: [{ kind: 'single', map: unmark }] } };
  };

  /** The passes that walk through a rule once its start is known. */
  const walk = (p: Program, input: Glyphs, line: boolean): Subtable[] => {
    const out: Subtable[] = [];
    const n = p.segs.length - 1;
    const step = (s: number, only: Glyphs = input): Map<number, number> => toOne(only, s);
    for (const [j, seg] of p.segs.entries()) {
      for (const [a, sp] of seg.spellings.entries())
        for (let at = 0; at + 1 < sp.classes.length; at++) out.push(chain([anyX, any, [state(p, 'mark', j, a, at)]], input, [], step(state(p, 'mark', j, a, at + 1))));
      if (seg.slot === null) continue;
      const inSlot = state(p, 'slot', j);
      const from: number[] = [inSlot, ...seg.spellings.flatMap((sp, a) => (sp.classes.length ? [state(p, 'mark', j, a, sp.classes.length - 1)] : []))];
      const cut = p.r.modifiers.split && [...p.r.modifiers.split.sep].length === 1 && p.r.content.includes(seg.slot) ? state(p, 'cut', 0) : null;
      if (cut !== null) from.push(cut);
      const nextSeg = p.segs[j + 1] as Segment;
      if (!isEmpty(nextSeg)) {
        for (const [b, sp] of nextSeg.spellings.entries()) {
          const one = sp.classes.length === 1;
          const lastNote = line && j + 1 === n ? ends : anyT;
          const only = one && line && j + 1 === n ? ends : input;
          const xs = line ? anyX : scan;
          const after = rest(sp, 1, xs, lastNote);
          for (const g of line ? [[]] : follows(sp, scan, noScan, false).good) out.push(chain([xs, chars(sp.classes[0] as CharClass), from], only, [...after, ...g], step(state(p, 'mark', j + 1, b, 0), only)));
        }
      }
      if (cut !== null) {
        const sep = glyphOf.get(cp(p.r.modifiers.split?.sep ?? ''));
        if (sep !== undefined) out.push(chain([anyX, [sep], from], input, [], step(cut)));
      }
      if (p.word === 'word' || p.word === 'url') {
        const [body, joins] = p.word === 'word' ? [word, inner] : [urlBody, urlEnds];
        out.push(chain([scan, body, from], input, [], step(inSlot)));
        // A dot or a dash belongs to the word when the word goes on after it.
        for (let k = 0; k < 3; k++) out.push(chain([scan, joins, from], input, [...Array.from({ length: k }, () => [joins, scan, anyT]).flat(), body, scan], step(inSlot)));
      } else out.push(chain([line ? anyX : scan, any, from], input, [], step(inSlot)));
    }
    return out;
  };

  // ---- the line's own rule
  const lineFamilies = Object.values(kinds);
  let open: Subtable[] = [];
  const flush = (): void => {
    run({ type: 6, subtables: open });
    open = [];
  };
  for (const p of linePrograms) {
    const n = p.segs.length - 1;
    const s0 = p.segs[0] as Segment;
    const s1 = p.segs[1];
    const marks = reverseMarks(p, lineFamilies, anyX, true);
    if (marks) {
      flush();
      run(marks.mark);
    }
    const cond: Cond = n === 0 ? 'end' : s1 && !isEmpty(s1) ? 'more' : 'free';
    const note = (g: Glyphs): Glyphs => (cond === 'end' ? g.filter((x) => ends.includes(x)) : cond === 'more' ? g.filter((x) => lineFamilies.some((f) => f[1] === x)) : g);
    if (isEmpty(s0)) {
      if (s1 && cond === 'more') {
        for (const [a, sp] of s1.spellings.entries()) {
          const only = sp.classes.length === 1 && n === 1 ? kinds.both : starts;
          open.push(chain([anyX, chars(sp.classes[0] as CharClass)], only, rest(sp, 1, anyX, n === 1 ? ends : solid), toOne(only, state(p, 'mark', 1, a, 0))));
        }
      }
      const only = note(starts);
      open.push(chain([anyX, any], only, [], toOne(only, state(p, 'slot', 0))));
    } else {
      for (const [a, sp] of s0.spellings.entries()) {
        const one = sp.classes.length === 1;
        const only = one ? note(starts) : starts;
        open.push(chain([anyX, chars(sp.classes[0] as CharClass)], only, rest(sp, 1, anyX, note(solid)), toOne(only, state(p, 'mark', 0, a, 0))));
      }
    }
    if (marks) {
      flush();
      run(marks.unmark);
    }
  }
  flush();
  const lineInput: Glyphs = [...solid, TRAIL];
  run({ type: 6, subtables: linePrograms.flatMap((p) => walk(p, lineInput, true)) });

  /** Writes what was found into the looks, then clears the notes. */
  const settle = (list: readonly Program[], from: Glyphs): Lookup => {
    const groups = new Map<string, { states: number[]; map: Map<number, number> }>();
    for (const s of statesOf(list)) {
      const all = leads.get(s);
      if (!all) continue;
      const map = new Map([...all].filter(([x]) => from.includes(x)));
      if (map.size === 0) continue;
      const key = [...map].sort((a, b) => a[0] - b[0]).join(';');
      const g = groups.get(key);
      if (g) g.states.push(s);
      else groups.set(key, { states: [s], map });
    }
    return { type: 6, subtables: [...groups.values()].map((g) => chain([], [...g.map.keys()], [g.states], g.map)) };
  };
  const clear: Lookup = { type: 1, subtables: [{ kind: 'single', map: toOne(anyT, T0) }] };
  run(settle(linePrograms, [X0]));
  run(clear);

  // ---- inline and word rules, once per depth: the same tables run again on what is inside
  if (inlinePrograms.length) {
    const pass: Lookup[] = [];
    for (const [i, p] of inlinePrograms.entries()) {
      const n = p.segs.length - 1;
      const s0 = p.segs[0] as Segment;
      const s1 = p.segs[1];
      const marks = reverseMarks(p, inlineFamilies, scan, false);
      if (marks) pass.push(marks.mark);
      const here = p.r.target === 'a' ? scanNoLink : scan;
      const free = kinds.mid;
      const subtables: Subtable[] = [];
      for (const [a, sp] of s0.spellings.entries()) {
        const one = sp.classes.length === 1;
        const firstWord = p.word !== null || [...(sp.classes[0] as CharClass)].every(isWordChar);
        const lastWord = [...(sp.classes[sp.classes.length - 1] as CharClass)].every(isWordChar);
        const isWord = p.r.where === 'word';
        const breakBefore = p.r.modifiers.bound || (isWord && firstWord);
        const start = [here, chars(sp.classes[0] as CharClass)];
        const befores: Glyphs[][] = breakBefore ? [[...start, [BEG]], [...start, anyT, anyX, notWord]] : [start];
        const more = s1 && !isEmpty(s1);
        const lastNote: Glyphs = more ? withMark(inlineFamilies, 1, 1) : p.word ? withMark(inlineFamilies, 0, 0) : anyT;
        const only = one && more ? [free[1] as number] : one && p.word ? [free[0] as number] : free;
        const after = rest(sp, 1, scan, lastNote);
        const claim = toOne(only, (claims.get(`${i}:${a}`) as number[])[0] as number);
        const content = s0.slot !== null && p.r.content.includes(s0.slot);
        if (more && content && !p.word) {
          // Nothing between the marks: the rule does not apply here.
          for (const cl of (s1 as Segment).spellings)
            for (const g of follows(cl, scan, noScan, false).good) subtables.push(chain(start, only, [...after, ...rest(cl, 0, scan, anyT), ...g], null));
        }
        const tails: Glyphs[][] = n === 0 ? follows(sp, scan, noScan, p.r.modifiers.bound || (isWord && lastWord)).good : p.word && !more ? [[word, scan]] : [[]];
        for (const b of befores) for (const t of tails) subtables.push(chain(b, only, [...after, ...t], claim));
      }
      pass.push({ type: 6, subtables });
      if (marks) pass.push(marks.unmark);
    }
    const begins = new Map<number, number>();
    for (const [i, p] of inlinePrograms.entries()) for (const a of (p.segs[0] as Segment).spellings.keys()) for (const g of claims.get(`${i}:${a}`) as number[]) begins.set(g, state(p, 'mark', 0, a, 0));
    pass.push({ type: 6, subtables: [...inlinePrograms.flatMap((p) => walk(p, neutral, false)), chain([], [...begins.keys()], [], begins)] });
    pass.push(settle(inlinePrograms, scan), clear);
    for (let d = 0; d < options.depth; d++) for (const l of pass) run(l);
  }

  return { lookups, order, contexts, needed, twins, escape, next, left, kept: [...new Set(kept)].filter((id) => id > 0), notes: [...anyT, ...anyX, BEG, END], end: END };
}
