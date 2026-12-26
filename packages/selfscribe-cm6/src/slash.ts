// The slash menu (UX v2): `/` at the start of an empty body line lists the document's line and
// block rules, each with a preview rendered by the engine, and inserts the chosen rule's
// skeleton (a line prefix, or opener + empty body + closer) with the caret where the text
// goes. It is a completion source for @codemirror/autocomplete, which gives fuzzy filtering,
// keyboard navigation and Escape for free.

import { type Completion, type CompletionContext, type CompletionResult, pickedCompletion, startCompletion } from '@codemirror/autocomplete';
import { EditorSelection, type EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { Rule } from 'selfscribe';
import type { WorkerResult } from 'selfscribe/worker';
import { describeTarget, ruleColour } from './format.js';
import { inVerbatimBlock } from './lists.js';
import { type CompiledRule, type PatElem, cachedByRules, compileRules, contentSlots } from './pattern.js';
import { inRulesBlock, rulesBlockText } from './rulesblock.js';
import { resultField } from './state.js';

/** One entry of the slash menu. */
export interface SlashItem {
  /** Rule id. */
  id: number;
  rule: Rule;
  kind: 'line' | 'block';
  label: string;
  /** A short glyph for the tile (`#`, `1.`, `>`, a fence). */
  glyph: string;
  /** Text that replaces the `/query`; `caret` is the offset of the caret in it. */
  text: string;
  caret: number;
  /** Source of a rendered sample (same rules). */
  sample: string;
  colour: string | null;
  /** Group heading in the menu. */
  section: string;
}

const HEADINGS = /^h([1-6])$/;

function lineLabel(rule: Rule): { label: string; section: string } {
  const t = rule.target;
  const h = HEADINGS.exec(t);
  const custom = rule.classes.length > 0 || rule.name !== null || rule.style !== null;
  const group = rule.modifiers.group?.split('.')[0] ?? null;
  if (h && !custom) return { label: `Heading ${h[1]}`, section: 'Headings' };
  if (t === 'li') {
    const input = rule.modifiers.input;
    if (input?.kind === 'checkbox') return { label: input.checked ? 'Done task' : 'Task', section: 'Lists' };
    if (!custom) return { label: group === 'ol' ? 'Numbered list' : group === 'ul' ? 'Bulleted list' : 'List item', section: 'Lists' };
  }
  if (t === 'tr' || rule.modifiers.split) return { label: 'Table row', section: 'Blocks' };
  if (t === 'hr') return { label: 'Divider', section: 'Blocks' };
  if (group === 'blockquote' && !custom) return { label: 'Quote', section: 'Text' };
  if (t === 'label' && rule.modifiers.input) {
    const k = rule.modifiers.input.kind;
    return { label: k === 'text' ? 'Text field' : k === 'radio' ? 'Radio button' : 'Checkbox', section: 'Form' };
  }
  const d = describeTarget(rule);
  return { label: d.label, section: custom ? 'Styles' : 'Text' };
}

const BLOCK_LABELS: Record<string, string> = {
  code: 'Code block',
  pre: 'Preformatted',
  blockquote: 'Quote block',
  details: 'Details',
  ul: 'List block',
  ol: 'Numbered block',
  mermaid: 'Diagram',
  math: 'Math block',
  csv: 'CSV table',
  tsv: 'TSV table',
  hidden: 'Hidden comment',
  div: 'Box',
  aside: 'Aside',
  figure: 'Figure',
  table: 'Table',
};

function blockLabel(rule: Rule): string {
  const custom = rule.classes.length > 0 || rule.name !== null || rule.style !== null;
  if (custom) return describeTarget(rule).label;
  const base = BLOCK_LABELS[rule.target] ?? describeTarget(rule).label;
  const attrs = rule.attrs.map(([n]) => n);
  if (rule.target === 'blockquote' && attrs.includes('cite')) return 'Quote with source';
  if (rule.target === 'details' && attrs.includes('summary')) return 'Details with summary';
  return base;
}

function sampleText(rule: Rule, label: string): string {
  const t = rule.target;
  if (HEADINGS.test(t)) return label;
  if (t === 'li') return rule.modifiers.input ? 'Something to do' : 'List item';
  if (t === 'hr') return '';
  if (rule.modifiers.group === 'blockquote' || t === 'blockquote') return 'A quoted line';
  return label === describeTarget(rule).label && rule.classes.length === 0 ? 'Some text' : label;
}

function blockBody(rule: Rule): string {
  switch (rule.target) {
    case 'code':
    case 'pre':
    case 'samp':
      return 'let x = 1;';
    case 'mermaid':
      return 'graph LR\n  A --> B';
    case 'math':
      return 'e^{i\\pi} + 1 = 0';
    case 'csv':
      return 'name,qty\npears,3';
    case 'tsv':
      return 'name\tqty\npears\t3';
    case 'hidden':
      return 'a note to self';
    default:
      return 'Some text';
  }
}

function slotValue(r: CompiledRule, n: number): string {
  const attr = r.rule.attrs.find(([, v]) => v === `${r.slot}${n}` || v.includes(`${r.slot}${n}`));
  switch (attr?.[0]) {
    case 'lang':
      return 'js';
    case 'summary':
      return 'Summary';
    case 'cite':
      return 'Someone';
    case 'href':
    case 'src':
      return 'https://example.com';
    case undefined:
      return '';
    default:
      return 'x';
  }
}

function glyphOf(elems: PatElem[]): string {
  let g = '';
  for (const e of elems) {
    if (e.kind === 'lit') g += e.text;
    else if (e.kind === 'digits') g += '1';
    else break;
  }
  g = g.trim();
  // A mark that is a word (`view:`, `kicker`) does not fit a tile: its first letter does.
  if (/^\p{L}{4,}/u.test(g)) return [...g][0] as string;
  if ([...g].length > 4) g = g.replace(/\s+/g, '');
  return [...g].length > 4 ? [...g].slice(0, 4).join('') : g;
}

function build(elems: PatElem[], fill: (n: number, content: boolean) => string, content: number | undefined): { text: string; caret: number } {
  let text = '';
  let caret = -1;
  for (const e of elems) {
    if (e.kind === 'lit') text += e.text;
    else if (e.kind === 'digits') text += '1';
    else {
      if (caret < 0 && (content === undefined || e.n === content)) caret = text.length;
      text += fill(e.n, e.n === content);
    }
  }
  return { text, caret: caret < 0 ? text.length : caret };
}

/** The slash-menu item of a compiled line or block rule, or null when it has none. */
export function slashItemOf(r: CompiledRule): SlashItem | null {
  const rule = r.rule;
  if (rule.where === 'line') {
    if (rule.target === 'hidden') return null;
    const elems = r.pattern.open;
    if (!elems.some((e) => e.kind === 'lit' && e.text.trim() !== '')) return null; // catch-all `_`
    const { label, section } = lineLabel(rule);
    const content = contentSlots(r)[0];
    const skeleton = build(elems, () => '', content);
    const sampleContent = rule.modifiers.split ? `A ${rule.modifiers.split.sep} B` : sampleText(rule, label);
    const sample = build(elems, (n, isContent) => (isContent ? sampleContent : slotValue(r, n)), content).text;
    const input = rule.modifiers.input;
    const glyph = input
      ? input.kind === 'checkbox'
        ? input.checked
          ? '☑'
          : '☐'
        : input.kind === 'radio'
          ? '◯'
          : '▭'
      : HEADINGS.test(rule.target) && /^#+$/.test(glyphOf(elems))
        ? `H${rule.target.slice(1)}`
        : glyphOf(elems) || '¶';
    return { id: rule.id, rule, kind: 'line', label, glyph, ...skeleton, sample, colour: ruleColour(rule), section };
  }
  if (rule.where === 'block' && r.pattern.close) {
    const open = build(r.pattern.open, () => '', undefined).text.trimEnd();
    const close = build(r.pattern.close, () => '', undefined).text;
    const sampleOpen = build(r.pattern.open, (n) => slotValue(r, n), undefined).text.trimEnd();
    const label = blockLabel(rule);
    return {
      id: rule.id,
      rule,
      kind: 'block',
      label,
      glyph: glyphOf(r.pattern.open) || '…',
      text: `${open}\n\n${close}`,
      caret: open.length + 1,
      sample: `${sampleOpen}\n${blockBody(rule)}\n${close}`,
      colour: ruleColour(rule),
      section: rule.target === 'hidden' ? 'Other' : 'Blocks',
    };
  }
  return null;
}

const SECTIONS = ['Text', 'Headings', 'Lists', 'Blocks', 'Styles', 'Form', 'Other'];

/**
 * The slash-menu items of a rule table: line and block rules of the default scope, one per
 * label (of `- _`, `* _` and `+ _` the first), in section order then rule order.
 */
export function slashItems(rules: readonly Rule[], source?: string): SlashItem[] {
  // A copy, so a caller may sort or filter its list in place.
  return slashItemsCache(rules, source).slice();
}

const slashItemsCache = cachedByRules(computeSlashItems);

function computeSlashItems(rules: readonly Rule[], source?: string): SlashItem[] {
  const compiled = compileRules(rules, source).filter((r) => r.rule.where === 'line' || r.rule.where === 'block');
  compiled.sort((a, b) => a.rule.id - b.rule.id);
  const seen = new Set<string>();
  const out: SlashItem[] = [];
  for (const r of compiled) {
    const item = slashItemOf(r);
    if (!item) continue;
    const key = `${item.kind}|${item.label}|${item.rule.style?.class ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  const rank = (s: string) => {
    const i = SECTIONS.indexOf(s);
    return i < 0 ? SECTIONS.length : i;
  };
  out.sort((a, b) => rank(a.section) - rank(b.section) || a.id - b.id);
  return out;
}

/** The text before the caret that opens the menu: optional indentation, `/`, a filter word. */
const TRIGGER = /^([ \t]*)\/([\p{L}\p{N}-]*)$/u;

/** Where the slash menu applies at `pos`: the `/` position and the filter text, or null. */
export function slashContext(state: EditorState, pos: number): { slash: number; query: string } | null {
  const line = state.doc.lineAt(pos);
  if (line.to !== pos && state.sliceDoc(pos, line.to).trim() !== '') return null;
  const m = TRIGGER.exec(state.sliceDoc(line.from, pos));
  if (!m) return null;
  if (inRulesBlock(state, pos) || inVerbatimBlock(state, pos)) return null;
  return { slash: line.from + (m[1] as string).length, query: m[2] as string };
}

/** Renders sample sources; normally the editor's own parse function (same path and imports). */
export type SampleRenderer = (source: string) => Promise<WorkerResult>;

interface Previews {
  css: string;
  html: Map<number, string>;
}

const SEPARATOR = 'self-slash-sample-separator';

/** One sample document for all items (the rules block, then each sample between separators). */
export function sampleDocument(rulesText: string, items: readonly SlashItem[]): { source: string; ranges: Map<number, [number, number]> } {
  let source = rulesText ? `${rulesText}\n` : '';
  const ranges = new Map<number, [number, number]>();
  for (const item of items) {
    source += `\n${SEPARATOR}\n\n`;
    const from = source.length;
    source += `${item.sample}\n`;
    ranges.set(item.id, [from, source.length]);
  }
  return { source, ranges };
}

const previewCache = new Map<string, Promise<Previews>>();

function previews(render: SampleRenderer, rulesText: string, items: readonly SlashItem[]): Promise<Previews> {
  const key = `${rulesText} ${items.map((i) => i.id).join(',')}`;
  let hit = previewCache.get(key);
  if (!hit) {
    const { source, ranges } = sampleDocument(rulesText, items);
    hit = render(source).then((result) => {
      const html = new Map<number, string>();
      for (const [id, [a, b]] of ranges) {
        html.set(
          id,
          result.blocks
            .filter((blk) => blk.from >= a && blk.from < b)
            .map((blk) => blk.html)
            .join(''),
        );
      }
      return { css: result.css, html };
    });
    hit.catch(() => previewCache.delete(key));
    if (previewCache.size > 8) previewCache.delete(previewCache.keys().next().value as string);
    previewCache.set(key, hit);
  }
  return hit;
}

/** A completion carrying its slash item (the tile renderer reads it). */
export interface SlashCompletion extends Completion {
  slash: SlashItem;
}

/**
 * A slash-menu entry the host adds that is not a rule (`/emoji` opens the emoji picker, D92).
 * `run` gets the range of the `/query` to replace.
 */
export interface HostSlashCommand {
  label: string;
  /** A short glyph for the tile. */
  glyph: string;
  detail?: string;
  /** The menu section (default "Insert"), e.g. "Snippets". */
  section?: string;
  run(view: EditorView, from: number, to: number): void;
}

function infoFor(item: SlashItem, render: SampleRenderer | undefined, rulesText: string, items: readonly SlashItem[]) {
  return async (): Promise<Node> => {
    const doc = document;
    const box = doc.createElement('div');
    box.className = 'self-slash-info';
    const preview = doc.createElement('div');
    preview.className = 'self-slash-preview self-hybrid-block';
    box.appendChild(preview);
    const meta = doc.createElement('div');
    meta.className = 'self-slash-meta';
    const code = doc.createElement('code');
    code.textContent = `${item.rule.where}  ${item.rule.pattern}  -> ${item.rule.target}${item.rule.classes.map((c) => `.${c}`).join('')}`;
    meta.appendChild(code);
    box.appendChild(meta);
    if (!render) {
      preview.textContent = item.sample;
      return box;
    }
    try {
      const p = await previews(render, rulesText, items);
      const style = doc.createElement('style');
      style.textContent = p.css;
      box.appendChild(style);
      const html = p.html.get(item.id) ?? '';
      if (html) preview.innerHTML = html;
      else preview.textContent = item.rule.target === 'hidden' ? '(renders nothing)' : item.sample;
      preview.addEventListener('click', (e) => e.preventDefault());
    } catch {
      preview.textContent = item.sample;
    }
    return box;
  };
}

/** Inserts `item` in place of the `/query` at [slash, to). */
export function insertSlashItem(view: EditorView, item: SlashItem, slash: number, to: number, completion?: Completion): void {
  const line = view.state.doc.lineAt(slash);
  const indent = view.state.sliceDoc(line.from, slash);
  const text = item.kind === 'block' ? item.text.split('\n').join(`\n${indent}`) : item.text;
  const caret = item.kind === 'block' ? item.caret + indent.length : item.caret;
  view.dispatch({
    changes: { from: slash, to, insert: text },
    selection: EditorSelection.cursor(slash + caret),
    userEvent: 'input.complete',
    scrollIntoView: true,
    ...(completion ? { annotations: pickedCompletion.of(completion) } : {}),
  });
}

/** Whether a line or block rule of the document starts its pattern with `/`. */
export function ownsSlash(rules: readonly { where: string; pattern: string }[]): boolean {
  return rules.some((r) => (r.where === 'line' || r.where === 'block') && r.pattern.trimStart().startsWith('/'));
}

/** The slash-menu completion source. */
export function slashSource(render?: SampleRenderer, host: readonly HostSlashCommand[] | (() => readonly HostSlashCommand[]) = []) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const at = slashContext(ctx.state, ctx.pos);
    if (!at) return null;
    // A function: the host's list as it is now (snippets change while the editor is open).
    const commands = typeof host === 'function' ? host() : host;
    const result = ctx.state.field(resultField, false);
    if (!result) return null;
    // A document whose own line rules start with `/` (`line /_ -> p.cmd`) writes lines that
    // start with a slash: the menu must not take their Enter. It opens there only when asked
    // for (Ctrl+Space), never by itself.
    if (!ctx.explicit && ownsSlash(result.rules)) return null;
    const rulesText = rulesBlockText(ctx.state);
    const items = slashItems(result.rules, rulesText);
    if (items.length === 0 && commands.length === 0) return null;
    const options: SlashCompletion[] = items.map((item, i) => ({
      label: item.label,
      detail: item.kind === 'block' ? item.text.split('\n')[0] : item.text.trim() || item.rule.pattern,
      type: 'self-slash',
      section: { name: item.section, rank: SECTIONS.indexOf(item.section) },
      boost: -i / 1000,
      slash: item,
      info: infoFor(item, render, rulesText, items),
      apply: (view: EditorView, completion: Completion, _from: number, to: number) => insertSlashItem(view, item, at.slash, to, completion),
    }));
    // Your own snippets come first once what is typed starts one's name (/mee finds yours before a
    // built-in near-match); a bare slash opens on the document's own rules.
    const typed = ctx.state.sliceDoc(at.slash + 1, ctx.pos).toLowerCase();
    const named = typed !== '' && commands.some((c) => c.section === 'Snippets' && c.label.toLowerCase().startsWith(typed));
    const extra: Completion[] = commands.map((c) => ({
      label: c.label,
      detail: c.detail ?? '',
      type: 'self-slash',
      section: { name: c.section ?? 'Insert', rank: c.section === 'Snippets' && named ? -1 : SECTIONS.length + (c.section === 'Snippets' ? 1 : 0) },
      glyph: c.glyph,
      apply: (view: EditorView, _completion: Completion, _from: number, to: number) => c.run(view, at.slash, to),
    }));
    (options as Completion[]).push(...extra);
    // With snippets the order depends on what is typed, so the list is asked for again each key.
    return { from: at.slash + 1, options, ...(commands.length === 0 ? { validFor: /^[\p{L}\p{N}-]*$/u } : {}), filter: true };
  };
}

/**
 * Opens the slash menu at the caret (the `edit.slash` command): types `/` on the caret's line
 * when it is empty, else on a new line below it, and starts completion.
 */
export function openSlashMenu(view: EditorView): boolean {
  const state = view.state;
  if (state.readOnly) return false;
  const head = state.selection.main.head;
  if (inRulesBlock(state, head)) return false;
  const line = state.doc.lineAt(head);
  if (line.text.trim() === '') {
    view.dispatch({ changes: { from: line.to, insert: '/' }, selection: EditorSelection.cursor(line.to + 1), userEvent: 'input.type' });
  } else {
    view.dispatch({ changes: { from: line.to, insert: '\n/' }, selection: EditorSelection.cursor(line.to + 2), userEvent: 'input.type', scrollIntoView: true });
  }
  startCompletion(view);
  return true;
}
