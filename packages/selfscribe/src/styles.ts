// Document styles (D79, 04 §6): `set style WORD ...` in a rules block gives the whole page a
// look. The engine only stores the variable; hosts read it from `settings.values`, wrap the
// document as `.self-page.self-s-WORD > .self-doc`, and use the shared stylesheet `STYLES_CSS`
// (templates/styles.css). This module is the catalog and the word logic every JS host shares;
// the `self` CLI has the same logic in Rust (selfscribe-cli `styles.rs`).

export { STYLES_CSS } from './styles-css.js';

/** Where a style word belongs in pickers and help. */
export type StyleGroup = 'page' | 'layout' | 'type' | 'structure' | 'look';

export interface StyleInfo {
  /** The word written after `set style`. */
  word: string;
  title: string;
  group: StyleGroup;
  /** One line for pickers and hover cards. */
  summary: string;
  /** For looks: the single words they include. */
  includes?: readonly string[];
}

/** Every style word, in picker order. */
export const STYLES: readonly StyleInfo[] = [
  { word: 'paper', title: 'Printed page', group: 'look', summary: 'A printed sheet on a desk: serif type, page margins, prints cleanly.', includes: ['serif'] },
  { word: 'newspaper', title: 'Newspaper', group: 'look', summary: 'A masthead, two justified serif columns and a drop cap.', includes: ['serif', 'justified', 'columns', 'dropcap', 'compact'] },
  { word: 'academic', title: 'Academic', group: 'look', summary: 'A centred title, numbered sections, justified serif text.', includes: ['serif', 'justified', 'numbered'] },
  { word: 'dark', title: 'Dark page', group: 'page', summary: 'Always a dark page, whatever the app theme.' },
  { word: 'light', title: 'Light page', group: 'page', summary: 'Always a light page, whatever the app theme.' },
  { word: 'wide', title: 'Wide', group: 'layout', summary: 'A wider column, 1.6 times the reading column.' },
  { word: 'compact', title: 'Compact', group: 'layout', summary: 'Tighter lines and less space between blocks.' },
  { word: 'serif', title: 'Serif', group: 'type', summary: 'Serif type for text and headings.' },
  { word: 'sans', title: 'Sans', group: 'type', summary: 'Sans-serif type for text and headings.' },
  { word: 'mono', title: 'Typewriter', group: 'type', summary: 'Monospaced type, like a manuscript.' },
  { word: 'justified', title: 'Justified', group: 'type', summary: 'Justified, hyphenated paragraphs.' },
  { word: 'numbered', title: 'Numbered headings', group: 'structure', summary: 'Sections numbered 1, 1.1, 1.1.1 (h2 to h4).' },
  { word: 'dropcap', title: 'Drop cap', group: 'structure', summary: 'A large initial letter on the first paragraph.' },
  { word: 'columns', title: 'Two columns', group: 'structure', summary: 'Text set in two columns.' },
];

/** Groups where only one word applies: the last one written wins. */
export const EXCLUSIVE_STYLES: readonly (readonly string[])[] = [
  ['dark', 'light', 'paper'],
  ['serif', 'sans', 'mono'],
];

const KNOWN = new Map(STYLES.map((s) => [s.word, s]));

/** Picker group titles, in order. */
export const STYLE_GROUPS: readonly { id: StyleGroup; title: string }[] = [
  { id: 'look', title: 'Looks' },
  { id: 'page', title: 'Page' },
  { id: 'layout', title: 'Width and spacing' },
  { id: 'type', title: 'Type' },
  { id: 'structure', title: 'Structure' },
];

export function styleInfo(word: string): StyleInfo | undefined {
  return KNOWN.get(word.toLowerCase());
}

function tokens(value: string | null | undefined): string[] {
  return (value ?? '')
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((w) => w !== '');
}

/**
 * The style words in effect for a `set style` value: known words only, `none` drops what
 * came before it, and in each exclusive group only the last word written stays. Written
 * order is kept otherwise, without repeats.
 */
