// Rules-block assistance (UX v2): autocomplete for directives, WHERE words, settings, `use`
// names, targets, modifiers, attributes, full-form keys, editor hints and CSS inside `{ }`;
// hover cards explaining each word with its spec clause; colour swatches beside colours (click
// to pick a new one, which edits the text); and "error lens" diagnostics at the end of lines.

import { type Completion, type CompletionContext, type CompletionResult, startCompletion } from '@codemirror/autocomplete';
import { type EditorState, type Extension, RangeSetBuilder, StateField, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, type Tooltip, WidgetType, hoverTooltip } from '@codemirror/view';
import { findRulesBlock, rulesBlock, inRulesBody } from './rulesblock.js';
import { getCore, resultField } from './state.js';
import { ATTRIBUTES, BUILTIN_TEMPLATES, CELL_TARGETS, COMMON_COLOURS, CSS, DIRECTIVES, ELEMENTS, GROUP_TARGETS, HINTS, KEYS, MODIFIERS, NAMED_COLOURS, PLUGINS, RESERVED, SETTINGS, SETTING_VALUES, WHERE, type Word, describeTargetWord, isColourProperty, isNamedColour, lookup, KIND_WORDS } from './vocab.js';
import { CSS_PROPERTIES } from './css-guide.js';
import { STYLE_WORD_LIST, type StyleWord, styleWord, takesColour, valuesAfter } from './style-words.js';
import { entry } from './dictionary.js';
import { plainMessage } from './plain.js';
import { suggestDark } from './colour.js';
import { openColourPicker, type PickerSwatch } from './picker.js';
import { onColour } from './palette.js';

/** What the word at a position of a rules-block line is. `from` is the word's start in the line. */
export type RulesContext =
  | { kind: 'directive' | 'key' | 'setting' | 'use' | 'off' | 'scope' | 'where' | 'target' | 'after-target' | 'attr' | 'group-target' | 'split-target' | 'input-kind' | 'hint' | 'css-prop' | 'pattern' | 'name'; from: number; prev?: string }
  | { kind: 'setting-value'; setting: string; from: number }
  | { kind: 'css-value'; prop: string; from: number }
  | { kind: 'palette-ref'; from: number }
  | { kind: 'palette-value'; from: number };

function arrowIndex(text: string): number {
  const re = /(^|\s)->(?=\s|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const at = m.index + m[1]!.length;
    if (text[at - 1] !== '\\') return at;
  }
  return -1;
}

function tokens(text: string): string[] {
  return text.match(/"(?:[^"\\]|\\.)*"?|\S+/g) ?? [];
}

