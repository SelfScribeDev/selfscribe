// Pasting a web address (M7 "magic"): over selected words it makes a link, with the document's
// own link rule (any inline rule that makes an `a` from an `href` slot, so `[_](_)` in Markdown,
// `[url=_]_[/url]` in BBCode); a picture's address makes an image with the document's image
// rule, the selection (or the file's name) as its description. Nothing here knows Markdown.

import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import { type CompiledRule, type PatElem, compileRules, isActive } from './pattern.js';
import { formatsOf, formatTransaction } from './format.js';
import { inRulesBlock, rulesBlockText } from './rulesblock.js';
import { resultField } from './state.js';
import { inVerbatimBlock } from './lists.js';

/** A single web or mail address, nothing else (surrounding spaces aside). */
export function pastedUrl(text: string): string | null {
  const t = text.trim();
  if (t === '' || /\s/.test(t) || t.length > 2048) return null;
  return /^(https?:\/\/[^\s/?#]+[^\s]*|mailto:[^\s@]+@[^\s@]+)$/i.test(t) ? t : null;
}

/** Whether an address names a picture by its extension (`.png`, `.svg?raw=1`). */
export function isPictureUrl(url: string): boolean {
  return /\.(png|jpe?g|gif|webp|avif|svg|bmp)(?:[?#]|$)/i.test(url);
}

/** A description for a picture from its file name: `harbour-at-dawn.jpg` gives "harbour at dawn". */
export function nameFromUrl(url: string): string {
  const path = url.replace(/[?#].*$/, '');
  const file = decodeURIComponentSafe(path.slice(path.lastIndexOf('/') + 1));
  return file.replace(/\.[A-Za-z0-9]+$/, '').replace(/[-_]+/g, ' ').trim();
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** The document's image rule: an inline rule making an `img` whose `src` is a slot, with the slot of `alt` if it has one. */
export function imageRule(rules: readonly CompiledRule[]): { rule: CompiledRule; src: number; alt: number | null } | null {
  for (const r of rules) {
    if (r.rule.where !== 'inline' || r.rule.target !== 'img' || !isActive(r.rule)) continue;
    const slotOf = (name: string): number | null => {
      const v = r.rule.attrs.find(([n]) => n === name)?.[1];
      const m = v ? new RegExp(`^${r.slot.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}([1-9])$`).exec(v) : null;
      return m ? Number(m[1]) : null;
    };
    const src = slotOf('src');
    if (src !== null) return { rule: r, src, alt: slotOf('alt') };
  }
  return null;
}

/** A pattern's text with its slots filled (`values` by slot number; a missing one is empty). */
export function fillPattern(elems: readonly PatElem[], values: Record<number, string>): string {
  return elems.map((e) => (e.kind === 'lit' ? e.text : e.kind === 'slot' ? (values[e.n] ?? '') : '1')).join('');
}

/**
 * What pasting `text` should do, or null to paste it as it is: a link around the selection,
 * or an image. Only for a single address, in a single selection on one line, outside the
 * rules block and code.
 */
export function pasteUrlTransaction(state: EditorState, text: string): TransactionSpec | null {
  const url = pastedUrl(text);
  if (!url || state.selection.ranges.length !== 1 || state.readOnly) return null;
  const sel = state.selection.main;
  if (inRulesBlock(state, sel.from) || inVerbatimBlock(state, sel.from)) return null;
  if (state.doc.lineAt(sel.from).number !== state.doc.lineAt(sel.to).number) return null;
  const selected = state.sliceDoc(sel.from, sel.to);
  // Replacing an address with another is an ordinary paste.
  if (pastedUrl(selected)) return null;
  const result = state.field(resultField, false);
  if (!result) return null;
  if (isPictureUrl(url)) {
    const img = imageRule(compileRules(result.rules, rulesBlockText(state)));
    if (img) {
      const values: Record<number, string> = { [img.src]: url };
      if (img.alt !== null) values[img.alt] = selected.trim() || nameFromUrl(url);
      const insert = fillPattern(img.rule.pattern.open, values);
      return { changes: { from: sel.from, to: sel.to, insert }, selection: EditorSelection.cursor(sel.from + insert.length), userEvent: 'input.paste', scrollIntoView: true };
    }
  }
  if (sel.empty) return null;
  const link = formatsOf(state).find((f) => f.rule.target === 'a' && f.params.some((p) => p.attr === 'href'));
  const slot = link?.params.find((p) => p.attr === 'href')?.slot;
  if (!link || slot === undefined) return null;
  const spec = formatTransaction(state, link, { [slot]: url }, true);
  return { ...spec, userEvent: 'input.paste' };
}
