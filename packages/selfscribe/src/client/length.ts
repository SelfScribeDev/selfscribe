// `selfscribe/length`: the same text, shorter (D288). A length from 0 (all of it) to 100 (its core)
// folds away what a text can do without, in five steps, and nothing is rewritten: the words left are
// the writer's own, in their order. What a rule marks `drop 1` to `drop 5` goes at that step, and
// `drop never` stays. English text also loses, in this order:
//   1  set phrases and filler, and long ways to say short things
//   2  asides, words of degree, words of praise
//   3  sentences that only add detail to the one before
//   4  all but the first sentence of a paragraph and what a reader has to do or know
//   5  the small words: articles, `is`, `that`, and `I` or `it` before a verb
//
// What changes a meaning is never folded: `not` and what follows it, numbers, names, `must`,
// `was`, `some`, `only`, and words between quotation marks, in code or in bold. A sentence goes
// whole or stays, and one with an order, a warning, a question or bold in it stays.
//
// `planOf` and `shorter` are plain functions over text. `foldIn` prepares a rendered page,
// `setLength` moves it, `unfoldIn` puts the page back as it was.

/** 1 folds first, 5 last. */
export type Step = 1 | 2 | 3 | 4 | 5;

export interface Fold {
  from: number;
  to: number;
  step: Step;
  /** Shorter words that take its place. */
  put?: string;
  /** When those go too, with the sentence they are in. */
  gone?: Step;
}

/** A letter that becomes a capital, when the words before it in its sentence have gone. */
export interface Rise {
  at: number;
  step: Step;
}

export interface Plan {
  folds: Fold[];
  rises: Rise[];
}

/** A stretch of the text that is decided already: by a rule, or because it is code or a quotation. */
export interface Part {
  from: number;
  to: number;
  step: Step | 0;
  /** The sentence it is in stays as well. */
  stays?: boolean;
}

export interface PlanOptions {
  parts?: readonly Part[];
  /** Fold the words of English that say little (default yes). Without it only `parts` fold. */
  words?: boolean;
}

// ---------------------------------------------------------------- the words

const list = (s: string): string[] => s.trim().split(/\s+/);

type Kind =
  | 'filler' // very, basically
  | 'degree' // remarkably, hugely
  | 'praise' // important, wonderful
  | 'an'
  | 'the'
  | 'that' // that, this, its
  | 'owner' // my, your
  | 'be' // is, are
  | 'modal'
  | 'verb'
  | 'to' // of, in, by
  | 'as'
  | 'it' // it, I, we
  | 'times' // twice a day
  | 'unit' // miles an hour, this winter
  | 'long' // as long as
  | 'neg'
  | 'keep'
  | 'other'
  | 'name'
  | 'number'
  | 'comma'
  | 'stop'
  | 'open'
  | 'glue'
  | 'gone';

/** The first list a word is in counts. A word in none of them stays. */
const LISTS: readonly (readonly [Kind, readonly string[]])[] = [
  ['neg', list("not no never none nothing nobody neither nor without hardly barely rarely scarcely seldom cannot don't doesn't didn't isn't aren't wasn't weren't won't wouldn't can't couldn't shouldn't mustn't hasn't haven't hadn't needn't ain't unless")],
  ['keep', list('except until if but only or and before after less more fewer most least all any every each both some than almost nearly just-about same other which-ever')],
  ['filler', list('very really quite just simply basically actually literally definitely certainly truly absolutely essentially obviously clearly naturally indeed however therefore furthermore moreover additionally please kindly nevertheless nonetheless hopefully honestly frankly importantly interestingly unfortunately fortunately luckily thankfully sadly ultimately overall undoubtedly rather')],
  [
    'degree',
    list(
      'extremely incredibly highly hugely greatly deeply remarkably surprisingly amazingly astonishingly exceptionally extraordinarily especially particularly notably strikingly staggeringly stunningly wonderfully beautifully perfectly utterly thoroughly entirely wholly totally completely fully tremendously immensely enormously vastly massively profoundly intensely awfully terribly horribly dreadfully insanely ridiculously seriously genuinely sincerely evidently undeniably unquestionably fundamentally warmly successfully considerably significantly substantially',
    ),
  ],
  ['praise', list('great wonderful amazing excellent fantastic lovely beautiful important crucial vital comprehensive robust innovative valued various numerous exciting outstanding brilliant superb')],
  ['an', ['a', 'an']],
  ['the', ['the']],
  ['that', list('that this these those its which')],
  ['owner', list('my your our')],
  ['be', list('is are am being')],
  ['modal', list('must should may might can could shall will would be')],
  ['verb', list('has have had do does did so was were been')],
  ['to', list('of for at to in on by from into onto with through during across among upon towards along around about beneath below above behind beyond between within over under')],
  ['as', ['as']],
  ['it', list('it i we there')],
  ['times', list('once twice times')],
  ['unit', list('day week month year hour minute second night person kilo mile litre head time morning afternoon evening weekend spring summer autumn winter season quarter term')],
  ['long', list('long soon much many well far lot bit few little')],
];
const KIND_OF: ReadonlyMap<string, Kind> = new Map(LISTS.flatMap(([kind, words]) => words.map((w): [string, Kind] => [w, kind])).reverse());

