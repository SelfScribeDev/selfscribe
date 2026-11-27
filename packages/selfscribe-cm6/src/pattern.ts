// Rule patterns on the editor side (02 §3, D11, D24-D26, D32, D35). The D52 rule table gives
// each rule's pattern as written, not its slot character (`set slot` is per file, D21), so
// this module infers the slot character of each rule's file, splits a pattern into literals
// and slots, and matches line and inline patterns against text the way the engine does. The
// editing features (formatting, slash menu, smart Enter) are all derived from this.

import type { Rule } from 'selfscribe';
import { escapeRegExp as escapeRe } from './text.js';

/** One element of a pattern: literal text, a capture slot (1..9), or the digit slot `_#`. */
export type PatElem = { kind: 'lit'; text: string } | { kind: 'slot'; n: number } | { kind: 'digits' };

/** A pattern split into elements. `close` is the closing segment of a block rule, else null. */
export interface ParsedPattern {
  open: PatElem[];
  close: PatElem[] | null;
}

const PUNCT = /[!-/:-@[-`{-~]/;

/** Characters that can never be the slot character (D21). */
function badSlot(c: string): boolean {
  return c.length !== 1 || /\s/.test(c) || c === '\\' || c === '.' || c === '#';
}

function segment(text: string, slot: string, state: { max: number }): PatElem[] {
  const out: PatElem[] = [];
  let lit = '';
  const flush = () => {
    if (lit) out.push({ kind: 'lit', text: lit });
    lit = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    const next = text[i + 1];
    if (c === '\\' && next !== undefined && (PUNCT.test(next) || next === ' ')) {
      lit += next;
      i++;
    } else if (c === slot) {
      if (next !== undefined && next >= '1' && next <= '9') {
        flush();
        const n = Number(next);
        out.push({ kind: 'slot', n });
        state.max = Math.max(state.max, n);
        i++;
      } else if (next === '#') {
        flush();
        out.push({ kind: 'digits' });
        i++;
      } else {
        flush();
        state.max += 1;
        out.push({ kind: 'slot', n: state.max });
      }
    } else {
      lit += c;
    }
  }
  flush();
  return out;
}

/**
 * Splits `source` (a D52 `pattern`) with slot character `slot`. A block pattern is split on its
 * whitespace-delimited `...` (D26); null when a block pattern has none.
 */
export function parsePattern(source: string, where: Rule['where'], slot = '_'): ParsedPattern | null {
  const state = { max: 0 };
  if (where !== 'block') return { open: segment(source, slot, state), close: null };
  const m = /(^|\s)\.\.\.(\s|$)/.exec(source);
  if (!m) return null;
  const open = source.slice(0, m.index).trim();
  const close = source.slice(m.index + m[0].length).trim();
  return { open: segment(open, slot, state), close: segment(close, slot, state) };
}

function adjacent(elems: PatElem[]): boolean {
  for (let i = 1; i < elems.length; i++) {
    const a = elems[i - 1] as PatElem;
    const b = elems[i] as PatElem;
    if (a.kind !== 'lit' && b.kind !== 'lit') return true;
  }
  return false;
}

const hasLit = (elems: PatElem[]) => elems.some((e) => e.kind === 'lit');
const slotCount = (p: ParsedPattern) => [...p.open, ...(p.close ?? [])].filter((e) => e.kind !== 'lit').length;

/** True when `source` is a valid pattern of `where` with slot character `slot` (D25, D26). */
export function validWith(source: string, where: Rule['where'], slot: string): boolean {
  const p = parsePattern(source, where, slot);
  if (!p) return false;
  if (adjacent(p.open) || (p.close && adjacent(p.close))) return false;
  // Word rules take at most two one-word slots, no digit slot, and some fixed text (D133).
  if (where === 'word') return hasLit(p.open) && slotCount(p) <= 2 && !p.open.some((e) => e.kind === 'digits');
  if (where === 'inline') return p.open[0]?.kind === 'lit' && p.open[p.open.length - 1]?.kind === 'lit';
  if (where === 'block') return hasLit(p.open) && hasLit(p.close ?? []);
  return true;
}

/** Where `set slot` changes the slot character in a document's own rules block. */
export interface SlotSetting {
  /** 1-based line of the `set slot` line. */
  line: number;
  char: string;
}

/** `set slot C` lines of a document's text, in order (01 §2). Only the rules block is scanned. */
export function slotSettings(source: string): SlotSetting[] {
  const out: SlotSetting[] = [];
  const lines = source.split('\n');
  let i = 0;
  const bom = (l: string) => (l.charCodeAt(0) === 0xfeff ? l.slice(1) : l);
  while (i < lines.length && /^\s*$/.test(bom(lines[i] as string))) i++;
  if (!/^~~~[ \t]+selfscribe[ \t]*\r?$/i.test(bom(lines[i] ?? ''))) return out;
  for (i++; i < lines.length; i++) {
    const l = lines[i] as string;
    if (/^~~~[ \t]*\r?$/.test(l)) break;
    const m = /^\s*set\s+slot\s+(\S)\s*(?:#.*)?\r?$/.exec(l);
    if (m && !badSlot(m[1] as string)) out.push({ line: i + 1, char: m[1] as string });
  }
  return out;
}

/**
 * The slot character of every rule, by rule id. Rules of the document itself use its
 * `set slot` lines (from `source`, when given). Rules of other files get the character that
 * makes every pattern of that file valid, preferring the one their attributes reference
 * (`href=$2`), then the default `_`, then the one used by most patterns.
 */
export function inferSlotChars(rules: readonly Rule[], source?: string): Map<number, string> {
  return slotCharsCache(rules, source);
}

/**
 * `compute`, remembered per rule table and source. A rule table keeps its identity while its
 * rules do not change (the worker says so), so this is worked out once per change of the
 * rules, not once per key. The answer is shared: callers must not change it.
 */
export function cachedByRules<T>(compute: (rules: readonly Rule[], source?: string) => T): (rules: readonly Rule[], source?: string) => T {
  const cache = new WeakMap<readonly Rule[], Map<string, { value: T }>>();
  return (rules, source) => {
    const key = source ?? '\u0000';
    let bySource = cache.get(rules);
    const hit = bySource?.get(key);
    if (hit) return hit.value;
    const value = compute(rules, source);
    if (!bySource) {
      bySource = new Map();
      cache.set(rules, bySource);
    }
    // A document's rules block is edited key by key: only the latest few sources are kept.
    if (bySource.size >= 8) bySource.delete(bySource.keys().next().value as string);
    bySource.set(key, { value });
    return value;
  };
}

const slotCharsCache = cachedByRules(computeSlotChars);

function computeSlotChars(rules: readonly Rule[], source?: string): Map<number, string> {
  const out = new Map<number, string>();
  const settings = source === undefined ? null : slotSettings(source);
  const byFile = new Map<string, Rule[]>();
  for (const r of rules) {
    if (settings && r.origin.level === 'document') {
      let c = '_';
      for (const s of settings) if (s.line < r.origin.line) c = s.char;
      out.set(r.id, c);
      continue;
    }
    const list = byFile.get(r.origin.file);
    if (list) list.push(r);
    else byFile.set(r.origin.file, [r]);
  }
  for (const list of byFile.values()) {
    const c = fileSlotChar(list);
    for (const r of list) out.set(r.id, c);
  }
  return out;
}

function fileSlotChar(rules: Rule[]): string {
  const candidates = new Set<string>(['_']);
  for (const r of rules) for (const c of r.pattern) if (!badSlot(c) && PUNCT.test(c)) candidates.add(c);
  let best = '_';
  let bestKey: [number, number, number] | null = null;
  for (const c of candidates) {
    let uses = 0;
    let valid = true;
    for (const r of rules) {
      if (!validWith(r.pattern, r.where, c)) {
        valid = false;
        break;
      }
      if (r.pattern.includes(c)) uses++;
    }
    if (!valid) continue;
    let refs = 0;
    for (const r of rules) for (const [, v] of r.attrs) if (new RegExp(`${escapeRe(c)}[1-9]`).test(v)) refs++;
    const key: [number, number, number] = [refs, c === '_' && uses > 0 ? 1 : 0, uses];
    if (bestKey === null || cmp(key, bestKey) > 0) {
      best = c;
      bestKey = key;
    }
  }
  return best;
}

function cmp(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if ((a[i] as number) !== (b[i] as number)) return (a[i] as number) - (b[i] as number);
  return 0;
}


/** Priority length (D27): literal characters, a digit slot counts 1. */
export function patternLength(p: ParsedPattern): number {
  let n = 0;
  for (const e of [...p.open, ...(p.close ?? [])]) n += e.kind === 'lit' ? [...e.text].length : e.kind === 'digits' ? 1 : 0;
  return n;
}

/** A successful match: the text of each capture slot, and the digits each digit slot matched. */
export interface Match {
  slots: Map<number, string>;
  digits: string[];
}

function runEnd(s: string, at: number, lit: string): number {
  // D35 run alignment: a closing literal of one repeated character slides to the run's end.
  const c = lit[0] as string;
  if (lit.length < 2 || [...lit].some((x) => x !== c)) return at;
  let end = at + lit.length;
  while (s[end] === c) end++;
  return end - lit.length;
}

/**
 * Matches `elems` against the whole of `s` (anchored at both ends). Middle slots are
 * non-greedy up to the next literal (first occurrence, D32/D35); the last slot runs to the
 * trailing literal or the end. `inline` enables run alignment and non-empty content slots.
 */
export function matchElems(elems: PatElem[], s: string, inline = false): Match | null {
  const slots = new Map<number, string>();
  const digits: string[] = [];
  let pos = 0;
  for (let i = 0; i < elems.length; i++) {
    const e = elems[i] as PatElem;
    if (e.kind === 'lit') {
      if (!s.startsWith(e.text, pos)) return null;
      pos += e.text.length;
    } else if (e.kind === 'digits') {
      const m = /^\d+/.exec(s.slice(pos));
      if (!m) return null;
      digits.push(m[0]);
      pos += m[0].length;
    } else {
      const next = elems[i + 1];
      if (next === undefined) {
        slots.set(e.n, s.slice(pos));
        pos = s.length;
      } else if (next.kind === 'lit') {
        let at: number;
        if (i + 1 === elems.length - 1) {
          at = s.length - next.text.length;
          if (at < pos || !s.endsWith(next.text)) return null;
        } else {
          at = s.indexOf(next.text, pos);
          if (at < 0) return null;
          if (inline) at = runEnd(s, at, next.text);
        }
        slots.set(e.n, s.slice(pos, at));
        pos = at;
      } else {
        return null;
      }
    }
  }
  return pos === s.length ? { slots, digits } : null;
}

/** A line subject (D32): the line after its indentation, with trailing spaces and tabs removed. */
export function lineSubject(text: string): { indent: string; subject: string } {
  const indent = /^[ \t]*/.exec(text)?.[0] ?? '';
  return { indent, subject: text.slice(indent.length).replace(/[ \t]+$/, '') };
}

/** A rule with its pattern parsed with its file's slot character. */
export interface CompiledRule {
  rule: Rule;
  slot: string;
  pattern: ParsedPattern;
  length: number;
}

const compiledCache = new WeakMap<readonly Rule[], Map<string, CompiledRule[]>>();

/** True for rules that are in force (not overridden, not disabled). */
export function isActive(rule: Rule): boolean {
  return rule.overridden_by === null && rule.disabled_at === null;
}

/**
 * The active rules of the default scope, parsed, highest priority first (D27: longest
 * pattern first, ties to the rule defined last). Cached per rule table and source.
 */
export function compileRules(rules: readonly Rule[], source?: string): CompiledRule[] {
  const key = source === undefined ? '' : slotSettings(source).map((s) => `${s.line}:${s.char}`).join(',');
  let byKey = compiledCache.get(rules);
  const hit = byKey?.get(key);
  if (hit) return hit;
  const chars = inferSlotChars(rules, source);
  const out: CompiledRule[] = [];
  for (const rule of rules) {
    if (!isActive(rule) || rule.scope !== null) continue;
    const slot = chars.get(rule.id) ?? '_';
    const pattern = parsePattern(rule.pattern, rule.where, slot);
    if (!pattern) continue;
    out.push({ rule, slot, pattern, length: patternLength(pattern) });
  }
  out.sort((a, b) => b.length - a.length || b.rule.id - a.rule.id);
  if (!byKey) {
    byKey = new Map();
    compiledCache.set(rules, byKey);
  }
  byKey.set(key, out);
  return out;
}

/** The line rule matching a line's subject (D32), highest priority first, or null. */
export function matchLineRule(rules: readonly CompiledRule[], subject: string): { rule: CompiledRule; match: Match } | null {
  for (const r of rules) {
    if (r.rule.where !== 'line') continue;
    const m = matchElems(r.pattern.open, subject);
    if (m) return { rule: r, match: m };
  }
  return null;
}

/** The slot numbers a rule renders as content (D22): its `content` list, in pattern order. */
export function contentSlots(r: CompiledRule): number[] {
  const inPattern = [...r.pattern.open, ...(r.pattern.close ?? [])].flatMap((e) => (e.kind === 'slot' ? [e.n] : []));
  return inPattern.filter((n) => r.rule.content.includes(n));
}

/** The attribute that consumes slot `n` of a rule (`href` for `href=_2`), if any. */
export function attrForSlot(r: CompiledRule, n: number): { name: string; value: string } | null {
  const ref = `${r.slot}${n}`;
  for (const [name, value] of r.rule.attrs) if (value === ref || value.includes(ref)) return { name, value };
  return null;
}