export function styleWords(value: string | null | undefined): string[] {
  let out: string[] = [];
  for (const w of tokens(value)) {
    if (w === 'none') {
      out = [];
      continue;
    }
    if (!KNOWN.has(w)) continue;
    const group = EXCLUSIVE_STYLES.find((g) => g.includes(w)) ?? [w];
    out = out.filter((x) => !group.includes(x) && x !== w);
    out.push(w);
  }
  return out;
}

/** Words of a `set style` value that are not style words (for editor warnings). */
export function unknownStyleWords(value: string | null | undefined): string[] {
  return tokens(value).filter((w) => w !== 'none' && !KNOWN.has(w));
}

/** The `set style` value in a document's settings (D69 `settings.values`), or null. */
export function styleValue(settings: { values: readonly (readonly [string, string])[] } | null | undefined): string | null {
  if (!settings) return null;
  let value: string | null = null;
  for (const [k, v] of settings.values) if (k === 'style') value = v;
  return value;
}

/** The page classes for `words`: `self-s-dark self-s-wide`. */
export function styleClasses(words: readonly string[]): string {
  return words.map((w) => `self-s-${w}`).join(' ');
}

/** True when `word` is in effect: written, or part of a look that is (`newspaper` has `columns`). */
export function styleHas(words: readonly string[], word: string): boolean {
  if (words.includes(word)) return true;
  const group = EXCLUSIVE_STYLES.find((g) => g.includes(word));
  // A look's font gives way to a font written with it.
  if (group && words.some((w) => group.includes(w))) return false;
  return words.some((w) => KNOWN.get(w)?.includes?.includes(word) ?? false);
}

/** The page colour asked for (`dark`, `light` or `paper`), or null. */
export function stylePage(words: readonly string[]): 'dark' | 'light' | 'paper' | null {
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i];
    if (w === 'dark' || w === 'light' || w === 'paper') return w;
  }
  return null;
}

/**
 * A new `set style` value after switching `word` on or off in `words` (a picker click):
 * switching on replaces the other words of its exclusive group.
 */
export function toggleStyle(words: readonly string[], word: string): string[] {
  if (words.includes(word)) return words.filter((w) => w !== word);
  return styleWords([...words, word].join(' '));
}

// ---------------------------------------------------------------- numbering (virtualised hosts)

/** A top-level block as hosts see it: its HTML. */
export interface StyleBlock {
  html: string;
}

const HEADING = /^<h([1-6])[\s>]/;

/**
 * The heading numbers of `numbered` for each top-level block (null for blocks that are not a
 * numbered heading): `h2` 1, `h3` 1.1, `h4` 1.1.1, an `h1` restarts. The same numbers the
 * stylesheet's CSS counters give a static page, for hosts that mount only some blocks.
 */
export function headingNumbers(blocks: readonly StyleBlock[]): (string | null)[] {
  const out: (string | null)[] = new Array(blocks.length).fill(null);
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < blocks.length; i++) {
    const html = (blocks[i] as StyleBlock).html;
    if (html.charCodeAt(0) !== 60 || html.charCodeAt(1) !== 104) continue; // `<h`
    const m = HEADING.exec(html);
    if (!m) continue;
    const level = Number(m[1]);
    if (level === 1) a = b = c = 0;
    else if (level === 2) {
      a++;
      b = c = 0;
      out[i] = `${a}`;
    } else if (level === 3) {
      b++;
      c = 0;
      out[i] = `${a}.${b}`;
    } else if (level === 4) {
      c++;
      out[i] = `${a}.${b}.${c}`;
    }
  }
  return out;
}

/** Index of the first top-level paragraph block (the drop cap's), or -1. */
export function leadParagraph(blocks: readonly StyleBlock[]): number {
  for (let i = 0; i < blocks.length; i++) if (/^<p[\s>]/.test((blocks[i] as StyleBlock).html)) return i;
  return -1;
}
