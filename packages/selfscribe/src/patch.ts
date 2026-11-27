// Parsing only what changed (the worker's fast path for large documents).
//
// The engine parses a whole document: 86 ms for 2 MB. Typing changes one small piece of it,
// and the last result already says where every top-level block is. So the worker cuts out
// the piece around the edit (an "island": whole lines, with a blank line on each side, holding
// whole blocks), parses the rules block plus that island alone, and puts the answer in the
// place of the island's old blocks. Everything after it only moves, and every position after
// it is a number in an array.
//
// A piece of a document does not always mean alone what it means in the document. The engine
// reads on past a piece in a few known cases, so the patch is refused (and the whole document
// is parsed, as before) unless all of these hold. They were read from the engine's
// `body/region.rs` and `body/build.rs`:
// - a blank line on each side of the island: a paragraph does not run across the cut;
// - the island, and the next written line after it, start at the margin: a `nest` line claims
//   the more indented lines after it, across blank lines;
// - no block opener without its closer, in the island or in the last whole parse: such an
//   opener is looked for to the end of the document;
// - no `@scope` or `@end` line: a scope lasts until it is ended;
// - the blocks on each side of the cut are not of one kind that the engine may have joined
//   (`group`: two lists with a blank line between are one list);
// - nothing in the document counts or refers across blocks (footnotes, numbered figures,
//   citations, glossary terms, progress bars, data views, includes), and blank lines are not
//   kept (`set blanklines keep`);
// - the island holds no section heading: where a section ends depends on the headings after.
// And the rules must compile to the same table, settings and styles as in the whole document.
//
// The checks are careful, not proven: when typing pauses the worker parses the whole text
// and compares (`sameResult`). A difference is reported (`stale`), the whole parse replaces
// the patched result, and patching stops for that worker.
//
// Pure functions over `PackedResult`: the worker (worker-core.ts) holds the last result and
// calls the engine.

import type { Diagnostic, Fold, Rule } from './types.js';
import type { PackedResult } from './worker-core.js';

/** The last result of a document, as the next patch starts from it. */
export interface PatchBase {
  source: string;
  /** With its own typed arrays (a posted result's are transferred away) and its rules. */
  packed: PackedResult;
  /** The rules block and the newline after it, or '' for a document without one. */
  prefix: string;
  /** False when something in the document reaches across blocks: every edit is a whole parse. */
  patchable: boolean;
  /** `rules`, `settings`, `imports`, `palette` and `classStyles` as text, and the CSS. */
  meta: string;
}

export interface PatchLimits {
  /** Shorter documents are parsed whole: that takes less than deciding. */
  minSize: number;
  /** A longer island is parsed whole (a paste, an edit inside a huge block). */
  maxIsland: number;
}

export const PATCH_LIMITS: Readonly<PatchLimits> = Object.freeze({ minSize: 150_000, maxIsland: 65_536 });

/** Where to cut, and what to parse. */
export interface PatchPlan {
  /** Start of the island, the same in the old and the new text. */
  lo: number;
  /** End of the island in the new text, and in the old. */
  hi: number;
  oldHi: number;
  /** How much longer the new text is. */
  delta: number;
  /** How many more lines the new text has. */
  lines: number;
  /** The rules block and the island: the small document the engine parses. */
  mini: string;
}

/** Engine targets whose output depends on other blocks (engine plugins of selfscribe-plugins). */
const CROSS = new Set(['include', 'data', 'view', 'footref', 'footnote', 'citation', 'bibliography', 'equation', 'eqref', 'numbered', 'ref', 'glossary', 'abbreviation', 'progress']);

/** Blocks the engine never joins with a neighbour of the same kind. */
const NEVER_GROUPED = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'pre']);

const OPENER = /^~~~[ \t]+selfscribe[ \t]*$/i;
const CLOSER = /^~~~[ \t]*$/;

/** The rules block of `text` with the newline after it (01 §2, D3), or '' when it has none. */
export function rulesPrefix(text: string): string {
  let from = 0;
  let open = false;
  while (from <= text.length) {
    const nl = text.indexOf('\n', from);
    const end = nl < 0 ? text.length : nl;
    const line = text.slice(from, end).replace(/\r$/, '');
    if (!open) {
      if (line.trim() !== '') {
        if (!OPENER.test(line)) return '';
        open = true;
      }
    } else if (CLOSER.test(line)) {
      return nl < 0 ? '' : text.slice(0, nl + 1);
    }
    if (nl < 0) break;
    from = nl + 1;
  }
  return '';
}