function cssContext(decls: string, base: number): RulesContext {
  const seg = decls.slice(Math.max(decls.lastIndexOf(';'), -1) + 1);
  const colon = seg.indexOf(':');
  const segStart = base + decls.length - seg.length;
  if (colon < 0) {
    // No colon yet: style words (D275), or a CSS property about to get one. The word before
    // says what may come next (`line ` → a side, `on ` → a colour).
    const word = /[\w-]*$/.exec(seg)?.[0] ?? '';
    const prev = seg.slice(0, seg.length - word.length).trim().split(/[\s,]+/).pop() ?? '';
    return prev ? { kind: 'css-prop', from: segStart + seg.length - word.length, prev } : { kind: 'css-prop', from: segStart + seg.length - word.length };
  }
  const prop = seg.slice(0, colon).trim();
  const value = seg.slice(colon + 1);
  // `var(--` asks for a palette name (D129).
  const ref = /var\(\s*(-{0,2}[a-z0-9-]*)$/.exec(value);
  if (ref) return { kind: 'palette-ref', from: segStart + colon + 1 + value.length - (ref[1] as string).length };
  const word = /[#\w.%-]*$/.exec(value)?.[0] ?? '';
  return { kind: 'css-value', prop, from: segStart + colon + 1 + value.length - word.length };
}

/**
 * The context of column `col` in a rules-block line `text`. `fullForm` says the line is a key
 * line of a full-form rule (an indented line below `rule`). Null inside comments.
 */
export function rulesContext(text: string, col: number, fullForm = false, paletteEntry = false): RulesContext | null {
  const before = text.slice(0, col);
  if (/^\s*#/.test(before)) return null;
  const word = /\S*$/.exec(before)?.[0] ?? '';
  const from = col - word.length;
  // A palette entry: `NAME VALUE [dark VALUE]`; after the name, colours (D129).
  if (paletteEntry || /^palette\s+\S+\s/.test(before)) {
    const body = paletteEntry ? before.trimStart() : before.replace(/^palette\s+/, '');
    const ref = /var\(\s*(-{0,2}[a-z0-9-]*)$/.exec(body);
    if (ref) return { kind: 'palette-ref', from: col - (ref[1] as string).length };
    return /^\S+\s/.test(body) ? { kind: 'palette-value', from } : null;
  }
  if (fullForm && /^\s/.test(before)) {
    const m = /^(\s+)(\S+)(\s+)(.*)$/.exec(before);
    if (!m) return { kind: 'key', from };
    const key = m[2] as string;
    const restStart = (m[1] as string).length + key.length + (m[3] as string).length;
    const rest = m[4] as string;
    const ts = tokens(rest);
    const current = /\s$/.test(rest) || rest === '' ? '' : (ts[ts.length - 1] ?? '');
    const prior = current ? ts.slice(0, -1) : ts;
    switch (key) {
      case 'where':
        return prior.length === 0 ? { kind: 'where', from } : null;
      case 'out':
        return prior.length === 0 ? { kind: 'target', from } : { kind: 'attr', from };
      case 'style':
        return cssContext(rest, restStart);
      case 'editor':
        return { kind: 'hint', from: col - (/[^\s,]*$/.exec(before)?.[0].length ?? 0) };
      case 'input':
        return prior.length === 0 ? { kind: 'input-kind', from } : null;
      case 'group':
        return prior.length === 0 ? { kind: 'group-target', from } : null;
      case 'split':
        return prior.length === 1 ? { kind: 'split-target', from } : null;
      case 'match':
      case 're':
        return { kind: 'pattern', from };
      default:
        return null;
    }
  }
  const lead = /^\s*/.exec(before)?.[0].length ?? 0;
  const body = before.slice(lead);
  if (!/\s/.test(body)) return { kind: 'directive', from };
  const first = /^\S+/.exec(body)?.[0] ?? '';
  const ts = tokens(body);
  const current = /\s$/.test(body) ? '' : (ts[ts.length - 1] ?? '');
  const count = current ? ts.length - 1 : ts.length; // tokens before the current word
  switch (first) {
    case 'set':
      if (count === 1) return { kind: 'setting', from };
      if (count === 2) return { kind: 'setting-value', setting: ts[1] as string, from };
      // `set style dark wide ...`: every word is a value (D79).
      if (count > 2 && ts[1] === 'style') return { kind: 'setting-value', setting: 'style', from };
      return null;
    case 'use':
      return count === 1 ? { kind: 'use', from } : null;
    case 'off':
      return count === 1 ? { kind: 'off', from } : { kind: 'pattern', from };
    case 'scope':
      return count === 1 ? { kind: 'scope', from } : null;
    case 'rule':
      return { kind: 'name', from };
    case 'class': {
      const open = body.lastIndexOf('{');
      if (open >= 0 && body.indexOf('}', open) < 0) return cssContext(body.slice(open + 1), lead + open + 1);
      return count === 1 ? { kind: 'name', from } : null;
    }
    case 'inline':
    case 'line':
    case 'block':
    case 'word':
      break;
    default:
      return null;
  }
  const arrow = arrowIndex(before);
  if (arrow < 0) return { kind: 'pattern', from };
  const after = before.slice(arrow + 2);
  // Inside an unclosed `{`?
  const open = after.lastIndexOf('{');
  if (open >= 0 && after.indexOf('}', open) < 0) return cssContext(after.slice(open + 1), arrow + 2 + open + 1);
  const ts2 = tokens(after);
  const cur = /\s$/.test(after) || after === '' ? '' : (ts2[ts2.length - 1] ?? '');
  const prior = cur ? ts2.slice(0, -1) : ts2;
  if (prior.length === 0) return { kind: 'target', from };
  const prev = prior[prior.length - 1] as string;
  if (prev === 'group') return { kind: 'group-target', from };
  if (prev === 'as') return { kind: 'name', from };
  if (prev === 'split') return { kind: 'pattern', from };
  if (prior.length >= 2 && prior[prior.length - 2] === 'split' && prev.startsWith('"')) return { kind: 'split-target', from };
  if (cur.startsWith('input=')) return { kind: 'input-kind', from: from + 'input='.length };
  return { kind: 'after-target', from };
}

/** True when line `n` of `doc` is a key line of a full-form rule (indented, below `rule`). */
export function isFullFormLine(doc: Text, n: number): boolean {
  if (!/^\s+\S/.test(doc.line(n).text) && doc.line(n).text.trim() !== '') return false;
  for (let i = n - 1; i >= 1 && i > n - 40; i--) {
    const t = doc.line(i).text;
    if (t.trim() === '') return false;
    if (!/^\s/.test(t)) return /^rule(\s|$)/.test(t);
  }
  return false;
}

// ------------------------------------------------------------------ completion

/** Names for `use` beyond the built-ins: library rulebooks, project files (relative paths). */
export type UseNames = (state: EditorState) => readonly string[] | Promise<readonly string[]>;

export interface AssistOptions {
  /** Library rulebook names and project `.self` paths for `use` (the app injects these). */
  useNames?: UseNames;
  /** Plugin targets registered by the host (client plugins), besides the built-ins. */
  plugins?: readonly string[];
  /** Opens the full dictionary entry `topic` (a `dictionary` id); hover cards then link to it. */
  onHelp?: (topic: string) => void;
}

/** A completion from the rules vocabulary. */
export interface WordCompletion extends Completion {
  word?: Word;
  colour?: string;
}

function docNode(word: Word, onHelp?: (topic: string) => void): Node {
  const doc = document;
  const box = doc.createElement('div');
  box.className = 'self-card';
  const head = doc.createElement('div');
  head.className = 'self-card-head';
  const name = doc.createElement('code');
  name.textContent = word.word;
  const kind = doc.createElement('span');
  kind.className = 'self-card-kind';
  kind.textContent = KIND_WORDS[word.kind] ?? word.kind;
  head.append(name, kind);
  const p = doc.createElement('p');
  p.className = 'self-card-doc';
  // `code` spans in the doc text.
  for (const [i, part] of word.doc.split('`').entries()) {
    if (i % 2) {
      const c = doc.createElement('code');
      c.textContent = part;
      p.appendChild(c);
    } else p.appendChild(doc.createTextNode(part));
  }
  box.append(head, p);
  if (word.example) {
    const ex = doc.createElement('pre');
    ex.className = 'self-card-example';
    ex.textContent = word.example;
    box.appendChild(ex);
  }
  const foot = doc.createElement('div');
  foot.className = 'self-card-spec';
  // No specification numbers for people (v1.6); the Help entry has the full story.
  const topic = word.topic;
  if (topic && onHelp) {
    const link = doc.createElement('button');
    link.type = 'button';
    link.className = 'self-card-help';
    link.textContent = 'Open in dictionary';
    link.title = 'The full entry, with live examples (F1)';
    link.dataset.topic = topic;
    // mousedown: the editor must not take the click (and move the caret) first.
    link.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    link.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onHelp(topic);
    });
    foot.appendChild(link);
  }
  box.appendChild(foot);
  return box;
}

function fromWords(words: readonly Word[], opts: { boost?: (w: Word) => number; space?: boolean } = {}): WordCompletion[] {
  return words.map((word) => ({
    label: word.word,
    type: `self-${word.kind}`,
    detail: KIND_WORDS[word.kind] ?? word.kind,
    word,
    apply: word.insert ?? (opts.space ? `${word.word} ` : word.word),
    info: () => docNode(word),
    boost: opts.boost?.(word) ?? 0,
  }));
}

const COMMON_TARGETS = ['p', 'span', 'strong', 'em', 'code', 'a', 'h1', 'h2', 'h3', 'li', 'mark', 'div', 'blockquote', 'tr', 'hr', 'hidden', 'del', 'img', 'pre', 'details'];

function targetWords(plugins: readonly string[]): Word[] {
  const els = Object.keys(ELEMENTS).map((e) => describeTargetWord(e));
  const extra = plugins.filter((p) => !PLUGINS.some((q) => q.word === p)).map((p) => describeTargetWord(p, plugins));
  return [...RESERVED, ...PLUGINS, ...extra, ...els];
}

function colourOptions(): WordCompletion[] {
  const all = [...COMMON_COLOURS, ...NAMED_COLOURS.filter((c) => !COMMON_COLOURS.includes(c))];
  return all.map((c, i) => ({ label: c, type: 'self-colour', colour: c, boost: i < COMMON_COLOURS.length ? 10 - i / 100 : 0, detail: 'colour' }));
}

/**
 * The palette's names (D129): as `var(--name)` for a value, or as `--name)` after a typed
 * `var(`. Each shows its colour.
 */
function paletteOptions(state: EditorState | null, as: 'var' | 'name' | 'bare'): WordCompletion[] {
  if (!state) return [];
  const colours = paletteColours(state);
  const palette = state.field(resultField, false)?.palette ?? [];
  const names = new Set(palette.map((e) => e.name));
  // `bare`: the name alone, as style words write it (D275).
  const text = (name: string) => (as === 'var' ? `var(--${name})` : as === 'bare' ? name : `--${name}`);
  const opt = (name: string, colour: string, detail: string, boost: number): WordCompletion => ({
    label: text(name),
    type: 'self-colour',
    colour,
    detail,
    boost,
    apply: as === 'name' ? `--${name})` : text(name),
  });
  return palette.flatMap((e) => {
    const own = opt(e.name, colours.get(e.name) ?? e.value, e.dark ? `${e.value} · ${e.dark} on dark` : e.value, 12);
    // `--on-NAME`: readable text on the colour, written by the engine for hex and rgb colours.
    // Style words pick it themselves (`on NAME`).
    const on = onColour(e.value);
    return on && as !== 'bare' && !names.has(`on-${e.name}`) ? [own, opt(`on-${e.name}`, on, `text on ${e.name}`, 6)] : [own];
  });
}

function cssPropOptions(): WordCompletion[] {
  const props = [...new Set([...Object.keys(CSS), ...CSS_PROPERTIES.keys()])];
  return props.map((prop) => ({
    label: prop,
    type: 'self-css',
    detail: 'css',
    info: CSS_PROPERTIES.get(prop)?.what,
    boost: CSS[prop] ? 1 : 0,
    apply: (view: EditorView, _c: Completion, from: number, to: number) => {
      const insert = `${prop}: `;
      view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.complete' });
      startCompletion(view);
    },
  }));
}

/** A style word as a hover card and completion word (D275). */
export function styleWordCard(s: StyleWord, as = s.word): Word {
  return { word: as, kind: 'style', doc: s.doc, spec: '02 §4.1', example: `{ ${s.example} }   gives   ${s.css}`, topic: 'word-syntax-style' };
}

/**
 * What to offer in braces before a colon (D275): the values the previous word takes (a side
 * after `line`, palette colours after `on`), then the style words, then CSS properties for
 * whoever writes CSS.
 */
function styleWordOptions(state: EditorState | null, prev: string): WordCompletion[] {
  const values = valuesAfter(prev).map((v, i) => ({ label: v, type: 'self-value', detail: prev, boost: 20 - i / 100 }));
  const ink: WordCompletion = { label: 'ink', type: 'self-colour', detail: 'the text colour', boost: 14 };
  const colours = takesColour(prev)
    ? [...paletteOptions(state, 'bare').map((o) => ({ ...o, boost: 15 })), ink, ...colourOptions().map((o) => ({ ...o, boost: (o.boost ?? 0) + 5 }))]
    : paletteOptions(state, 'bare').map((o) => ({ ...o, detail: `${o.detail} · text colour`, boost: 2 }));
  const words: WordCompletion[] = STYLE_WORD_LIST.map((s) => {
    const card = styleWordCard(s);
    // A word that takes a value opens the values it takes (`line ` → the sides, `on ` → colours).
    const apply = s.takes
      ? (view: EditorView, _c: Completion, from: number, to: number) => {
          const insert = `${s.word} `;
          view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.complete' });
          startCompletion(view);
        }
      : s.word;
    return { label: s.word, type: 'self-style', detail: s.takes && !s.takes.endsWith('?') ? `${s.group} · takes a value` : s.group, word: card, info: () => docNode(card), boost: 5, apply };
  });
  return [...values, ...colours, ...words, ...cssPropOptions().map((o) => ({ ...o, boost: -1 }))];
}

/** Values worth trying for a property: the guide's (with what they look like), then the rest. */
function cssValueOptions(prop: string): WordCompletion[] {
  const guide = CSS_PROPERTIES.get(prop)?.values ?? [];
  const seen = new Set(guide.map((g) => g.value));
  return [...guide.map((g) => ({ label: g.value, type: 'self-value', detail: g.note ?? prop, boost: 1 })), ...(CSS[prop] ?? []).filter((x) => !seen.has(x)).map((x) => ({ label: x, type: 'self-value', detail: prop }))];
}

/** The completion options for a context (without the async `use` names). Exported for tests. */
export function completionsFor(ctx: RulesContext, state: EditorState | null, opts: AssistOptions = {}): WordCompletion[] {
  const rules = state?.field(resultField, false)?.rules ?? [];
  switch (ctx.kind) {
    case 'directive':
      return fromWords(DIRECTIVES, { space: true, boost: (w) => (w.kind === 'where' ? 2 : 1) });
    case 'key':
      return fromWords(KEYS, { space: true });
    case 'setting':
      return fromWords(SETTINGS, { space: true });
    case 'setting-value':
      return (SETTING_VALUES[ctx.setting] ?? []).map((v) => ({ label: v, type: 'self-value', detail: ctx.setting }));
    case 'use':
      return BUILTIN_TEMPLATES.map((t) => ({ label: t, type: 'self-use', detail: 'built-in', boost: t === 'markdown' ? 2 : 1 }));
    case 'off': {
      const names = [...new Set(rules.flatMap((r) => (r.name && r.overridden_by === null ? [r.name] : [])))];
      return [...names.map((n) => ({ label: n, type: 'self-name', detail: 'rule name' })), ...fromWords(WHERE, { space: true })];
    }
    case 'scope': {
      const scopes = [...new Set(rules.flatMap((r) => (r.scope ? [r.scope] : [])))];
      return scopes.map((s) => ({ label: s, type: 'self-name', detail: 'scope' }));
    }
    case 'where':
      return fromWords(WHERE);
    case 'target':
      return fromWords(targetWords(opts.plugins ?? []), { space: true, boost: (w) => (COMMON_TARGETS.includes(w.word) ? 5 - COMMON_TARGETS.indexOf(w.word) / 100 : 0) });
    case 'after-target':
      return [
        ...fromWords(MODIFIERS.filter((m) => m.word !== 'checked'), { space: true, boost: () => 2 }),
        ...fromWords(ATTRIBUTES),
        { label: '{ … }', type: 'self-css', detail: 'style', apply: (view: EditorView, _c: Completion, from: number, to: number) => {
          view.dispatch({ changes: { from, to, insert: '{  }' }, selection: { anchor: from + 2 }, userEvent: 'input.complete' });
          startCompletion(view);
        } },
        { label: 'checked', type: 'self-modifier', detail: 'modifier', word: lookup('checked') ?? undefined, info: () => docNode(lookup('checked') as Word) },
      ];
    case 'attr':
      return fromWords(ATTRIBUTES);
    case 'group-target':
      return GROUP_TARGETS.map((t) => ({ label: t, type: 'self-target', detail: 'group', info: () => docNode(describeTargetWord(t)) }));
    case 'split-target':
      return CELL_TARGETS.map((t) => ({ label: t, type: 'self-target', detail: 'cell', info: () => docNode(describeTargetWord(t)) }));
    case 'input-kind':
      return ['checkbox', 'radio', 'text'].map((k) => ({ label: k, type: 'self-value', detail: 'input' }));
    case 'hint':
      return fromWords(HINTS);
    case 'css-prop':
      return styleWordOptions(state, ctx.prev ?? '');
    case 'css-value':
      if (isColourProperty(ctx.prop)) {
        // A colour value of the guide that is also a named colour is offered once, as the colour.
        const colours = colourOptions();
        const named = new Set(colours.map((c) => c.label));
        return [...paletteOptions(state, 'var'), ...cssValueOptions(ctx.prop).filter((o) => !named.has(o.label)), ...colours];
      }
      return [...(/^(background|border|outline|box-shadow|text-shadow|fill|stroke)/.test(ctx.prop) ? paletteOptions(state, 'var') : []), ...cssValueOptions(ctx.prop)];
    case 'palette-ref':
      return paletteOptions(state, 'name');
    case 'palette-value':
      return [
        { label: 'dark', type: 'self-keyword', detail: 'then its colour on dark pages', boost: 3, apply: 'dark ' },
        ...paletteOptions(state, 'var'),
        ...colourOptions(),
      ];
    default:
      return [];
  }
}

/** The rules-block completion source. */
export function rulesCompletionSource(opts: AssistOptions = {}) {
  return async (cc: CompletionContext): Promise<CompletionResult | null> => {
    const { state, pos } = cc;
    if (!inRulesBody(state, pos)) return null;
    const line = state.doc.lineAt(pos);
    const col = pos - line.from;
    const ctx = rulesContext(line.text, col, isFullFormLine(state.doc, line.number), isPaletteLine(state.doc, line.number));
    if (!ctx) return null;
    const typed = line.text.slice(ctx.from, col);
    // Only open by itself once something is typed (or right after a completed word).
    // After a style word that takes a value (`line `, `on `), its values are offered at once.
    const valueNext = ctx.kind === 'css-prop' && !!ctx.prev && (valuesAfter(ctx.prev).length > 0 || takesColour(ctx.prev));
    if (!cc.explicit && typed === '' && !valueNext && !['setting-value', 'css-value', 'palette-ref', 'palette-value', 'target', 'group-target', 'split-target', 'input-kind'].includes(ctx.kind)) return null;
    if (!cc.explicit && typed === '' && ctx.kind !== 'palette-ref' && !/\s$/.test(line.text.slice(0, col))) return null;
    let options = completionsFor(ctx, state, opts);
    if (ctx.kind === 'use' && opts.useNames) {
      try {
        const names = await opts.useNames(state);
        if (cc.aborted) return null;
        const extra = names.filter((n) => !BUILTIN_TEMPLATES.includes(n));
        options = [...options, ...extra.map((n) => ({ label: n, type: 'self-use', detail: n.endsWith('.self') ? 'file' : 'rulebook' }))];
      } catch {
        // Names are a nicety; the built-ins still complete.
      }
    }
    if (options.length === 0) return null;
    return { from: line.from + ctx.from, options, validFor: /^[\w#.%=-]*$/ };
  };
}

// ------------------------------------------------------------------ hover cards

/** The word under `pos` in a rules-block line, and what it is. Exported for tests. */
export function wordAt(text: string, col: number, fullForm: boolean, plugins: readonly string[] = []): { from: number; to: number; word: Word } | null {
  const isWordChar = (c: string | undefined) => c !== undefined && /[\w.=#-]/.test(c);
  // `->` and `...` standing on their own are words too (anywhere on them, `>` included).
  for (const sym of ['->', '...']) {
    const at = text.lastIndexOf(sym, col);
    const end = at + sym.length;
    if (at >= 0 && col <= end && (at === 0 || /\s/.test(text[at - 1] as string)) && (end === text.length || /\s/.test(text[end] as string))) {
      return { from: at, to: end, word: symbolWord(sym) };
    }
  }
  if (!isWordChar(text[col]) && !isWordChar(text[col - 1])) return null;
  let a = col;
  let b = col;
  while (a > 0 && isWordChar(text[a - 1])) a--;
  while (b < text.length && isWordChar(text[b])) b++;
  let token = text.slice(a, b);
  if (token === '->' || token === '...') return { from: a, to: b, word: symbolWord(token) };
  const ctx = rulesContext(text, a, fullForm);
  if (!ctx) return null;
  const eq = token.indexOf('=');
  let word: Word | null = null;
  switch (ctx.kind) {
    case 'directive':
      word = lookup(token, 'directive') ?? lookup(token, 'where');
      break;
    case 'key':
      word = lookup(token, 'key');
      break;
    case 'setting':
      word = lookup(token, 'setting');
      break;
    case 'where':
      word = lookup(token, 'where');
      break;
    case 'target':
      word = describeTargetWord(token, plugins);
      break;
    case 'group-target':
    case 'split-target':
      word = describeTargetWord(token, plugins);
      break;
    case 'hint':
      word = lookup(token.replace(/,$/, ''), 'hint');
      break;
    case 'after-target':
    case 'attr':
      if (eq > 0) {
        const name = token.slice(0, eq);
        word = name === 'input' ? lookup('input', 'modifier') : lookup(name, 'attribute');
        if (!word) word = { word: name, kind: 'attribute', doc: 'An attribute on the output element; names are checked against the policy.', spec: 'D43', topic: 'word-syntax-attributes' };
        b = a + eq;
        token = name;
      } else {
        word = lookup(token, 'modifier');
      }
      break;
    case 'pattern':
      word = patternWord(token, text, a);
      break;
    case 'use': {
      const builtin = BUILTIN_TEMPLATES.includes(token);
      const e = entry('concept-rulebook');
      word = {
        word: token,
        kind: 'directive',
        doc: builtin ? (entry(`word-use-${token}`)?.summary ?? `The built-in \`${token}\` rulebook: its rules apply here, in place.`) : /\.self$|\//.test(token) ? 'A file whose rules block is read here (relative to this file).' : 'A rulebook from your library, used by name.',
        spec: e?.spec ?? '05 §1',
        topic: builtin && entry(`word-use-${token}`) ? `word-use-${token}` : 'concept-rulebook',
      };
      break;
    }
    case 'css-prop': {
      // A style word has its own card (D275); anything else is CSS.
      const s = styleWord(token);
      const topic = fullForm ? 'word-key-style' : 'word-syntax-style';
      word = s ? { ...styleWordCard(s, token), topic } : { ...entryWord(topic, token), kind: 'css' };
      break;
    }
    case 'css-value':
      word = { ...entryWord(fullForm ? 'word-key-style' : 'word-syntax-style', token), kind: 'css' };
      break;
    case 'setting-value': {
      // A document style word (D79) has its own entry.
      const styleEntry = ctx.setting === 'style' ? entry(`word-style-${token.toLowerCase()}`) : undefined;
      if (styleEntry) {
        word = { word: token, kind: 'value', doc: styleEntry.summary, spec: styleEntry.spec, topic: styleEntry.id, ...(styleEntry.snippet ? { example: styleEntry.snippet } : {}) };
        break;
      }
      const setting = lookup(ctx.setting, 'setting');
      word = setting ? { ...setting, word: token } : lookup('set', 'directive');
      if (!setting && word) word = { ...word, word: token, doc: `The value of the variable \`${ctx.setting}\`.`, topic: 'word-setting-variable' };
      break;
    }
    default:
      word = null;
  }
  return word ? { from: a, to: b, word } : null;
}

/** A symbol or pattern word explained by dictionary entry `id`. */
function entryWord(id: string, word: string): Word {
  const e = entry(id);
  return { word, kind: 'symbol', doc: e?.summary ?? '', spec: e?.spec ?? '02 §3', topic: id, ...(e?.snippet ? { example: e.snippet } : {}) };
}

function symbolWord(sym: string): Word {
  return sym === '->' ? entryWord('word-syntax-arrow', '->') : entryWord('word-pattern-ellipsis', '...');
}

function patternWord(token: string, _text: string, _at: number): Word | null {
  if (/(^|[^\\])_#/.test(token)) return entryWord('word-pattern-digit-slot', token);
  if (/(^|[^\\])_[1-9]/.test(token)) return entryWord('word-pattern-numbered-slot', token);
  if (/(^|[^\\])_/.test(token)) return entryWord('word-pattern-slot', token);
  if (token.includes('\\')) return entryWord('word-pattern-escape', token);
  return entryWord('word-pattern-literal', token);
}

/**
 * The dictionary topic for the rules-block word at `pos` in `state`, or null outside the rules
 * block or away from a word. The Help panel and F1 follow it.
 */
export function topicAt(state: EditorState, pos: number, plugins: readonly string[] = []): { topic: string; word: Word; from: number; to: number } | null {
  if (!inRulesBody(state, pos)) return bodyTopicAt(state, pos);
  const line = state.doc.lineAt(pos);
  const hit = wordAt(line.text, pos - line.from, isFullFormLine(state.doc, line.number), plugins);
  if (!hit?.word.topic) return null;
  return { topic: hit.word.topic, word: hit.word, from: line.from + hit.from, to: line.from + hit.to };
}

/** The dictionary entry of what a rule makes (`view` → the view: line, `h1` → headings). */
function targetTopic(target: string): string | null {
  for (const id of [`word-data-${target}`, `word-target-${target}`]) if (entry(id)) return id;
  return null;
}

/**
 * In the body: the syntax at `pos` (a rule's delimiters, such as `view:`, `#`, `**` or a
 * fence line) explained by the entry of what the rule makes. Plain text has no entry.
 */
export function bodyTopicAt(state: EditorState, pos: number): { topic: string; word: Word; from: number; to: number } | null {
  const result = state.field(resultField, false);
  if (!result) return null;
  let best: { from: number; to: number; rule: number } | null = null;
  for (const d of result.decorations) {
    if (d.kind !== 'mark' || d.rule === null || d.from > pos || d.to < pos || d.to <= d.from) continue;
    if (!best || d.to - d.from < best.to - best.from) best = { from: d.from, to: d.to, rule: d.rule };
  }
  if (!best) return null;
  const id = best.rule;
  const rule = result.rules.find((r) => r.id === id);
  const target = rule?.target;
  if (!target) return null;
  const topic = targetTopic(target);
  const e = topic ? entry(topic) : undefined;
  if (!topic || !e) return null;
  const text = state.doc.sliceString(best.from, Math.min(best.to, best.from + 40)).trim() || target;
  return { topic, word: { word: text, kind: 'target', doc: e.summary, spec: e.spec, topic, ...(e.snippet ? { example: e.snippet } : {}) }, from: best.from, to: best.to };
}

/** The "Open in dictionary" link of hover cards (theme tokens, with fallbacks). */
const helpLinkTheme = EditorView.baseTheme({
  '.self-card-spec': { display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'space-between' },
  '.self-card-help': {
    border: '0',
    padding: '2px 6px',
    margin: '0 -6px 0 0',
    borderRadius: 'var(--radius-sm, 6px)',
    background: 'transparent',
    color: 'var(--ui-accent, var(--ed-accent, #2f6feb))',
    font: 'inherit',
    fontSize: '11.5px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  '.self-card-help:hover': { background: 'var(--ui-accent-soft, rgba(47,111,235,0.12))' },
  '.self-card-help:focus-visible': { outline: '2px solid var(--ui-accent, #2f6feb)', outlineOffset: '1px' },
});

/** Hover cards for words in the rules block. */
export function rulesHover(opts: AssistOptions = {}): Extension {
  return [helpLinkTheme, hoverTooltip(
    (view, pos): Tooltip | null => {
      const state = view.state;
      if (!inRulesBody(state, pos)) {
        // In the body, a rule's syntax (`view:`, a fence, `#`) says what it makes.
        const hit = bodyTopicAt(state, pos);
        if (!hit) return null;
        return {
          pos: hit.from,
          end: hit.to,
          above: true,
          create: () => {
            const dom = document.createElement('div');
            dom.className = 'self-hover-card';
            dom.appendChild(docNode(hit.word, opts.onHelp));
            return { dom };
          },
        };
      }
      const line = state.doc.lineAt(pos);
      const hit = wordAt(line.text, pos - line.from, isFullFormLine(state.doc, line.number), opts.plugins ?? []);
      if (!hit) return null;
      return {
        pos: line.from + hit.from,
        end: line.from + hit.to,
        above: true,
        create: () => {
          const dom = document.createElement('div');
          dom.className = 'self-hover-card';
          dom.appendChild(docNode(hit.word, opts.onHelp));
          return { dom };
        },
      };
    },
    { hoverTime: 350 },
  )];
}

// ------------------------------------------------------------------ colour swatches

/** A colour token of the rules block; `name` is set for a `var(--name)` of the palette. */
export interface ColourToken {
  from: number;
  to: number;
  colour: string;
  name?: string;
}

/**
 * Colour tokens in `text`: hex, functional notations, named colours and, with a `palette`
 * (name to colour), `var(--name)` of a palette colour. Exported for tests.
 */
export function colourTokens(text: string, palette?: ReadonlyMap<string, string>): ColourToken[] {
  const out: ColourToken[] = [];
  const re = /var\(\s*--([a-z][a-z0-9-]*)\s*\)|#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([^)]*\)|\b[a-zA-Z]+\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const t = m[0];
    if (m[1] !== undefined) {
      const colour = palette?.get(m[1]);
      if (colour) out.push({ from: m.index, to: m.index + t.length, colour, name: m[1] });
      continue;
    }
    if (t.startsWith('#')) {
      if (![4, 5, 7, 9].includes(t.length)) continue;
    } else if (!t.includes('(') && !isNamedColour(t)) continue;
    out.push({ from: m.index, to: m.index + t.length, colour: t });
  }
  return out;
}

/** True when line `n` of `doc` is an entry of a `palette` block (indented, below `palette` alone). */
export function isPaletteLine(doc: Text, n: number): boolean {
  if (!/^\s+\S/.test(doc.line(n).text)) return false;
  for (let i = n - 1; i >= 1 && i > n - 200; i--) {
    const t = doc.line(i).text;
    if (t.trim() === '') return false;
    if (!/^\s/.test(t)) return /^palette\s*(#.*)?$/.test(t.trimEnd());
  }
  return false;
}

/** The palette's colours by name, light values (what a swatch shows). */
function paletteColours(state: EditorState): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of state.field(resultField, false)?.palette ?? []) out.set(e.name, e.value);
  // An entry made of others (`color-mix(… var(--accent) …)`) is shown with them filled in.
  for (let pass = 0; pass < 3; pass++) {
    for (const [k, v] of out) out.set(k, v.replace(/var\(\s*--([a-z][a-z0-9-]*)\s*\)/g, (all, n: string) => (n !== k ? out.get(n) ?? all : all)));
  }
  return out;
}

/** The span after a palette entry's name: its value, `dark` and dark value (not a comment). */
function paletteSpan(text: string, entryAt: number): [number, number] | null {
  const m = /^(\s*)(\S+)(\s+)/.exec(text.slice(entryAt));
  if (!m) return null;
  const start = entryAt + m[0].length;
  const hash = /\s{2,}#\s|\s{2,}#$/.exec(text.slice(start));
  return [start, hash ? start + hash.index : text.length];
}

/** The spans of a rules-block line that hold CSS or colour hints (`{ ... }`, `style ...`, `colour C`). */
export function styleSpans(text: string, fullForm: boolean, paletteEntry = false): [number, number][] {
  const spans: [number, number][] = [];
  if (/^\s*#/.test(text)) return spans;
  if (paletteEntry) {
    const s = paletteSpan(text, 0);
    return s ? [s] : spans;
  }
  const palette = /^palette(\s+)\S/.exec(text);
  if (palette) {
    const s = paletteSpan(text, 'palette'.length);
    return s ? [s] : spans;
  }
  if (/^class\s/.test(text)) {
    const i = text.indexOf('{');
    if (i >= 0) {
      const j = text.indexOf('}', i);
      spans.push([i + 1, j < 0 ? text.length : j]);
    }
    return spans;
  }
  if (fullForm) {
    const m = /^(\s+)(style|editor)(\s+)(.*)$/.exec(text);
    if (m) {
      const start = (m[1] as string).length + (m[2] as string).length + (m[3] as string).length;
      if (m[2] === 'style') spans.push([start, text.length]);
      else {
        const c = /colou?r\s+([^,]+)/.exec(m[4] as string);
        if (c) spans.push([start + c.index, start + c.index + c[0].length]);
      }
    }
    return spans;
  }
  const arrow = arrowIndex(text);
  if (arrow < 0) return spans;
  let i = text.indexOf('{', arrow);
  while (i >= 0) {
    const j = text.indexOf('}', i);
    spans.push([i + 1, j < 0 ? text.length : j]);
    if (j < 0) break;
    i = text.indexOf('{', j);
  }
  return spans;
}

let probe: CanvasRenderingContext2D | null | undefined;

/** `colour` as `#rrggbb` for `<input type=color>`, via the browser's colour parser. */
export function toHex(colour: string): string {
  if (/^#[0-9a-f]{6}$/i.test(colour)) return colour.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(colour)) return `#${[...colour.slice(1)].map((c) => c + c).join('')}`.toLowerCase();
  if (probe === undefined) {
    try {
      probe = document.createElement('canvas').getContext('2d');
    } catch {
      probe = null;
    }
  }
  if (!probe) return '#000000';
  probe.fillStyle = '#000000';
  probe.fillStyle = colour;
  const v = String(probe.fillStyle);
  return /^#[0-9a-f]{6}$/i.test(v) ? v : '#000000';
}

/** Where a swatch's colour sits: in a rule's CSS, in a palette entry (its light or dark value). */
type SwatchPlace = 'css' | 'palette-light' | 'palette-dark';

class SwatchWidget extends WidgetType {
  constructor(
    readonly colour: string,
    readonly length: number,
    readonly place: SwatchPlace,
    /** For `var(--name)`: the palette name it stands for. */
    readonly name: string | null,
  ) {
    super();
  }
  override eq(other: SwatchWidget): boolean {
    return other.colour === this.colour && other.length === this.length && other.place === this.place && other.name === this.name;
  }
  toDOM(view: EditorView): HTMLElement {
    const doc = view.dom.ownerDocument;
    const s = doc.createElement('span');
    s.className = this.name ? 'self-swatch self-swatch-var' : 'self-swatch';
    s.style.setProperty('--self-swatch', this.colour);
    const own = this.name ? paletteValueSpan(view.state, this.name) !== null : false;
    s.title = this.name ? `${this.name}: ${this.colour} (${own ? 'click to change it everywhere' : 'from a rulebook: click to choose a colour for this rule'})` : `${this.colour} (click to choose a colour)`;
    s.setAttribute('aria-hidden', 'true');
    s.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.pick(view, s);
    });
    return s;
  }
  private pick(view: EditorView, dom: HTMLElement): void {
    const from = view.posAtDOM(dom);
    // What the popover edits: this token, or, for `var(--name)`, the palette entry's value when
    // the document defines it (so the colour changes everywhere it is used).
    let target = { from, to: from + this.length };
    let value = view.state.sliceDoc(target.from, target.to);
    if (this.name) {
      const def = paletteValueSpan(view.state, this.name);
      if (def) {
        target = def;
        value = view.state.sliceDoc(def.from, def.to);
      } else value = this.colour;
    }
    const entries = view.state.field(resultField, false)?.palette ?? [];
    const colours = paletteColours(view.state);
    // In a rule's CSS a palette colour is written as `var(--name)`; inside the palette, as itself.
    const swatches: PickerSwatch[] = entries
      .filter((e) => colours.has(e.name))
      .map((e) => ({ insert: this.place === 'css' ? `var(--${e.name})` : (colours.get(e.name) as string), colour: colours.get(e.name) as string, title: `${e.name} (${e.value}${e.dark ? `, ${e.dark} on dark pages` : ''})` }));
    let len = target.to - target.from;
    const write = (text: string): void => {
      view.dispatch({ changes: { from: target.from, to: target.from + len, insert: text }, userEvent: 'input.colour' });
      len = text.length;
    };
    const action = this.place === 'palette-light' ? darkAction(view, target.from, () => len) : undefined;
    openColourPicker(dom, { value, onPick: write, swatches, ...(action ? { action } : {}), onClose: () => view.focus() });
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

/** The text span of the document's own palette entry `name`'s light value, if it has one. */
function paletteValueSpan(state: EditorState, name: string): { from: number; to: number } | null {
  return paletteValueIn(state.doc, name);
}

/** Like `paletteValueSpan`, for a document's text (the inspector edits through it). */
export function paletteValueIn(doc: Text, name: string): { from: number; to: number } | null {
  const range = findRulesBlock(doc);
  if (!range) return null;
  const first = doc.lineAt(range.bodyFrom).number;
  const last = doc.lineAt(Math.max(range.bodyFrom, range.bodyTo - 1)).number;
  let found: { from: number; to: number } | null = null;
  for (let n = first; n <= last; n++) {
    const line = doc.line(n);
    const one = /^palette\s+/.exec(line.text);
    const entryAt = one ? one[0].length : isPaletteLine(doc, n) ? 0 : -1;
    if (entryAt < 0) continue;
    const m = /^\s*(\S+)\s+/.exec(line.text.slice(entryAt));
    if (!m || m[1] !== name) continue;
    const span = paletteSpan(line.text, entryAt);
    if (!span) continue;
    const body = line.text.slice(span[0], span[1]);
    const dark = /\s+dark(\s|$)/.exec(body);
    // The last definition wins, as in the engine.
    found = { from: line.from + span[0], to: line.from + span[0] + (dark ? dark.index : body.trimEnd().length) };
  }
  return found;
}

/** For a palette entry's light value: add (or redo) its shade for dark pages. */
function darkAction(view: EditorView, valueFrom: number, valueLen: () => number): { label: string; run: () => void } | undefined {
  const line = view.state.doc.lineAt(valueFrom);
  const rest = line.text.slice(valueFrom - line.from + valueLen());
  const dark = /^(\s+dark\s+)(\S+(?:\([^)]*\))?)/.exec(rest);
  const colour = view.state.sliceDoc(valueFrom, valueFrom + valueLen());
  return {
    label: dark ? 'Suggest the dark-page shade again' : 'Add a shade for dark pages',
    run: () => {
      const shade = suggestDark(view.state.sliceDoc(valueFrom, valueFrom + valueLen()) || colour);
      if (!shade) return;
      const at = valueFrom + valueLen();
      if (dark) view.dispatch({ changes: { from: at + (dark[1] as string).length, to: at + (dark[1] as string).length + (dark[2] as string).length, insert: shade }, userEvent: 'input.colour' });
      else view.dispatch({ changes: { from: at, insert: `  dark ${shade}` }, userEvent: 'input.colour' });
    },
  };
}

function buildSwatches(state: EditorState): DecorationSet {
  const range = rulesBlock(state);
  if (!range || range.bodyTo <= range.bodyFrom) return Decoration.none;
  const b = new RangeSetBuilder<Decoration>();
  const doc = state.doc;
  const palette = paletteColours(state);
  const first = doc.lineAt(range.bodyFrom).number;
  const last = doc.lineAt(Math.max(range.bodyFrom, range.bodyTo - 1)).number;
  for (let n = first; n <= last && n <= first + 2000; n++) {
    const line = doc.line(n);
    const entry = isPaletteLine(doc, n);
    const inPalette = entry || /^palette\s+\S/.test(line.text);
    for (const [a, z] of styleSpans(line.text, !entry && isFullFormLine(doc, n), entry)) {
      const text = line.text.slice(a, z);
      const darkAt = inPalette ? (/\sdark\s/.exec(` ${text}`)?.index ?? -1) : -1;
      for (const t of colourTokens(text, palette)) {
        const from = line.from + a + t.from;
        const place: SwatchPlace = !inPalette ? 'css' : darkAt >= 0 && t.from >= darkAt ? 'palette-dark' : 'palette-light';
        b.add(from, from, Decoration.widget({ widget: new SwatchWidget(t.colour, t.to - t.from, place, t.name ?? null), side: -1 }));
      }
    }
  }
  return b.finish();
}

/** Colour swatches in front of every colour in the rules block's styles and hints. */
export const colourSwatches = StateField.define<DecorationSet>({
  create: buildSwatches,
  update(deco, tr) {
    // A new result may bring new palette colours for the `var(--name)` swatches.
    const was = tr.startState.field(resultField, false)?.palette;
    const now = tr.state.field(resultField, false)?.palette;
    if (was !== now && JSON.stringify(was ?? []) !== JSON.stringify(now ?? [])) return buildSwatches(tr.state);
    if (!tr.docChanged) return deco;
    const before = rulesBlock(tr.startState);
    const after = rulesBlock(tr.state);
    let touched = !before !== !after;
    if (before && !touched) {
      tr.changes.iterChangedRanges((fromA) => {
        if (fromA <= before.to) touched = true;
      });
    }
    return touched ? buildSwatches(tr.state) : deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ------------------------------------------------------------------ error lens

class LensWidget extends WidgetType {
  constructor(
    readonly severity: string,
    readonly message: string,
    readonly more: number,
  ) {
    super();
  }
  override eq(other: LensWidget): boolean {
    return other.severity === this.severity && other.message === this.message && other.more === this.more;
  }
  toDOM(view: EditorView): HTMLElement {
    const s = view.dom.ownerDocument.createElement('span');
    s.className = `self-lens self-lens-${this.severity}`;
    s.textContent = this.more > 0 ? `${this.message}  (+${this.more})` : this.message;
    s.title = this.message;
    return s;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

const SEVERITY = { error: 0, warning: 1, info: 2 } as const;
const MAX_LENS = 400;

function buildLens(state: EditorState): DecorationSet {
  const result = getCore(state).result;
  if (!result) return Decoration.none;
  const doc = state.doc;
  const byLine = new Map<number, { severity: keyof typeof SEVERITY; message: string; count: number; pos: number }>();
  for (const d of result.diagnostics) {
    if (d.file !== null || d.from > doc.length || byLine.size > MAX_LENS) continue;
    const line = doc.lineAt(Math.max(0, d.from));
    const prev = byLine.get(line.number);
    if (!prev) byLine.set(line.number, { severity: d.severity, message: plainMessage(d.message), count: 1, pos: line.to });
    else {
      prev.count++;
      if (SEVERITY[d.severity] < SEVERITY[prev.severity]) {
        prev.severity = d.severity;
        prev.message = plainMessage(d.message);
      }
    }
  }
  const b = new RangeSetBuilder<Decoration>();
  for (const n of [...byLine.keys()].sort((x, y) => x - y)) {
    const v = byLine.get(n) as { severity: string; message: string; count: number; pos: number };
    b.add(v.pos, v.pos, Decoration.widget({ widget: new LensWidget(v.severity, v.message, v.count - 1), side: 1 }));
  }
  return b.finish();
}

/** Diagnostics as quiet text at the end of their line ("error lens"). */
export const errorLens = StateField.define<DecorationSet>({
  create: buildLens,
  update(deco, tr) {
    if (getCore(tr.state).generation !== getCore(tr.startState).generation) return buildLens(tr.state);
    return tr.docChanged ? deco.map(tr.changes) : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Rules-block assistance: hover cards, colour swatches, error lens (completion is in `selfscribeCompletion`). */
export function rulesAssist(opts: AssistOptions = {}): Extension {
  return [rulesHover(opts), colourSwatches, errorLens];
}
