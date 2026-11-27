// Quick fixes for mistyped rule words (M7): "unknown target 'hr2'" offers h2 and hr, "unknown
// modifier 'nets'" nest, an unknown key or `input=` kind the nearest real one. The fix
// replaces the word in its rule line; the words come from the editor's vocabulary.

import type { Action as LintAction } from '@codemirror/lint';
import { textFix, type EngineDiagnostic } from './lint.js';
import { ELEMENTS, KEYS, MODIFIERS, RESERVED } from './vocab.js';
import { escapeRegExp as esc } from './text.js';

/** Plugin targets the engine always knows (selfscribe-plugins' built-ins). */
const BUILTIN_TARGETS = ['emoji', 'mermaid', 'math', 'csv', 'tsv', 'var', 'include', 'data', 'view', 'footref', 'footnote', 'citation', 'bibliography', 'equation', 'eqref', 'numbered', 'ref', 'glossary', 'abbreviation', 'progress'];

/** Edit distance (insert, delete, change, and swapping two neighbours). */
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) (d[0] as number[])[j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const row = d[i] as number[];
      const up = d[i - 1] as number[];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min((up[j] as number) + 1, (row[j - 1] as number) + 1, (up[j - 1] as number) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j] as number, ((d[i - 2] as number[])[j - 2] as number) + 1);
    }
  }
  return (d[a.length] as number[])[b.length] as number;
}

/** The candidates closest to `word` (at most `n`), close enough to be a slip. */
export function nearest(word: string, candidates: readonly string[], n = 3): string[] {
  const w = word.toLowerCase();
  const limit = Math.max(1, Math.floor(w.length / 3));
  return [...new Set(candidates)]
    .map((c) => ({ c, d: distance(w, c.toLowerCase()) }))
    .filter((x) => x.d > 0 && x.d <= limit)
    .sort((a, b) => a.d - b.d || a.c.localeCompare(b.c))
    .slice(0, n)
    .map((x) => x.c);
}


/** Where `word` stands as a whole word in `line` (after a space, `>`, `=` or the start), or -1. */
export function wordAt(line: string, word: string): number {
  const m = new RegExp(`(^|[\\s>=])(${esc(word)})(?=[\\s.{]|$)`).exec(line);
  return m ? m.index + (m[1] ?? '').length : -1;
}

function replaceAction(word: string, by: string): LintAction {
  return textFix(`Use ${by}`, (state, from) => {
    const line = state.doc.lineAt(from);
    const at = wordAt(line.text, word);
    return at < 0 ? null : { from: line.from + at, to: line.from + at + word.length, insert: by };
  });
}

/** The spelling fixes for an engine diagnostic about a rule word, or none. */
export function ruleSpellingFixes(d: EngineDiagnostic): LintAction[] {
  const msg = d.message;
  let m: RegExpExecArray | null;
  let word = '';
  let pool: readonly string[] = [];
  if ((m = /^unknown target '([^']+)'/.exec(msg))) {
    word = m[1] ?? '';
    pool = [...Object.keys(ELEMENTS), ...RESERVED.map((w) => w.word), ...BUILTIN_TARGETS];
  } else if ((m = /^unknown modifier '([^']+)'/.exec(msg))) {
    word = m[1] ?? '';
    pool = [...MODIFIERS.map((w) => w.word), 'url', 'key'];
  } else if ((m = /^unknown key '([^']+)' in rule/.exec(msg))) {
    word = m[1] ?? '';
    pool = [...KEYS.map((w) => w.word), 'url'];
  } else if ((m = /^invalid value for 'input': '([^']+)'/.exec(msg))) {
    word = m[1] ?? '';
    pool = ['checkbox', 'radio', 'text'];
  } else return [];
  return nearest(word, pool).map((by) => replaceAction(word, by));
}