function metaOf(p: PackedResult): string {
  return JSON.stringify([p.rules, p.settings, p.imports, p.palette, p.classStyles, p.css]);
}

const unsound = (d: Diagnostic): boolean => d.message.startsWith('unclosed block') || d.message.includes('nesting deeper');

/** Whether decorations `[from, to)` (entries of five numbers) use a rule that reaches across blocks, or a directive. */
function reachesAcross(data: Uint32Array, classes: readonly string[], rules: readonly Rule[], after: number): boolean {
  const cross = new Set<number>();
  for (const r of rules) if (CROSS.has(r.target.split('.')[0] ?? '')) cross.add(r.id);
  const directive = classes.indexOf('self-directive');
  if (cross.size === 0 && directive < 0) return false;
  for (let j = 0; j < data.length; j += 5) {
    if ((data[j] as number) < after) continue;
    if (cross.has(data[j + 2] as number) || data[j + 4] === directive) return true;
  }
  return false;
}

/** The section levels of the headings among decorations at or after `after`, in order. */
function headings(data: Uint32Array, rules: readonly Rule[], from: number, to: number): number[] {
  const level = new Map<number, number>();
  for (const r of rules) if (r.modifiers.fold !== null && r.modifiers.fold > 0) level.set(r.id, r.modifiers.fold);
  const out: number[] = [];
  if (level.size === 0) return out;
  for (let j = 0; j < data.length; j += 5) {
    const at = data[j] as number;
    if (at < from || at >= to || data[j + 3] !== 0) continue;
    const l = level.get(data[j + 2] as number);
    if (l !== undefined) out.push(l);
  }
  return out;
}

/** What the next patch starts from. `packed` must keep its typed arrays (copy before posting). */
export function patchBase(source: string, packed: PackedResult): PatchBase {
  const prefix = rulesPrefix(source);
  const patchable =
    source.charCodeAt(0) !== 0xfeff &&
    !source.includes('\r') &&
    packed.html === null &&
    packed.settings.blanklines !== 'keep' &&
    !packed.diagnostics.some(unsound) &&
    !reachesAcross(packed.decorations, packed.classes, packed.rules, 0);
  return { source, packed, prefix, patchable, meta: metaOf(packed) };
}

const lineStart = (text: string, at: number): number => text.lastIndexOf('\n', at - 1) + 1;
const lineEnd = (text: string, at: number): number => {
  const nl = text.indexOf('\n', at);
  return nl < 0 ? text.length : nl;
};
const blank = (text: string, from: number, to: number): boolean => {
  for (let i = from; i < to; i++) {
    const c = text.charCodeAt(i);
    if (c !== 32 && c !== 9 && c !== 13) return false;
  }
  return true;
};
const indented = (text: string, at: number): boolean => text.charCodeAt(at) === 32 || text.charCodeAt(at) === 9;

function countLines(text: string, from: number, to: number): number {
  let n = 0;
  for (let i = text.indexOf('\n', from); i >= 0 && i < to; i = text.indexOf('\n', i + 1)) n++;
  return n;
}

