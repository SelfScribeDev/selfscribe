// Rule-driven inline formatting (UX v2 "Rule-driven formatting"). Every active inline rule
// with a content slot becomes a format: its delimiters come from its own pattern (with its
// file's slot character), its label and icon from its target, its colour from its style.
// Applying a format wraps the selection in the rule's literals, or unwraps the node the
// selection is in when it already has that format. Nothing here knows Markdown.

import { EditorSelection, type EditorState, type SelectionRange, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { Rule } from 'selfscribe';
import { type IconName } from './icons.js';
import { inspectAt } from './inspect.js';
import {
  type CompiledRule,
  type PatElem,
  attrForSlot,
  compileRules,
  contentSlots,
  matchElems,
} from './pattern.js';
import { rulesBlockText } from './rulesblock.js';
import { getCore, resultField } from './state.js';
import { escapeRegExp as escapeRe } from './text.js';

/** A value a format needs besides the selection (the URL of a link, the colour of a span). */
export interface FormatParam {
  slot: number;
  /** Human label (`URL`, `color`). */
  label: string;
  /** The attribute that consumes the slot, if any. */
  attr: string | null;
  placeholder: string;
}

/** One formatting action derived from an inline rule. */
export interface InlineFormat {
  /** Rule id (D28); the command is `edit.format.<id>`. */
  id: number;
  rule: Rule;
  compiled: CompiledRule;
  /** `Bold`, `Italic`, `Link`, or the rule's name or class. */
  label: string;
  icon: IconName | null;
  /** A CSS colour from the rule's style or `editor colour` hint, for custom formats. */
  colour: string | null;
  /** The pattern elements; the selection goes into slot `content`. */
  elems: PatElem[];
  content: number;
  params: FormatParam[];
  /** Literal text before and after the content slot (the whole delimiter for simple formats). */
  open: string;
  close: string;
  /** True when the pattern is exactly literal, content slot, literal. */
  simple: boolean;
  /** Default shortcut (`Mod-b`, `Mod-i`, `Mod-e`) when this is the document's bold/italic/code. */
  key: string | null;
  /** The pattern as written, for tooltips (`**_**`). */
  pattern: string;
}

interface TargetInfo {
  label: string;
  icon: IconName | null;
  order: number;
}

const TARGETS: Record<string, TargetInfo> = {
  strong: { label: 'Bold', icon: 'bold', order: 0 },
  b: { label: 'Bold', icon: 'bold', order: 0 },
  em: { label: 'Italic', icon: 'italic', order: 1 },
  i: { label: 'Italic', icon: 'italic', order: 1 },
  u: { label: 'Underline', icon: 'underline', order: 2 },
  ins: { label: 'Inserted', icon: 'underline', order: 2 },
  del: { label: 'Strikethrough', icon: 'strike', order: 3 },
  s: { label: 'Strikethrough', icon: 'strike', order: 3 },
  code: { label: 'Code', icon: 'code', order: 4 },
  samp: { label: 'Sample', icon: 'code', order: 4 },
  mark: { label: 'Highlight', icon: 'highlight', order: 5 },
  a: { label: 'Link', icon: 'link', order: 6 },
  kbd: { label: 'Keyboard', icon: 'keyboard', order: 7 },
  sup: { label: 'Superscript', icon: 'superscript', order: 8 },
  sub: { label: 'Subscript', icon: 'subscript', order: 9 },
  q: { label: 'Inline quote', icon: 'quote', order: 10 },
  abbr: { label: 'Abbreviation', icon: 'abbr', order: 11 },
  emoji: { label: 'Emoji', icon: 'smile', order: 12 },
  math: { label: 'Math', icon: 'sigma', order: 13 },
  var: { label: 'Variable', icon: 'braces', order: 14 },
};

const PARAM_LABELS: Record<string, [string, string]> = {
  href: ['URL', 'https://'],
  src: ['Image URL', 'https://'],
  alt: ['Alt text', ''],
  title: ['Title', ''],
  lang: ['Language', ''],
  cite: ['Source', ''],
  datetime: ['Date', ''],
};

const COLOUR_PROPS = /^(color|background|background-color|border-color|border-left-color|text-decoration-color|fill)$/i;

const SAFE_COLOUR = /^[#a-zA-Z0-9(),.%\s-]{1,64}$/;

function declColour(rule: Rule, props: RegExp): string | null {
  for (const decl of rule.style?.decls ?? []) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const value = decl.slice(i + 1).trim();
    if (props.test(decl.slice(0, i).trim()) && SAFE_COLOUR.test(value)) return value;
  }
  return null;
}

/** A colour from a rule's style declarations or its `editor colour` hint (D20), if any. */
export function ruleColour(rule: Rule): string | null {
  const hint = rule.editor.colour;
  return declColour(rule, COLOUR_PROPS) ?? (hint && SAFE_COLOUR.test(hint) ? hint.trim() : null);
}

/** The text colour of a rule (its `color` declaration or `editor colour` hint), if any. */
export function textColour(rule: Rule): string | null {
  const hint = rule.editor.colour;
  return declColour(rule, /^color$/i) ?? (hint && SAFE_COLOUR.test(hint) ? hint.trim() : null);
}

/**
 * A colour for the editor's own UI (a menu's swatch, a toolbar dot), which sits outside the
 * document's palette: `var(--name)` becomes that palette colour, with its dark shade as
 * `light-dark(…)`. Anything else is returned as it is.
 */
export function paletteColour(colour: string, state: EditorState): string {
  const m = /^var\(--([\w-]+)\)$/.exec(colour.trim());
  if (!m) return colour;
  const entry = state.field(resultField, false)?.palette?.find((p) => p.name === m[1]);
  if (!entry) return colour;
  return entry.dark ? `light-dark(${entry.value}, ${entry.dark})` : entry.value;
}

function titleCase(s: string): string {
  const t = s.replace(/[-_]+/g, ' ').trim();
  return t ? t[0]?.toUpperCase() + t.slice(1) : s;
}

/** Label and icon for a rule from its target, classes and name. */
export function describeTarget(rule: Rule): { label: string; icon: IconName | null; order: number } {
  const known = TARGETS[rule.target];
  if (known && rule.classes.length === 0 && !rule.style) return known;
  const name = rule.name ?? rule.classes[rule.classes.length - 1] ?? null;
  // A short namespace in front (`cm-add`, `kw-if`, `fc-shall`) is the rulebook's, not the
  // format's: the button says "Add", "If", "Shall".
  if (name) return { label: titleCase(name.replace(/^[a-z]{1,3}[-_](?=[a-z0-9])/i, '')), icon: known?.icon ?? null, order: 50 };
  if (known) return known;
  return { label: titleCase(rule.target), icon: null, order: 60 };
}

function paramFor(r: CompiledRule, slot: number): FormatParam {
  const attr = attrForSlot(r, slot);
  if (!attr) return { slot, label: 'Text', attr: null, placeholder: '' };
  const known = PARAM_LABELS[attr.name];
  if (known) return { slot, label: known[0], attr: attr.name, placeholder: known[1] };
  if (attr.name === 'style') {
    // `style="color: _1"`: the CSS property in front of the reference.
    const m = new RegExp(`([a-z-]+)\\s*:\\s*[^;:]*${escapeRe(r.slot)}${slot}`).exec(attr.value);
    const prop = m?.[1] ?? 'value';
    return { slot, label: prop, attr: 'style', placeholder: prop.includes('color') ? 'crimson' : '' };
  }
  return { slot, label: attr.name, attr: attr.name, placeholder: '' };
}


/** Builds the format of one compiled inline rule, or null if it has no content slot. */
/** Inline targets that refer to something else rather than format text (D87-D89). */
const REFERENCES = new Set(['footref', 'citation', 'eqref']);

export function formatOf(r: CompiledRule): InlineFormat | null {
  const rule = r.rule;
  if (rule.where !== 'inline' || rule.target === 'hidden' || REFERENCES.has(rule.target)) return null;
  const content = contentSlots(r)[0];
  if (content === undefined) return null;
  const elems = r.pattern.open;
  const at = elems.findIndex((e) => e.kind === 'slot' && e.n === content);
  const litText = (list: PatElem[]) => list.map((e) => (e.kind === 'lit' ? e.text : '')).join('');
  const before = elems.slice(0, at);
  const after = elems.slice(at + 1);
  const params: FormatParam[] = [];
  for (const e of elems) if (e.kind === 'slot' && e.n !== content && !params.some((p) => p.slot === e.n)) params.push(paramFor(r, e.n));
  const { label, icon } = describeTarget(rule);
  const simple = elems.length === 3 && elems[0]?.kind === 'lit' && elems[2]?.kind === 'lit' && at === 1;
  return {
    id: rule.id,
    rule,
    compiled: r,
    label,
    icon,
    colour: ruleColour(rule),
    elems,
    content,
    params,
    open: before.every((e) => e.kind === 'lit') ? litText(before) : '',
    close: after.every((e) => e.kind === 'lit') ? litText(after) : '',
    simple,
    key: null,
    pattern: rule.pattern,
  };
}

/**
 * The formats of a rule table, in toolbar order (bold, italic, ... then custom rules by id).
 * One per target, classes and name: of `**_**` and `__x__` (both `strong`) the one without
 * `bound`, else the first, is kept. `source` is the text up to the end of the rules block,
 * for the document's own `set slot` lines.
 */
export function inlineFormats(rules: readonly Rule[], source?: string): InlineFormat[] {
  const compiled = compileRules(rules, source).filter((r) => r.rule.where === 'inline');
  compiled.sort((a, b) => a.rule.id - b.rule.id);
  const seen = new Map<string, InlineFormat>();
  for (const r of compiled) {
    const f = formatOf(r);
    if (!f) continue;
    const key = `${r.rule.target}.${r.rule.classes.join('.')}#${r.rule.name ?? ''}|${r.rule.style?.class ?? ''}`;
    const prev = seen.get(key);
    if (!prev || (prev.rule.modifiers.bound && !r.rule.modifiers.bound)) seen.set(key, f);
  }
  const out = [...seen.values()];
  out.sort((a, b) => describeTarget(a.rule).order - describeTarget(b.rule).order || a.id - b.id);
  for (const f of out) if (f.rule.editor.key) f.key = cmKey(f.rule.editor.key);
  const claimed = new Set(compileRules(rules, source).map((r) => r.rule.editor.key).filter((k): k is string => !!k).map(cmKey));
  const take = (targets: string[], key: string) => {
    if (claimed.has(key)) return;
    const f = out.find((x) => targets.includes(x.rule.target) && x.rule.classes.length === 0 && x.key === null);
    if (f) f.key = key;
  };
  take(['strong', 'b'], 'Mod-b');
  take(['em', 'i'], 'Mod-i');
  take(['code'], 'Mod-e');
  return out;
}

const CM_NAMES: Readonly<Record<string, string>> = { Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight' };

/** CodeMirror's name for a rule's shortcut (D122): `Mod+Shift+B` is `Mod-Shift-b`. */
export function cmKey(key: string): string {
  const parts = key.split('+');
  const last = parts.pop() ?? '';
  const name = last.length === 1 ? last.toLowerCase() : (CM_NAMES[last] ?? last);
  return [...parts, name].join('-');
}

const formatsCache = new WeakMap<readonly Rule[], { source: string; formats: InlineFormat[] }>();

/** The formats of the document in `state` (empty before the first result). Cached per result. */
export function formatsOf(state: EditorState): InlineFormat[] {
  const result = state.field(resultField, false);
  if (!result) return [];
  const source = rulesBlockText(state);
  const hit = formatsCache.get(result.rules);
  if (hit && hit.source === source) return hit.formats;
  const formats = inlineFormats(result.rules, source);
  formatsCache.set(result.rules, { source, formats });
  return formats;
}

/** Text of a format applied to `inner`, and where `inner` (and the first param) ends up in it. */
export function buildWrap(
  f: InlineFormat,
  inner: string,
  params: Record<number, string> = {},
): { text: string; innerFrom: number; innerTo: number; paramAt: number | null } {
  let text = '';
  let innerFrom = 0;
  let innerTo = 0;
  let paramAt: number | null = null;
  for (const e of f.elems) {
    if (e.kind === 'lit') text += e.text;
    else if (e.kind === 'digits') text += '1';
    else if (e.n === f.content) {
      innerFrom = text.length;
      text += inner;
      innerTo = text.length;
    } else {
      const v = params[e.n] ?? '';
      if (paramAt === null && v === '') paramAt = text.length;
      text += v;
    }
  }
  return { text, innerFrom, innerTo, paramAt };
}

/** An existing node of a format: its whole span and its content slot's span. */
export interface Formatted {
  from: number;
  to: number;
  contentFrom: number;
  contentTo: number;
}

function sameKind(a: Rule, b: Rule): boolean {
  return a.id === b.id || (a.target === b.target && a.classes.join('.') === b.classes.join('.') && (a.style?.class ?? '') === (b.style?.class ?? ''));
}

/** Locates the content slot of an inline match covering exactly `text` (anchored both ends). */
function contentRange(r: CompiledRule, content: number, text: string): [number, number] | null {
  const m = matchElems(r.pattern.open, text, true);
  if (!m) return null;
  // Rebuild offsets by walking the elements with the captured texts.
  let pos = 0;
  for (const e of r.pattern.open) {
    if (e.kind === 'lit') pos += e.text.length;
    else if (e.kind === 'digits') pos += (m.digits.shift() ?? '').length;
    else {
      const t = m.slots.get(e.n) ?? '';
      if (e.n === content) return [pos, pos + t.length];
      pos += t.length;
    }
  }
  return null;
}

/**
 * The innermost node of format `f` (or a rule producing the same element) that contains
 * [from, to], using the engine's node decorations when the result is current, else the
 * delimiters right around the selection.
 */
export function findFormatted(state: EditorState, f: InlineFormat, from: number, to: number): Formatted | null {
  const core = getCore(state);
  const result = core.result;
  if (result && core.dirty.length === 0) {
    const hit = inspectAt(result, from);
    for (const node of hit?.stack ?? []) {
      if (node.to < to || node.rule.where !== 'inline' || !sameKind(node.rule, f.rule)) continue;
      if (node.to > state.doc.length) continue;
      const text = state.sliceDoc(node.from, node.to);
      const own = compileRules(result.rules, rulesBlockText(state)).find((r) => r.rule.id === node.rule.id);
      const content = own ? contentSlots(own)[0] : undefined;
      const range = own && content !== undefined ? contentRange(own, content, text) : null;
      if (range) return { from: node.from, to: node.to, contentFrom: node.from + range[0], contentTo: node.from + range[1] };
    }
    return null;
  }
  if (!f.simple) return null;
  const line = state.doc.lineAt(from);
  if (to > line.to) return null;
  const sel = state.sliceDoc(from, to);
  if (sel.length >= f.open.length + f.close.length + 1 && sel.startsWith(f.open) && sel.endsWith(f.close)) {
    return { from, to, contentFrom: from + f.open.length, contentTo: to - f.close.length };
  }
  const a = from - f.open.length;
  const b = to + f.close.length;
  if (a >= line.from && b <= line.to && state.sliceDoc(a, from) === f.open && state.sliceDoc(to, b) === f.close) {
    // `*` must not unwrap one star of `**`.
    const c = f.open[0] as string;
    const repeated = [...f.open].every((x) => x === c);
    if (repeated && (state.sliceDoc(a - 1, a) === c || state.sliceDoc(b, b + 1) === f.close[f.close.length - 1])) return null;
    return { from: a, to: b, contentFrom: from, contentTo: to };
  }
  return null;
}

/** True when the selection is inside a node of format `f`. */
export function isFormatActive(state: EditorState, f: InlineFormat): boolean {
  const r = state.selection.main;
  return findFormatted(state, f, r.from, r.to) !== null;
}

function wordAt(state: EditorState, pos: number): { from: number; to: number } | null {
  const line = state.doc.lineAt(pos);
  const text = line.text;
  const i = pos - line.from;
  const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_'-]/u.test(c);
  if (!isWord(text[i - 1]) || !isWord(text[i])) return null;
  let a = i;
  let b = i;
  while (a > 0 && isWord(text[a - 1])) a--;
  while (b < text.length && isWord(text[b])) b++;
  return { from: line.from + a, to: line.from + b };
}

/**
 * The transaction that toggles `f` on the selection: unwrap when the selection is inside such
 * a node, else wrap each selected line's text (or the word at an empty caret) in the rule's
 * delimiters, with `params` filling its other slots. The wrapped text stays selected; with
 * an empty param the caret goes to that slot instead.
 */
export function formatTransaction(state: EditorState, f: InlineFormat, params: Record<number, string> = {}, wrapOnly = false): TransactionSpec {
  const main = state.selection.main;
  const found = wrapOnly ? null : findFormatted(state, f, main.from, main.to);
  if (found) {
    const inner = state.sliceDoc(found.contentFrom, found.contentTo);
    return {
      changes: { from: found.from, to: found.to, insert: inner },
      selection: EditorSelection.range(found.from, found.from + inner.length),
      userEvent: 'input.format',
      scrollIntoView: true,
    };
  }
  const changes: { from: number; to: number; insert: string }[] = [];
  let selection: SelectionRange | null = null;
  let delta = 0;
  let from = main.from;
  let to = main.to;
  if (from === to) {
    const w = wordAt(state, from);
    if (w) ({ from, to } = w);
  }
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(to).number;
  for (let n = first; n <= last; n++) {
    const line = state.doc.line(n);
    let a = Math.max(from, line.from);
    let b = Math.min(to, line.to);
    if (first !== last) {
      // Inline rules never cross lines: wrap the non-blank text of each line.
      const text = state.sliceDoc(a, b);
      const lead = text.length - text.trimStart().length;
      const trail = text.length - text.trimEnd().length;
      a += lead;
      b -= trail;
      if (a >= b) continue;
    }
    const built = buildWrap(f, state.sliceDoc(a, b), params);
    changes.push({ from: a, to: b, insert: built.text });
    const start = a + delta;
    if (first === last) {
      selection =
        built.paramAt !== null && a < b
          ? EditorSelection.cursor(start + built.paramAt)
          : EditorSelection.range(start + built.innerFrom, start + built.innerTo);
    } else {
      const head = start + built.text.length;
      selection = selection ? EditorSelection.range(selection.from, head) : EditorSelection.range(start, head);
    }
    delta += built.text.length - (b - a);
  }
  if (changes.length === 0 || !selection) return {};
  return { changes, selection, userEvent: 'input.format', scrollIntoView: true };
}

/** Toggles `f` in `view`. Returns false when there is nothing to do. */
export function applyFormat(view: EditorView, f: InlineFormat, params: Record<number, string> = {}, wrapOnly = false): boolean {
  if (view.state.readOnly) return false;
  const spec = formatTransaction(view.state, f, params, wrapOnly);
  if (!spec.changes) return false;
  view.dispatch(spec);
  return true;
}

/**
 * The format that typing `char` over a selection should apply: a format whose opening
 * delimiter starts with `char`, when that choice is unambiguous (`*` is italic even though
 * `**` also starts with it; `[` in BBCode could be many tags, so it wraps nothing).
 */
export function formatForTyped(formats: readonly InlineFormat[], char: string): InlineFormat | null {
  const candidates = formats.filter((f) => f.open !== '' && f.open.startsWith(char));
  const exact = candidates.filter((f) => f.open === char);
  if (exact.length === 1) return exact[0] as InlineFormat;
  if (exact.length > 1) return null;
  if (candidates.length === 0) return null;
  const first = candidates[0] as InlineFormat;
  return candidates.every((f) => f.open === first.open && f.close === first.close) ? first : null;
}
