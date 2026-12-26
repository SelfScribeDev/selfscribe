// A rule's pattern as the font's matcher needs it: fixed segments (literals and digit slots)
// with slots between them, each segment spelled out as sequences of character classes. The
// semantics are the engine's (01-DECISIONS D32, D33, D35, D36, D133, D141).

/** One element of a pattern (the shape `selfscribe-cm6/pattern` parses to). */
export type PatElem = { kind: 'lit'; text: string } | { kind: 'slot'; n: number } | { kind: 'digits' };

/** A set of characters, as code points. */
export type CharClass = ReadonlySet<number>;

/** One way a segment can be written: a class per character. */
export interface Spelling {
  classes: CharClass[];
  /** The character after it may not be one of these (a run slides to its end, digits are greedy). */
  notNext: CharClass | null;
}

/** Fixed text between slots; `slot` is the slot after it, or null at the end of the pattern. */
export interface Segment {
  spellings: Spelling[];
  slot: number | null;
}

/** The longest number a digit slot takes in the font (the engine has no limit). */
const MAX_DIGITS = 6;

const code = (c: string): number => c.codePointAt(0) as number;
export const DIGITS: CharClass = new Set([...'0123456789'].map(code));

const isRun = (text: string): boolean => {
  const c = [...text];
  return c.length > 1 && c.every((x) => x === c[0]);
};

/**
 * Splits a pattern into segments. The first may be empty (a line pattern that starts with a
 * slot) and so may the last (one that ends with a slot). Null when a segment has no spelling
 * the font can match.
 */
export function segmentsOf(elems: readonly PatElem[], slides: boolean): Segment[] | null {
  const groups: { parts: PatElem[]; slot: number | null }[] = [{ parts: [], slot: null }];
  for (const e of elems) {
    const last = groups[groups.length - 1] as { parts: PatElem[]; slot: number | null };
    if (e.kind === 'slot') {
      last.slot = e.n;
      groups.push({ parts: [], slot: null });
    } else last.parts.push(e);
  }
  const out: Segment[] = [];
  for (const [i, g] of groups.entries()) {
    let spellings: Spelling[] = [{ classes: [], notNext: null }];
    for (const p of g.parts) {
      if (p.kind === 'lit') {
        const classes = [...p.text].map((c): CharClass => new Set([code(c)]));
        const run = slides && i > 0 && g.parts.length === 1 && isRun(p.text) ? (classes[0] as CharClass) : null;
        spellings = spellings.map((s) => ({ classes: [...s.classes, ...classes], notNext: run }));
      } else {
        spellings = spellings.flatMap((s) =>
          Array.from({ length: MAX_DIGITS }, (_, k): Spelling => ({ classes: [...s.classes, ...Array<CharClass>(k + 1).fill(DIGITS)], notNext: DIGITS })),
        );
      }
    }
    if (spellings.length > 24) return null;
    out.push({ spellings, slot: g.slot });
  }
  // A pattern that ends with fixed text has no empty segment after it.
  return out;
}

/** True for a segment with no text at all. */
export const isEmpty = (s: Segment): boolean => s.spellings.every((x) => x.classes.length === 0);