/** Set phrases that carry nothing. */
const EMPTY = [
  /\b[Ii]t (?:is|was) (?:also )?(?:important|worth|useful) (?:to (?:note|remember|mention)|noting|mentioning|remembering|pointing out) that\b/g,
  /\b(?:I|[Ww]e) (?:just |also )?(?:wanted|would like|want) to (?:let you know|inform you|tell you|say)(?: that)?\b/g,
  /\b(?:I|[Ww]e) (?:am|are) (?:just )?writing to (?:let you know|inform you|tell you)(?: that)?\b/g,
  /\b[Aa]s (?:you (?:may |might |will )?(?:already )?(?:know|be aware|are aware)|(?:previously |already )?(?:mentioned|discussed|noted)(?: above| earlier| before)?|a matter of fact)\b/g,
  /\bI hope (?:that )?(?:this (?:email|message|letter) finds you well|you are (?:well|doing well))\b/g,
  /\b(?:[Pp]lease )?(?:[Dd]o not|[Dd]on['’]t) hesitate to\b|\b[Pp]lease feel free to\b/g,
  /\b(?:[Aa]t the end of the day|[Nn]eedless to say|[Tt]o be honest|[Oo]f course|[Ii]n other words|[Bb]y the way|[Tt]he fact of the matter is that|[Ii]t goes without saying that|[Ww]hen all is said and done|[Ii]n this day and age|[Ss]imply put|[Pp]ut simply)\b/g,
  // `very, very`
  /(?<=\b(?:very|really|truly|quite)), (?:very|really|truly|quite)\b|(?<=\bso), so\b/gi,
  /\b[Ii]n order(?= to\b)/g,
  /\b[Ii]n the process of(?= \p{L}+ing\b)/gu,
];

/** Long ways to say short things. */
const SHORT: readonly (readonly [string, string])[] = [
  ['due to the fact that', 'because'],
  ['owing to the fact that', 'because'],
  ['in spite of the fact that', 'although'],
  ['despite the fact that', 'although'],
  ['at this point in time', 'now'],
  ['at the present time', 'now'],
  ['at this moment in time', 'now'],
  ['in the event that', 'if'],
  ['in the near future', 'soon'],
  ['a large number of', 'many'],
  ['a great deal of', 'much'],
  ['the majority of', 'most'],
  ['for the purpose of', 'for'],
  ['with regard to', 'about'],
  ['in regard to', 'about'],
  ['with reference to', 'about'],
  ['in relation to', 'about'],
  ['in addition to', 'besides'],
  ['in the absence of', 'without'],
  ['in close proximity to', 'near'],
  ['until such time as', 'until'],
  ['on a regular basis', 'regularly'],
  ['on a daily basis', 'daily'],
  ['on a weekly basis', 'weekly'],
  ['prior to', 'before'],
  ['subsequent to', 'after'],
  ['has the ability to', 'can'],
  ['have the ability to', 'can'],
  ['is able to', 'can'],
  ['are able to', 'can'],
];

/**
 * The same words for something that cannot run this file, such as a font (`selfscribe-font` takes
 * them as `length`): words by kind, phrases that carry nothing (`{a|b|}` is a choice), and long
 * ways to say short things.
 */
export const LENGTH_WORDS: { kinds: readonly (readonly [string, readonly string[]])[]; phrases: readonly string[]; swaps: readonly (readonly [string, string])[] } = {
  kinds: LISTS,
  phrases: [
    'it is {also |}{important|worth|useful} {to note|to remember|to mention|noting|mentioning|remembering} that',
    '{i|we} {just |}{wanted|would like|want} to {let you know|inform you|tell you|say} that',
    '{i am|we are} writing to {let you know|inform you|tell you} that',
    'as {you know|you may know|you are aware|you may be aware|previously mentioned|mentioned above|mentioned earlier|discussed|a matter of fact}',
    '{do not|don\'t} hesitate to',
    'please feel free to',
    'at the end of the day',
    'needless to say',
    'to be honest',
    'of course',
    'in other words',
    'by the way',
    'it goes without saying that',
    'in this day and age',
    'simply put',
    'put simply',
  ],
  swaps: [...SHORT, ['in order to', 'to']],
};
const SHORT_OF: ReadonlyMap<string, string> = new Map(SHORT);
const SHORT_RE = new RegExp(`(?<![\\p{L}\\p{N}'’-])(?:${SHORT.map(([long]) => long).join('|')})(?![\\p{L}\\p{N}'’-])`, 'giu');

/** An aside with a number, a negative or an order in it may matter, so it stays. */
const WEIGHTY = /\p{N}|n['’]t\b|\b(?:not|no|never|none|without|unless|except|only|must|if|until|see|shall)\b/iu;
const ASIDES = [/\([^()]*\)/g, /, (?:which|who|whose|where)\b[^,.;:!?()]*,/g];

/** Words between quotation marks are someone's own. */
const QUOTED = /“[^”]*”|"[^"\n]*"|«[^»]*»|„[^“”]*[“”]|(?<![\p{L}\p{N}])‘[^’]*’(?![\p{L}\p{N}])/gu;

const ENGLISH = new Set(list('the and of is that with you this have was are for will be it not from they we to in on or as by his her their has been would can which when there if what'));

/** Whether a text reads as English, by its small words. */
export function isEnglish(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  if (!words.length) return false;
  const sample = words.length > 2000 ? words.slice(0, 2000) : words;
  return sample.filter((w) => ENGLISH.has(w)).length / sample.length >= 0.16;
}

// ---------------------------------------------------------------- the plan

interface Piece {
  from: number;
  to: number;
  kind: Kind | 'gap';
  /** Its first letter is a capital. */
  cap: boolean;
  step: Step | 0;
  put?: string;
  gone?: Step;
  /** Decided as a whole: a rule, a set phrase, an aside. */
  whole: boolean;
  stays?: boolean;
  /** It goes because its sentence does. */
  sentence?: boolean;
}

const TOKEN = /(\s+)|(\p{N}(?:[\p{L}\p{M}\p{N}]|[.,:](?=\p{N}))*)|([\p{L}\p{M}](?:[\p{L}\p{M}\p{N}_]|['’](?=\p{L}))*)|([\s\S])/gu;

function kindOfSign(c: string): Kind {
  if (c === ',') return 'comma';
  if ('.!?:;)]}”…–—|»'.includes(c)) return 'stop';
  if ('([{“"«„‘*_#>~`'.includes(c)) return 'open';
  if ('-/‐‑&+=@\\'.includes(c)) return 'glue';
  return 'name';
}

function piecesOf(text: string, parts: readonly Part[], words: boolean): Piece[] {
  // What is decided as a whole, first come first served.
  const wholes: (Part & { put?: string })[] = [...parts];
  const take = (from: number, to: number, step: Step | 0, put?: string): void => {
    if (wholes.some((w) => from < w.to && to > w.from)) return;
    wholes.push({ from, to, step, ...(put ? { put } : {}) });
  };
  if (words) {
    for (const m of text.matchAll(QUOTED)) take(m.index, m.index + m[0].length, 0);
    for (const re of ASIDES)
      for (const m of text.matchAll(re)) if (!WEIGHTY.test(m[0])) take(m.index, m.index + m[0].length, 2);
    for (const re of EMPTY) for (const m of text.matchAll(re)) take(m.index, m.index + m[0].length, 1);
    for (const m of text.matchAll(SHORT_RE)) {
      const put = SHORT_OF.get(m[0].toLowerCase()) as string;
      take(m.index, m.index + m[0].length, 1, /^\p{Lu}/u.test(m[0]) ? (put[0] as string).toUpperCase() + put.slice(1) : put);
    }
  }
  wholes.sort((a, b) => a.from - b.from);
  const out: Piece[] = [];
  let at = 0;
  const read = (end: number): void => {
    for (const m of text.slice(at, end).matchAll(TOKEN)) {
      const [t, gap, number, word] = m;
      const from = at + m.index;
      let kind: Piece['kind'];
      if (gap !== undefined) kind = 'gap';
      else if (number !== undefined) kind = 'number';
      else if (word !== undefined) kind = /\p{N}/u.test(word) ? 'number' : (KIND_OF.get(word.toLowerCase().replace('’', "'")) ?? 'other');
      else kind = kindOfSign(t);
      out.push({ from, to: from + t.length, kind, cap: word !== undefined && /^\p{Lu}/u.test(word), step: 0, whole: false });
    }
    at = end;
  };
  for (const w of wholes) {
    if (w.to <= w.from || w.from < at) continue;
    read(w.from);
    const first = /[\p{L}\p{N}]/u.exec(text.slice(w.from, w.to));
    out.push({ from: w.from, to: w.to, kind: w.put || !w.step ? 'name' : 'gone', cap: first !== null && /\p{Lu}/u.test(first[0]), step: w.step, whole: true, ...(w.put ? { put: w.put } : {}), ...(w.stays ? { stays: true } : {}) });
    at = w.to;
  }
  read(text.length);
  return out;
}

const has = (kinds: string): ((k: Kind | undefined) => boolean) => {
  const set = new Set(kinds.split(' '));
  return (k) => k !== undefined && set.has(k);
};
const END = has('stop comma');
const VERB = has('be verb modal');
const EXTRA = has('degree filler');
const ARTICLE = has('an the');
const LINK = has('to as');
const START = has('stop open gone');

/** When a word may go: 0 for never. `t` are the words and signs of the text without its spaces. */
function stepOf(t: readonly Piece[], i: number, text: string): Step | 0 {
  const k = (n: number): Kind | undefined => t[i + n]?.kind as Kind | undefined;
  const me = t[i] as Piece;
  const [kind, before, after] = [me.kind as Kind, k(-1), k(1)];
  const opens = before === undefined || START(before);
  const word = (n: number): string => (t[i + n] ? text.slice((t[i + n] as Piece).from, (t[i + n] as Piece).to).toLowerCase() : '');
  // `state-of-the-art`, `and/or`
  if (before === 'glue' || after === 'glue') return 0;
  // A capital inside a sentence is a name, whatever the word.
  if (me.cap && !opens) return 0;
  switch (kind) {
    case 'filler':
    case 'degree':
    case 'praise': {
      // `not unreasonably late` must not become `not late`, and `very` after `not` says how much.
      for (let n = 1; n <= 9; n++) {
        const b = k(-n);
        if (b === undefined || b === 'stop') break;
        if (b === 'neg') return 0;
      }
      if (word(1) === 'than' || (LINK(before) && kind !== 'filler')) return 0;
      // `as very`, `so really`
      if (before === 'as' || word(-1) === 'so') return 0;
      // What a sentence ends on is its point: `it works perfectly.`
      if (after === undefined || after === 'stop' || (after === 'comma' && !opens && before !== 'comma')) return 0;
      if (kind === 'degree' && opens && after !== 'comma') return 0;
      if (kind === 'praise') {
        // `This is an important change` is about being important.
        const back = [before, k(-2), k(-3)];
        if (VERB(back[0]) || LINK(back[0])) return 0;
        if ((EXTRA(back[0]) || ARTICLE(back[0])) && (VERB(back[1]) || LINK(back[1]))) return 0;
        if (EXTRA(back[0]) && ARTICLE(back[1]) && (VERB(back[2]) || LINK(back[2]))) return 0;
        if (after !== 'other' && after !== 'praise') return 0;
      }
      // `a really important` would leave `a important`: these wait for the article to go.
      if (before === 'an') return 5;
      return kind === 'filler' || (opens && after === 'comma') || (before === 'comma' && after === 'comma') ? 1 : 2;
    }
    case 'an':
      if (after === 'unit' || after === 'long' || before === 'times') return 0;
      return after === undefined || END(after) ? 0 : 5;
    case 'the':
      return before === 'times' || after === undefined || END(after) || after === 'number' ? 0 : 5;
    case 'that':
      if (after === undefined || END(after) || VERB(after) || after === 'neg' || LINK(before)) return 0;
      // `this` alone at the start points at what was said.
      return after === 'to' || after === 'keep' || after === 'unit' ? 0 : 5;
    case 'be':
      if (after === undefined || END(after) || after === 'neg' || (opens && before !== 'gone') || before === 'comma' || before === 'modal' || before === 'that' || before === 'owner' || before === 'verb' || before === 'neg') return 0;
      return 5;
    case 'owner':
      return after === undefined || END(after) || VERB(after) || LINK(after) || word(1) === 'opinion' || word(1) === 'view' ? 0 : 5;
    case 'it':
      // Only where a clause begins, and never so that `We pay` becomes the order `Pay`.
      if (after === undefined || END(after) || after === 'neg' || !(opens || before === 'comma' || /^(?:and|or|but)$/.test(word(-1)))) return 0;
      return VERB(after) || (/^(?:it|there)$/.test(word(0)) && after === 'other') ? 5 : 0;
    default:
      return 0;
  }
}

/** A full stop after these ends no sentence. */
const SHORTENED = /(?:^|[^\p{L}])(?:\p{L}|mr|mrs|ms|dr|st|prof|sr|jr|vs|etc|approx|inc|ltd|co|dept|fig|vol|pp?|e\.g|i\.e|a\.m|p\.m)$/iu;

/** The sentences of a text, a paragraph at a time. */
function sentencesOf(text: string): { from: number; to: number }[][] {
  const out: { from: number; to: number }[][] = [];
  let from = 0;
  let said: { from: number; to: number }[] = [];
  const add = (to: number): void => {
    if (/[\p{L}\p{N}]/u.test(text.slice(from, to))) said.push({ from, to });
    from = to;
  };
  for (const m of text.matchAll(/[.!?…]+[)\]"”’']*(?=\s|$)|\n\s*\n/gu)) {
    if (/^\n/.test(m[0])) {
      add(m.index);
      from = m.index + m[0].length;
      if (said.length) out.push(said);
      said = [];
      continue;
    }
    const next = /\S/.exec(text.slice(m.index + m[0].length));
    if (m[0] === '.' && SHORTENED.test(text.slice(Math.max(0, m.index - 8), m.index))) continue;
    if (next && /\p{Ll}/u.test(next[0])) continue;
    add(m.index + m[0].length);
    // The space after it belongs to the next one: it goes when that does.
  }
  add(text.length);
  if (said.length) out.push(said);
  return out;
}

/** What a reader has to do, must not do, or is asked. */
const MATTERS = /\b(?:must|need(?:s|ed)? to|ha(?:ve|s|d) to|required?|shall|please|make sure|be sure|remember|never|not|no|cannot|unless|except|only|if|warning|danger(?:ous)?|careful|urgent|deadline|agreed|decided)\b|n['’]t\b|\?|!/iu;
/** An appointment: a day or an hour that is still to come. */
const DAY = /\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b|\b\d{1,2}(?:[:.]\d\d| ?[ap]\.?m)\b/;
const COMING = /\b(?:will|should|by|before|until|due|from|starts?|ends?|opens?|closes?|moves?|arrives?|goes|comes|is|are)\b/i;
/** Something to know: a figure, a name, a reason, a turn. */
const TELLS = /\p{N}|[£$€]|\S\s+\p{Lu}\p{L}|\b(?:will|because|but|now|new|until|instead|should|means?)\b/u;
/** It says the same again, closer. */
const AGAIN = /^\s*(?:for (?:example|instance)|in fact|indeed|incidentally|in particular|in other words|as (?:you know|usual)|after all|by the way)\b/i;
/** It leans on the sentence before it. */
const LEANS = /^\s*(?:it|its|they|their|them|he|she|his|her|this|that|these|those|both|neither|either|such|but|however|so|then|and|or|also|therefore|otherwise|instead|still|yet|even so|after that|because of this|the (?:first|second|third|other|others|former|latter))\b/i;

/** The sentences that go, and when: 3 for detail, 4 for all but what matters most. */
function sentenceSteps(text: string, stays: (from: number, to: number) => boolean, empty: (from: number, to: number) => boolean): { from: number; to: number; step: Step }[] {
  const out: { from: number; to: number; step: Step }[] = [];
  for (const said of sentencesOf(text)) {
    const is = said.map((s) => text.slice(s.from, s.to));
    // `Good news!` is not what a paragraph is about, nor is `I hope you are well.`: the next one is.
    const lead = Math.max(0, is.findIndex((s, i) => wordsIn(s) >= 4 && !empty((said[i] as Part).from, (said[i] as Part).to)));
    const steps = is.map((s, i): number => {
      if (i <= lead || stays((said[i] as Part).from, (said[i] as Part).to)) return 9;
      // What brings in the list or the block that follows.
      if (i === said.length - 1 && /:\s*$/.test(s)) return 9;
      if (AGAIN.test(s)) return 3;
      return MATTERS.test(s) || (DAY.test(s) && COMING.test(s)) ? 9 : TELLS.test(s.trimStart()) ? 4 : 3;
    });
    for (let i = steps.length - 2; i > lead; i--) if (LEANS.test(is[i + 1] as string)) steps[i] = Math.max(steps[i] as number, steps[i + 1] as number);
    said.forEach((s, i) => {
      if ((steps[i] as number) < 9) out.push({ ...s, step: steps[i] as Step });
    });
  }
  return out;
}

/** What of `text` folds, and when. */
export function planOf(text: string, options: PlanOptions = {}): Plan {
  const { parts = [], words = true } = options;
  const all = piecesOf(text, parts, words);
  const t = all.filter((p) => p.kind !== 'gap');
  if (words) t.forEach((p, i) => p.whole || (p.step = stepOf(t, i, text)));

  // A sentence is not folded word by word until nothing is left of it.
  const isWord = (p: Piece): boolean => p.whole || !(p.kind === 'comma' || p.kind === 'stop' || p.kind === 'open' || p.kind === 'glue');
  const ends = (p: Piece): boolean => p.kind === 'stop' && /[.!?…]/.test(text.slice(p.from, p.to));
  for (let i = 0; i < t.length; ) {
    let end = i;
    while (end < t.length && !ends(t[end] as Piece)) end++;
    const said = t.slice(i, end).filter(isWord);
    if (said.length && said.every((p) => p.step > 0) && !said.every((p) => p.whole)) for (const p of said) if (!p.whole) p.step = 0;
    i = end + 1;
  }

  // A sentence that goes takes the space before it, and what is in it that had not gone by then.
  if (words) {
    const inside = (from: number, to: number): Piece[] => all.filter((p) => p.from < to && p.to > from);
    const steps = sentenceSteps(
      text,
      (from, to) => inside(from, to).some((p) => p.stays),
      (from, to) => inside(from, to).every((p) => p.kind === 'gap' || !isWord(p) || (p.step > 0 && p.step <= 2 && !p.put)),
    );
    for (const s of steps)
      for (const p of all) {
        if (p.from < s.from || p.to > s.to) continue;
        if (p.put !== undefined) p.gone = s.step;
        else if (!p.step || p.step >= s.step) {
          p.step = s.step;
          p.sentence = true;
        }
      }
  }

  // Each takes a space and its commas along, so that what is left is written as text should be.
  const gone = (p: Piece, step: number): boolean => (p.put !== undefined ? (p.gone ?? 9) <= step : p.step > 0 && p.step <= step);
  const near = (i: number, by: 1 | -1, step: number): number => {
    let n = i + by;
    while (all[n] && gone(all[n] as Piece, step)) n += by;
    return n;
  };
  const rises: Rise[] = [];
  for (let step = 1 as Step; step <= 5; step++) {
    // Those already gone at this step are only the ones dealt with: the rest still stand.
    const waiting = all.filter((p) => p.step === step && p.put === undefined && !p.sentence);
    for (const p of waiting) p.step = 0;
    for (const p of waiting) {
      const i = all.indexOf(p);
      p.step = step;
      const sign = (n: number): Kind | 'gap' | undefined => all[n]?.kind;
      let left = near(i, -1, step);
      const gapLeft = sign(left) === 'gap' ? left : -1;
      const prior = gapLeft >= 0 ? near(left, -1, step) : left;
      let right = near(i, 1, step);
      const starts = sign(prior) === undefined || sign(prior) === 'stop' || sign(prior) === 'open';
      const comma = (starts || !/[,(]/.test(text[p.from] as string)) && sign(right) === 'comma';
      // `, who is young, however, did not`: the aside before it ends on a comma of its own.
      const paused = sign(prior) === 'comma' || (all[prior]?.whole === true && text[(all[prior] as Piece).to - 1] === ',');
      if (comma && (starts || (paused && p.kind !== 'praise'))) {
        (all[right] as Piece).step = step;
        if (sign(prior) === 'comma') (all[prior] as Piece).step = step;
        right = near(i, 1, step);
      }
      // A sentence that has gone takes its full stop.
      if (starts && all[right] && ends(all[right] as Piece) && (sign(prior) === undefined || ends(all[prior] as Piece))) {
        (all[right] as Piece).step = step;
        right = near(i, 1, step);
      }
      left = near(i, -1, step);
      if (sign(left) === 'gap') (all[left] as Piece).step = step;
      else if ((sign(left) === undefined || sign(left) === 'open') && sign(right) === 'gap') (all[right] as Piece).step = step;
    }
    // The first word left of a sentence takes the capital of the one it began with.
    let first: Piece | null = null;
    let shown = false;
    let begins = true;
    for (const p of all) {
      if (p.kind === 'gap') continue;
      if (ends(p)) {
        begins = true;
        continue;
      }
      if (begins && isWord(p)) {
        first = p;
        shown = false;
        begins = false;
      }
      if (shown || !first || !isWord(p) || gone(p, step)) continue;
      shown = true;
      if (p === first || !first.cap || p.cap || p.whole && p.put === undefined) continue;
      if (/^\p{Ll}+(?:['’]\p{Ll}+)*$/u.test(text.slice(p.from, p.to)) && !rises.some((r) => r.at === p.from)) rises.push({ at: p.from, step });
    }
  }
  const folds: Fold[] = [];
  for (const p of all) {
    if (!p.step) continue;
    const last = folds[folds.length - 1];
    if (last && last.to === p.from && last.step === p.step && !last.put && !p.put) last.to = p.to;
    else folds.push({ from: p.from, to: p.to, step: p.step, ...(p.put ? { put: p.put } : {}), ...(p.gone ? { gone: p.gone } : {}) });
  }
  return { folds, rises };
}

/** What a text is after each step, for the label of a slider. */
export const LENGTH_NAMES = ['All of it', 'No filler', 'No asides', 'Less detail', 'Main points', 'Fewest words'] as const;

/** How many steps are done at a length from 0 to 100. */
export const stepsAt = (length: number): number => Math.floor(Math.max(0, Math.min(100, length)) / 20 + 1e-6);

/** A plain text at a length from 0 (all of it) to 100 (its core). */
export function shorter(text: string, length: number, options?: PlanOptions): string {
  const done = stepsAt(length);
  const { folds, rises } = planOf(text, options);
  const up = new Set(rises.filter((r) => r.step <= done).map((r) => r.at));
  let out = '';
  let at = 0;
  const copy = (end: number): void => {
    for (let i = at; i < end; i++) out += up.has(i) ? (text[i] as string).toUpperCase() : text[i];
  };
  for (const f of folds) {
    if (f.step > done) continue;
    copy(f.from);
    if (f.put && (f.gone ?? 9) > done) out += f.put;
    at = f.to;
  }
  copy(text.length);
  return out;
}

// ---------------------------------------------------------------- a page

/** The styles a folded page needs, once, where the page is. */
export const LENGTH_CSS = `.self-fold, .self-low { font-size: calc(1em * clamp(0, var(--self-at) - var(--self-length, 0) / 20, 1)) }
[data-self-length] .self-swap::after, [data-self-length] .self-rise::before { font-size: calc(1em * clamp(0, var(--self-length) / 20 - var(--self-at) + 1, 1)) }
[data-self-length] .self-swap::after { content: attr(data-put) }
[data-self-length] .self-rise::before { content: attr(data-cap) }
[data-self-length] .self-fold-block { zoom: clamp(0.02, var(--self-at) - var(--self-length) / 20, 1); opacity: clamp(0, var(--self-at) - var(--self-length) / 20, 1) }
${[1, 2, 3, 4, 5].map((n) => `[data-self-length="${n}"] :is(${Array.from({ length: n }, (_, i) => `[data-self-at="${i + 1}"]`).join(', ')})`).join(',\n')} { display: none }
`;

export interface FoldOptions {
  /** Fold the small words of English too. Not said: when the text reads as English. */
  words?: boolean;
  /** What `drop` says of an element: `1` to `5`, `never`, or nothing. Read from its style when not given. */
  dropOf?: (el: Element) => string;
}

/** Text in these is not prose, or is someone else's, or was stressed by the writer. */
const WHOLE = 'code, kbd, samp, var, b, strong, em, i, mark, u, q, cite, sub, sup, del, ins, button, select, textarea, input, output, meter, progress, svg, math, img, [data-self-action], video, audio, canvas, iframe, [data-self-plugin], [contenteditable="true"]';
/** The sentence these are in is one to keep. */
const STRESSED = 'b, strong, mark, button, select, textarea, input, [data-self-action]';
const SKIP = 'script, style, template, noscript, pre, table, h1, h2, h3, h4, h5, h6, blockquote, figure, form, fieldset, details > summary, dt, .self-fold, .self-rise';
const BLOCKS = /^(?:P|DIV|SECTION|ARTICLE|ASIDE|HEADER|FOOTER|MAIN|NAV|UL|OL|LI|DL|DT|DD|DETAILS|SUMMARY|FIGURE|FIGCAPTION|ADDRESS|HR|TABLE|FORM|FIELDSET|BLOCKQUOTE|PRE|H[1-6])$/;

/** What a rule says of an element. What draws itself, or shows other words, is one thing: its letters stay together. */
const readDrop = (el: Element): string => {
  const style = getComputedStyle(el);
  const drop = style.getPropertyValue('--drop').trim();
  return drop || (style.getPropertyValue('--draw') || style.getPropertyValue('--show') ? 'never' : '');
};
const isStep = (s: string): s is `${Step}` => /^[1-5]$/.test(s);

export interface Folded {
  /** Words of the page, and how many are left after each step: `left[0]` is all of them. */
  left: [number, number, number, number, number, number];
}

const wordsIn = (s: string): number => (s.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’_-]*/gu) ?? []).length;

/** Prepares `root` for `setLength`. The page looks as before until a length is set. */
export function foldIn(root: Element, options: FoldOptions = {}): Folded {
  const { dropOf = readDrop } = options;
  const words = options.words ?? isEnglish(proseOf(root));
  const left: Folded['left'] = [0, 0, 0, 0, 0, 0];
  const count = (el: Element, step: number): void => {
    const n = wordsIn(textsOf(el).filter(isRead).map(({ node }) => node.data).join(' '));
    for (let s = 0; s <= 5; s++) if (!step || s < step) left[s as 0] += n;
  };

  // One paragraph at a time: its text, and which node each letter is in.
  let text = '';
  let nodes: { node: Text; from: number }[] = [];
  let parts: Part[] = [];
  const flush = (): void => {
    if (text.trim() && nodes.length) wrap(text, nodes, planOf(text, { parts, words: words && (wordsIn(text) < 12 || isEnglish(text)) }));
    text = '';
    nodes = [];
    parts = [];
  };
  const wrap = (said: string, holds: typeof nodes, plan: Plan): void => {
    const done = new Set<Fold>();
    for (let s = 0; s <= 5; s++) {
      let n = wordsIn(said);
      for (const f of plan.folds) if (f.step <= s) n += (f.put && (f.gone ?? 9) > s ? 1 : 0) - wordsIn(said.slice(f.from, f.to));
      left[s as 0] += n;
    }
    for (const { node, from } of holds) {
      const to = from + node.data.length;
      type Cut = { from: number; to: number; make: (t: Text) => Element };
      const cuts: Cut[] = [];
      for (const f of plan.folds) {
        const [a, b] = [Math.max(from, f.from), Math.min(to, f.to)];
        if (a >= b) continue;
        const put = f.put !== undefined && !done.has(f) ? f.put : undefined;
        done.add(f);
        cuts.push({ from: a, to: b, make: (t) => foldSpan(t, f.step, put, f.gone) });
      }
      for (const r of plan.rises) if (r.at >= from && r.at < to && !cuts.some((c) => c.from <= r.at && c.to > r.at)) cuts.push({ from: r.at, to: r.at + 1, make: (t) => riseSpan(t, r.step) });
      // A letter that rises and folds later is in both.
      const nested = plan.rises.filter((r) => r.at >= from && r.at < to && plan.folds.some((f) => f.from <= r.at && f.to > r.at)).sort((x, y) => y.at - x.at);
      // From the end, so that the places before stay right.
      cuts.sort((x, y) => y.from - x.from);
      for (const c of cuts) {
        const piece = c.from > from ? node.splitText(c.from - from) : node;
        if (piece.data.length > c.to - c.from) piece.splitText(c.to - c.from);
        c.make(piece);
        for (const r of nested) {
          if (r.at < c.from || r.at >= c.to) continue;
          const inner = r.at > c.from ? piece.splitText(r.at - c.from) : piece;
          if (inner.data.length > 1) inner.splitText(1);
          riseSpan(inner, r.step);
        }
      }
    }
  };
  const visit = (el: Element): void => {
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) {
        const t = child as Text;
        if (t.data) nodes.push({ node: t, from: text.length });
        text += t.data;
        continue;
      }
      if (child.nodeType !== 1) continue;
      const e = child as Element;
      if (e.tagName === 'BR') {
        text += '\n';
        continue;
      }
      const fold = dropOf(e);
      const block = BLOCKS.test(e.tagName);
      if (e.matches(SKIP) && !isStep(fold)) {
        flush();
        count(e, 0);
        continue;
      }
      if (block) {
        flush();
        if (isStep(fold)) {
          e.classList.add('self-fold-block');
          mark(e, Number(fold) as Step);
          count(e, Number(fold));
        } else if (fold === 'never' || e.matches(WHOLE)) count(e, 0);
        else visit(e);
        flush();
        continue;
      }
      const inner = e.textContent ?? '';
      if (isStep(fold) || fold === 'never' || e.matches(WHOLE)) {
        const step = (isStep(fold) ? Number(fold) : 0) as Step | 0;
        parts.push({ from: text.length, to: text.length + inner.length, step, ...(fold === 'never' || (!step && e.matches(STRESSED)) ? { stays: true } : {}) });
        // Nothing to split in what stays; what folds is wrapped letter for letter.
        if (step) {
          for (const t of textsOf(e)) nodes.push({ node: t.node, from: text.length + t.from });
          // Its padding and its colour go with its last letter.
          e.classList.add('self-fold-box');
          mark(e, step);
        }
        text += inner;
        continue;
      }
      visit(e);
    }
  };
  const own = dropOf(root);
  if (own === 'never') count(root, 0);
  else if (root.matches(SKIP) && !isStep(own)) count(root, 0);
  else visit(root);
  flush();
  root.setAttribute('data-self-folded', '');
  return { left };
}

/** The text of a page without its styles and its code, which read as no language. */
function proseOf(root: Element): string {
  return textsOf(root)
    .filter(({ node }) => !node.parentElement?.closest('script, style, template, noscript, pre, code, svg, math'))
    .map(({ node }) => node.data)
    .join(' ');
}

/** Not the styles and scripts, nor those inside a drawing. */
const isRead = ({ node }: { node: Text }): boolean => !node.parentElement?.closest('script, style, template, noscript');

function textsOf(el: Element): { node: Text; from: number }[] {
  const out: { node: Text; from: number }[] = [];
  let from = 0;
  const walk = (at: Node): void => {
    for (const n of Array.from(at.childNodes)) {
      if (n.nodeType === 3) {
        out.push({ node: n as Text, from });
        from += (n as Text).data.length;
      } else walk(n);
    }
  };
  walk(el);
  return out;
}

function mark(el: Element, step: Step): void {
  el.setAttribute('data-self-at', String(step));
  (el as HTMLElement).style.setProperty('--self-at', String(step));
}

function foldSpan(t: Text, step: Step, put?: string, gone?: Step): Element {
  const span = t.ownerDocument.createElement('span');
  t.replaceWith(span);
  if (put === undefined) {
    span.className = 'self-fold';
    mark(span, step);
    span.append(t);
  } else {
    // The short words stand beside the long ones, which shrink inside.
    span.className = 'self-swap';
    span.style.setProperty('--self-at', String(step));
    span.setAttribute('data-put', put);
    const long = t.ownerDocument.createElement('span');
    long.className = 'self-fold';
    mark(long, step);
    long.append(t);
    span.append(long);
    // And both go with their sentence.
    if (gone) {
      const all = t.ownerDocument.createElement('span');
      all.className = 'self-fold';
      mark(all, gone);
      span.replaceWith(all);
      all.append(span);
    }
  }
  return span;
}

function riseSpan(t: Text, step: Step): Element {
  const span = t.ownerDocument.createElement('span');
  span.className = 'self-rise';
  span.setAttribute('data-cap', t.data.toUpperCase());
  span.style.setProperty('--self-at', String(step));
  t.replaceWith(span);
  const small = t.ownerDocument.createElement('span');
  small.className = 'self-low';
  mark(small, step);
  small.append(t);
  span.append(small);
  return span;
}

/** Sets how long the pages under `host` are: 0 is all of the text, 100 its core. */
export function setLength(host: HTMLElement, length: number): void {
  const l = Math.max(0, Math.min(100, length));
  if (l <= 0) {
    host.style.removeProperty('--self-length');
    host.removeAttribute('data-self-length');
    return;
  }
  host.style.setProperty('--self-length', String(l));
  host.setAttribute('data-self-length', String(stepsAt(l)));
}

/** What the rules of a document drop, read from its CSS: for a page that is not on screen. */
export function dropsIn(css: string): (el: Element) => string {
  const by = new Map<string, string>();
  for (const m of css.matchAll(/\.([\w-]+)\s*\{([^{}]*)\}/g)) {
    const drop = /--drop:\s*(never|[1-5])/.exec(m[2] as string)?.[1] ?? (/--(?:draw|show):/.test(m[2] as string) ? 'never' : '');
    if (drop) by.set(m[1] as string, drop);
  }
  return (el) => {
    for (const c of Array.from(el.classList)) {
      const drop = by.get(c);
      if (drop) return drop;
    }
    return '';
  };
}

/** Makes the length a page prepared by `foldIn` has at `length` its only one: what has gone is taken out. */
export function settle(root: Element, length: number): void {
  const done = stepsAt(length);
  const past = (el: Element): boolean => Number((el as HTMLElement).style.getPropertyValue('--self-at')) <= done;
  for (const el of Array.from(root.querySelectorAll('.self-rise'))) if (past(el)) el.replaceWith(el.getAttribute('data-cap') ?? '');
  for (const el of Array.from(root.querySelectorAll('.self-swap'))) if (past(el)) el.replaceWith(el.getAttribute('data-put') ?? '');
  for (const el of Array.from(root.querySelectorAll('.self-fold, .self-fold-block, .self-fold-box'))) {
    if (!past(el)) continue;
    // What held nothing else goes with it: an empty bullet says nothing.
    let gone: Element = el;
    while (gone.parentElement && gone.parentElement !== root && gone.parentElement.childNodes.length === 1) gone = gone.parentElement;
    gone.remove();
  }
  unfoldIn(root);
}

/** What is selected on a page at `length`, as it reads there: a copy, with the short words that stand for long ones. */
export function cutOut(range: Range, length: number): HTMLElement {
  const r = range.cloneRange();
  // A capital that was given, and a short word, cannot be selected: at the start of a paragraph they come along.
  if (r.startContainer.nodeType === 3 && r.startOffset === 0) {
    let first: Node | null = null;
    for (let n: Node = r.startContainer; ; ) {
      const prev: Node | null = n.previousSibling;
      if (prev) {
        if (prev.nodeType !== 1 || !(prev as Element).matches('.self-fold, .self-swap, .self-rise')) break;
        first = n = prev;
        continue;
      }
      const up: Node | null = n.parentNode;
      if (!up || up.nodeType !== 1) break;
      if (BLOCKS.test((up as Element).tagName)) {
        if (first) r.setStartBefore(first);
        break;
      }
      n = up;
    }
  }
  const root = (r.startContainer.ownerDocument as Document).createElement('div');
  root.append(r.cloneContents());
  settle(root, length);
  return root;
}

/** Puts a page `foldIn` prepared back as it was. */
export function unfoldIn(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('.self-fold-block, .self-fold-box'))) {
    el.classList.remove('self-fold-block', 'self-fold-box');
    if (!el.classList.length) el.removeAttribute('class');
    el.removeAttribute('data-self-at');
    (el as HTMLElement).style.removeProperty('--self-at');
    if (!el.getAttribute('style')) el.removeAttribute('style');
  }
  const parents = new Set<Node>();
  for (const el of Array.from(root.querySelectorAll('.self-fold, .self-swap, .self-rise, .self-low'))) {
    if (el.parentNode) parents.add(el.parentNode);
    el.replaceWith(...Array.from(el.childNodes));
  }
  for (const p of parents) if (root.contains(p)) p.normalize();
  root.removeAttribute('data-self-folded');
}