/** The first block (pair index) whose end is after `pos`; blocks are in order and do not overlap. */
function firstEndingAfter(spans: Uint32Array, pos: number): number {
  let lo = 0;
  let hi = spans.length >> 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((spans[2 * mid + 1] as number) > pos) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The first entry (of `width` numbers, ordered by their first) that starts at or after `pos`. */
function firstFrom(data: Uint32Array, width: number, pos: number): number {
  let lo = 0;
  let hi = Math.floor(data.length / width);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((data[width * mid] as number) >= pos) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The island around the difference between `base.source` and `next`, or null to parse whole. */
export function planPatch(base: PatchBase, next: string, limits: PatchLimits = PATCH_LIMITS): PatchPlan | null {
  const old = base.source;
  if (!base.patchable || next.length < limits.minSize || old === next) return null;
  const body = base.prefix.length;
  if (!next.startsWith(base.prefix)) return null;
  // The one stretch that differs: [p, oldEnd) became [p, newEnd).
  const max = Math.min(old.length, next.length);
  // Whole stretches are compared at once (a string comparison is far quicker than a loop
  // over two megabytes of characters), then the stretch that differs letter by letter.
  const STEP = 8192;
  let p = 0;
  while (p + STEP <= max && old.slice(p, p + STEP) === next.slice(p, p + STEP)) p += STEP;
  while (p < max && old.charCodeAt(p) === next.charCodeAt(p)) p++;
  let s = 0;
  while (s + STEP <= max - p && old.slice(old.length - s - STEP, old.length - s) === next.slice(next.length - s - STEP, next.length - s)) s += STEP;
  while (s < max - p && old.charCodeAt(old.length - 1 - s) === next.charCodeAt(next.length - 1 - s)) s++;
  if (p < body) return null;
  const newEnd = next.length - s;
  const delta = next.length - old.length;
  let lo = Math.max(body, lineStart(next, p));
  let hi = lineEnd(next, newEnd);
  const spans = base.packed.spans;
  for (let round = 0; ; round++) {
    if (round > 64) return null;
    // Out to a blank line (or the edge of the body) on each side.
    while (lo > body) {
      const prev = Math.max(body, lineStart(next, lo - 1));
      if (blank(next, prev, lo - 1)) break;
      lo = prev;
      if (hi - lo > limits.maxIsland) return null;
    }
    while (hi < next.length) {
      const end = lineEnd(next, hi + 1);
      if (blank(next, hi + 1, end)) break;
      hi = end;
      if (hi - lo > limits.maxIsland) return null;
    }
    // Out over every old block the island touches: a block is replaced whole or not at all.
    const oldHi = hi - delta;
    let grew = false;
    for (let i = firstEndingAfter(spans, lo); 2 * i < spans.length; i++) {
      const from = spans[2 * i] as number;
      const to = spans[2 * i + 1] as number;
      if (from >= oldHi) break;
      if (from < lo) {
        lo = Math.max(body, lineStart(next, from));
        grew = true;
      }
      if (to > oldHi) {
        hi = lineEnd(next, to + delta);
        grew = true;
      }
    }
    if (hi - lo > limits.maxIsland) return null;
    if (!grew) break;
  }
  const oldHi = hi - delta;
  if (oldHi < lo) return null;
  const island = next.slice(lo, hi);
  // At the margin, and so is the next written line: nothing claims across the cut.
  if (indented(next, lo) && island.trim() !== '') return null;
  for (let at = hi + 1; at <= next.length; ) {
    const end = lineEnd(next, at);
    if (!blank(next, at, end)) {
      if (indented(next, at)) return null;
      break;
    }
    at = end + 1;
  }
  // A directive line, or a rules block that would open the small document.
  if (/^[ \t]*@/m.test(island)) return null;
  if (base.prefix === '' && /^[ \t]*~~~[ \t]+selfscribe[ \t]*\r?$/im.test(island)) return null;
  // The old island held no section heading (the new one is checked once it is parsed).
  if (headings(base.packed.decorations, base.packed.rules, lo, oldHi).length > 0) return null;
  const lines = countLines(next, p, newEnd) - countLines(old, p, old.length - s);
  return { lo, hi, oldHi, delta, lines, mini: base.prefix + island };
}

const tagOf = (html: string | undefined): string => (html === undefined ? '' : (/^<([A-Za-z][\w-]*)/.exec(html)?.[1] ?? '').toLowerCase());
const mayJoin = (a: string, b: string): boolean => a !== '' && a === b && !NEVER_GROUPED.has(a);

/**
 * `base` with the island of `plan` replaced by `mini` (the engine's result for `plan.mini`),
 * for the text `next`; null when the island turns out not to stand alone.
 */
export function applyPatch(base: PatchBase, plan: PatchPlan, mini: PackedResult, next: string): PackedResult | null {
  const b = base.packed;
  const body = base.prefix.length;
  const { lo, oldHi, delta } = plan;
  const shift = lo - body;
  if (mini.html !== null || metaOf(mini) !== base.meta) return null;
  const inBody = (d: Diagnostic): boolean => d.file === null && d.from >= body;
  if (mini.diagnostics.some((d) => inBody(d) && unsound(d))) return null;
  if (reachesAcross(mini.decorations, mini.classes, mini.rules, body)) return null;
  if (headings(mini.decorations, mini.rules, body, Infinity).length > 0) return null;

  // Blocks.
  const n = b.htmls.length;
  const i0 = firstFrom(b.spans, 2, lo);
  const i1 = firstFrom(b.spans, 2, Math.max(oldHi, lo));
  const m0 = firstFrom(mini.spans, 2, body);
  const mb = mini.htmls.length - m0;
  const before = tagOf(b.htmls[i0 - 1]);
  const after = tagOf(b.htmls[i1]);
  if (mb === 0 ? mayJoin(before, after) : mayJoin(before, tagOf(mini.htmls[m0])) || mayJoin(tagOf(mini.htmls[mini.htmls.length - 1]), after)) return null;
  const count = i0 + mb + (n - i1);
  const spans = new Uint32Array(2 * count);
  const htmls = new Array<string>(count);
  spans.set(b.spans.subarray(0, 2 * i0));
  for (let k = 0; k < i0; k++) htmls[k] = b.htmls[k] as string;
  for (let k = 0; k < mb; k++) {
    spans[2 * (i0 + k)] = (mini.spans[2 * (m0 + k)] as number) + shift;
    spans[2 * (i0 + k) + 1] = (mini.spans[2 * (m0 + k) + 1] as number) + shift;
    htmls[i0 + k] = mini.htmls[m0 + k] as string;
  }
  for (let k = i1, at = i0 + mb; k < n; k++, at++) {
    spans[2 * at] = (b.spans[2 * k] as number) + delta;
    spans[2 * at + 1] = (b.spans[2 * k + 1] as number) + delta;
    htmls[at] = b.htmls[k] as string;
  }

  // Decorations: five numbers each, ordered by where they start.
  const d0 = firstFrom(b.decorations, 5, lo);
  const d1 = firstFrom(b.decorations, 5, Math.max(oldHi, lo));
  const md0 = firstFrom(mini.decorations, 5, body);
  const total = Math.floor(b.decorations.length / 5);
  const mcount = Math.floor(mini.decorations.length / 5) - md0;
  const decorations = new Uint32Array(5 * (d0 + mcount + (total - d1)));
  const classes = b.classes.slice();
  const classIndex = new Map(classes.map((c, i) => [c, i]));
  decorations.set(b.decorations.subarray(0, 5 * d0));
  for (let k = 0; k < mcount; k++) {
    const src = 5 * (md0 + k);
    const dst = 5 * (d0 + k);
    const name = mini.classes[mini.decorations[src + 4] as number] ?? '';
    let ci = classIndex.get(name);
    if (ci === undefined) {
      ci = classes.push(name) - 1;
      classIndex.set(name, ci);
    }
    decorations[dst] = (mini.decorations[src] as number) + shift;
    decorations[dst + 1] = (mini.decorations[src + 1] as number) + shift;
    decorations[dst + 2] = mini.decorations[src + 2] as number;
    decorations[dst + 3] = mini.decorations[src + 3] as number;
    decorations[dst + 4] = ci;
  }
  for (let k = d1, dst = 5 * (d0 + mcount); k < total; k++, dst += 5) {
    const src = 5 * k;
    decorations[dst] = (b.decorations[src] as number) + delta;
    decorations[dst + 1] = (b.decorations[src + 1] as number) + delta;
    decorations[dst + 2] = b.decorations[src + 2] as number;
    decorations[dst + 3] = b.decorations[src + 3] as number;
    decorations[dst + 4] = b.decorations[src + 4] as number;
  }

  // Folds. The island's own (a list item's children, a block) come from the small parse. A
  // section fold runs from its heading to the last written line before the next heading of
  // its level or above, so the sections the island lies in end where the writing now ends.
  const folds: Fold[] = [];
  const local: Fold[] = mini.folds.filter((f) => f.from >= body && f.kind !== 'rules' && f.kind !== 'region').map((f) => ({ ...f, from: f.from + shift, to: f.to + shift }));
  if (local.some((f) => f.kind === 'section')) return null;
  // The end of the last written line before the island, and of the last one up to its end.
  const writtenBefore = (text: string, at: number): number => {
    let end = at;
    while (end > body) {
      const start = Math.max(body, lineStart(text, end));
      if (!blank(text, start, end)) return end;
      end = start - 1;
    }
    return -1;
  };
  const beforeIsland = lo > body ? writtenBefore(next, lo - 1) : -1;
  const lastWritten = blank(next, lo, plan.hi) ? beforeIsland : writtenBefore(next, plan.hi);
  let headed = false;
  for (const f of b.folds) {
    if (f.kind === 'rules' || f.kind === 'region') {
      folds.push(f);
    } else if (f.from >= oldHi && f.from >= lo) {
      folds.push({ ...f, from: f.from + delta, to: f.to + delta });
    } else if (f.from >= lo) {
      // In the island: replaced by `local`.
    } else if (f.kind !== 'section') {
      // Something opened before the island and closed inside it would be a block cut in two.
      if (f.to > lo) return null;
      folds.push(f);
    } else {
      if (f.from === beforeIsland) headed = true;
      if (f.to > oldHi) folds.push({ ...f, to: f.to + delta });
      else if (f.to < beforeIsland) folds.push(f);
      else if (lastWritten > f.from) folds.push({ ...f, to: lastWritten });
      // Else the section is empty now: no fold.
    }
  }
  // A heading with nothing under it has no fold; with the island under it, it has one.
  if (!headed && beforeIsland >= 0 && lastWritten > beforeIsland) {
    const level = headings(b.decorations, b.rules, lineStart(next, beforeIsland), beforeIsland)[0];
    if (level !== undefined) folds.push({ kind: 'section', level, from: beforeIsland, to: lastWritten });
  }
  folds.push(...local);
  folds.sort((x, y) => x.from - y.from);

  // Problems: the island's own are replaced; later ones move down with the text.
  const found = mini.diagnostics.filter(inBody);
  const lineShift = found.length > 0 ? countLines(next, 0, lo) - countLines(base.prefix, 0, body) : 0;
  const mine: Diagnostic[] = found.map((d) => ({ ...d, from: d.from + shift, to: d.to + shift, line: d.line + lineShift }));
  const diagnostics: Diagnostic[] = [];
  let added = false;
  for (const d of b.diagnostics) {
    if (d.file !== null || d.from < lo) {
      diagnostics.push(d);
    } else if (d.from >= Math.max(oldHi, lo)) {
      if (!added) diagnostics.push(...mine);
      added = true;
      diagnostics.push({ ...d, from: d.from + delta, to: d.to + delta, line: d.line + plan.lines });
    }
  }
  if (!added) diagnostics.push(...mine);

  return { css: b.css, spans, htmls, decorations, classes, html: null, folds, diagnostics, rules: b.rules, settings: b.settings, imports: b.imports, palette: b.palette, classStyles: b.classStyles };
}

/** A copy of `p` with its own typed arrays (the ones of a posted result are transferred away). */
export function ownCopy(p: PackedResult): PackedResult {
  return { ...p, spans: p.spans.slice(), decorations: p.decorations.slice() };
}

/**
 * Whether two results say the same: null, or what differs first (for the worker's check of a
 * patched result against a whole parse, and for tests).
 */
export function resultDifference(a: PackedResult, b: PackedResult): string | null {
  if (a.css !== b.css) return 'css';
  if ((a.html === null) !== (b.html === null) || (a.html !== null && a.html !== b.html)) return 'html';
  if (a.htmls.length !== b.htmls.length) return `block count ${a.htmls.length} / ${b.htmls.length}`;
  for (let i = 0; i < a.htmls.length; i++) {
    if (a.spans[2 * i] !== b.spans[2 * i] || a.spans[2 * i + 1] !== b.spans[2 * i + 1]) return `span of block ${i}: ${a.spans[2 * i]}-${a.spans[2 * i + 1]} / ${b.spans[2 * i]}-${b.spans[2 * i + 1]}`;
    if (a.htmls[i] !== b.htmls[i]) return `html of block ${i}: ${a.htmls[i]} / ${b.htmls[i]}`;
  }
  if (a.decorations.length !== b.decorations.length) return `decoration count ${a.decorations.length / 5} / ${b.decorations.length / 5}`;
  for (let j = 0; j < a.decorations.length; j += 5) {
    for (let k = 0; k < 4; k++) if (a.decorations[j + k] !== b.decorations[j + k]) return `decoration ${j / 5}: ${Array.from(a.decorations.subarray(j, j + 5)).join(',')} / ${Array.from(b.decorations.subarray(j, j + 5)).join(',')}`;
    if (a.classes[a.decorations[j + 4] as number] !== b.classes[b.decorations[j + 4] as number]) return `class of decoration ${j / 5}`;
  }
  const fa = JSON.stringify(a.folds);
  const fb = JSON.stringify(b.folds);
  if (fa !== fb) return `folds ${fa} / ${fb}`;
  const da = JSON.stringify(a.diagnostics);
  const db = JSON.stringify(b.diagnostics);
  if (da !== db) return `diagnostics ${da} / ${db}`;
  if (metaOf(a) !== metaOf(b)) return 'rules, settings or imports';
  return null;
}
