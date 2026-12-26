// "What made this" (06 §3, in the editor itself): when the caret is on text a rule made, a quiet
// chip at the end of the line names the rule and where it comes from ("Critical · // ! _ · from
// comments"); pointing at rule-made text shows the same chip as a hover card. A click on either
// hands the rule to the host, which opens a card with the rule and what to do with it.
//
// Markdown's own rules (headings, bold, lists) are what people already know: they get the hover
// card only, never the chip on the caret's line.

import type { Rule } from 'selfscribe';
import type { WorkerResult } from 'selfscribe/worker';
import { type EditorState, type Extension, Facet } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, type Tooltip, ViewPlugin, type ViewUpdate, WidgetType, hoverTooltip } from '@codemirror/view';
import { bodyTopicAt } from './assist.js';
import { inspectAt } from './inspect.js';
import { inRulesBlock } from './rulesblock.js';
import { getCore } from './state.js';

/** A rule-made node: the rule and the node's span (UTF-16). */
export interface MadeBy {
  rule: Rule;
  from: number;
  to: number;
}

/** What the host gets when a chip is clicked. */
export interface RuleOriginHit extends MadeBy {
  /** The position the chip was shown for (the caret, or the point under the pointer). */
  pos: number;
}

export interface RuleOriginOptions {
  /** Opens the host's card for the rule; `anchor` is the clicked chip's box. */
  onOpen: (view: EditorView, hit: RuleOriginHit, anchor: DOMRect) => void;
  /** The rule's name for people ("Critical", "Heading 2"); a plain default otherwise. */
  label?: (rule: Rule) => string;
}

/** True for the built-in Markdown rulebook's rules: hover card only, no chip on the caret's line. */
export function isQuietRule(rule: Pick<Rule, 'origin'>): boolean {
  return rule.origin.level === 'builtin' && rule.origin.file.replace(/\.self$/i, '') === 'markdown';
}

/**
 * The rule that made the text at `pos` and its node, or null when no rule did. The innermost
 * rule wins; with `quiet: false` Markdown's rules are passed over for the next one out (a bold
 * word inside a red comment line names the comment's rule).
 */
export function madeByAt(result: WorkerResult, pos: number, opts: { quiet?: boolean } = {}): MadeBy | null {
  const insp = inspectAt(result, pos);
  if (!insp) return null;
  const hit = opts.quiet === false ? insp.stack.find((n) => !isQuietRule(n.rule)) : insp.stack[0];
  return hit ? { rule: hit.rule, from: hit.from, to: hit.to } : null;
}

/** Where the rule comes from, in a word or two: "this document", "comments", "house", "base.self". */
export function ruleSourceName(rule: Pick<Rule, 'origin'>): string {
  const o = rule.origin;
  if (o.level === 'document') return 'this document';
  const file = o.file.startsWith('lib:') ? o.file.slice(4) : o.file;
  if (o.level === 'builtin' || o.file.startsWith('lib:')) return file.replace(/\.self$/i, '');
  return file.split('/').pop() ?? file;
}

/** `critical` -> "Critical": the rule's `as` name, first class or element, as a word. */
export function plainRuleName(rule: Pick<Rule, 'name' | 'classes' | 'target'>): string {
  const raw = (rule.name ?? rule.classes[0] ?? rule.target).replace(/[-_.]+/g, ' ').trim();
  return raw ? `${raw.charAt(0).toUpperCase()}${raw.slice(1)}` : rule.target;
}

/** A pattern short enough for a chip. */
export function shortPattern(pattern: string, max = 24): string {
  // As it is typed: `\ ` is a space and `\*` a star, which only a rule has to escape.
  const p = pattern.trim().replace(/\\([^\w\\]|_)/g, '$1').replace(/\s+/g, ' ');
  return p.length > max ? `${p.slice(0, max - 1)}…` : p;
}

const optionsFacet = Facet.define<RuleOriginOptions, RuleOriginOptions | null>({ combine: (v) => v[v.length - 1] ?? null });

/** The chip's DOM: name, pattern, source; a click opens the host's card. */
function chipDom(view: EditorView, hit: RuleOriginHit, hover: boolean): HTMLElement {
  const opts = view.state.facet(optionsFacet);
  const doc = view.dom.ownerDocument;
  const name = opts?.label?.(hit.rule) ?? plainRuleName(hit.rule);
  const source = ruleSourceName(hit.rule);
  const el = doc.createElement('button');
  el.type = 'button';
  el.className = hover ? 'self-origin-chip self-origin-hover' : 'self-origin-chip';
  el.dataset.testid = hover ? 'rule-origin-hover' : 'rule-origin-chip';
  el.dataset.ruleId = String(hit.rule.id);
  el.title = 'See the rule that makes this, and change it';
  el.setAttribute('aria-label', `${name}, made by a rule from ${source}. Show the rule.`);
  const part = (cls: string, text: string, tag = 'span'): HTMLElement => {
    const s = doc.createElement(tag);
    s.className = cls;
    s.textContent = text;
    return s;
  };
  const dot = (): HTMLElement => {
    const s = part('self-origin-dot', '·');
    s.setAttribute('aria-hidden', 'true');
    return s;
  };
  el.append(part('self-origin-name', name), dot(), part('self-origin-pattern', shortPattern(hit.rule.pattern), 'code'), dot(), part('self-origin-from', `from ${source}`));
  // The caret stays where it is: the chip is not text.
  el.addEventListener('mousedown', (e) => e.preventDefault());
  el.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    view.state.facet(optionsFacet)?.onOpen(view, hit, el.getBoundingClientRect());
  });
  return el;
}

class OriginChip extends WidgetType {
  constructor(readonly hit: RuleOriginHit) {
    super();
  }

  override eq(other: OriginChip): boolean {
    return other.hit.rule.id === this.hit.rule.id && other.hit.from === this.hit.from && other.hit.to === this.hit.to && other.hit.pos === this.hit.pos;
  }

  toDOM(view: EditorView): HTMLElement {
    return chipDom(view, this.hit, false);
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/**
 * The chip for the caret, or null: an empty selection on text a rule made (not Markdown's),
 * outside the rules block, with a result for the current text.
 */
export function caretOrigin(state: EditorState): RuleOriginHit | null {
  const sel = state.selection.main;
  if (!sel.empty || state.selection.ranges.length > 1) return null;
  const pos = sel.head;
  if (inRulesBlock(state, pos)) return null;
  const core = getCore(state);
  // Spans are those of the text the result was made for: wait for the next one after an edit.
  if (!core.result || core.dirty.length > 0) return null;
  const hit = madeByAt(core.result, pos, { quiet: false });
  return hit ? { ...hit, pos } : null;
}

function chipDecos(state: EditorState): DecorationSet {
  const hit = caretOrigin(state);
  if (!hit) return Decoration.none;
  const line = state.doc.lineAt(hit.pos);
  return Decoration.set([Decoration.widget({ widget: new OriginChip(hit), side: 1 }).range(line.to)]);
}

const chipPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    generation: number;
    constructor(view: EditorView) {
      this.decorations = chipDecos(view.state);
      this.generation = getCore(view.state).generation;
    }
    update(u: ViewUpdate): void {
      const generation = getCore(u.state).generation;
      if (u.docChanged || u.selectionSet || generation !== this.generation || u.startState.facet(optionsFacet) !== u.state.facet(optionsFacet)) {
        this.generation = generation;
        this.decorations = chipDecos(u.state);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

const originHover = hoverTooltip(
  (view, pos): Tooltip | null => {
    const state = view.state;
    if (inRulesBlock(state, pos)) return null;
    const core = getCore(state);
    if (!core.result || core.dirty.length > 0) return null;
    const hit = madeByAt(core.result, pos, { quiet: true });
    if (!hit) return null;
    // Markdown's blocks (code, tables, diagrams) are pointed at to be used, not explained.
    if (isQuietRule(hit.rule) && hit.rule.where === 'block') return null;
    // A rule's own syntax (`#`, `view:`) has its dictionary card already.
    if (bodyTopicAt(state, pos)) return null;
    // The caret's line shows this rule's chip already.
    const chip = caretOrigin(state);
    if (chip && chip.rule.id === hit.rule.id && chip.from === hit.from && chip.to === hit.to) return null;
    const line = state.doc.lineAt(pos);
    // Drawn on the line itself, just past its end: above the text it covered the line before,
    // below it the line after. The hover range runs to the line's end, so the pointer can go
    // from the text to the card without it closing.
    // Anchored where the pointer is: the line's start can be a mark Hybrid hides (`// ? `),
    // which has no place on screen, and a tooltip there is never shown.
    const from = Math.max(hit.from, line.from, Math.min(pos, line.to));
    return {
      pos: from,
      end: line.to,
      above: true,
      create: (v) => {
        const dom = v.dom.ownerDocument.createElement('div');
        dom.className = 'self-origin-card';
        dom.appendChild(chipDom(v, { ...hit, pos }, true));
        return {
          dom,
          // Placed above the text, then moved (in the editor's own measure step, where layout
          // may be read) across to the line's end and down onto the line itself, so it covers
          // neither the line before nor the text it explains.
          mount: (view: EditorView) =>
            view.requestMeasure({
              read: (rv) => {
                const a = rv.coordsAtPos(from);
                if (!a) return null;
                // Where the drawn text stops: Hybrid draws a rule's line as its own element,
                // whose box spans the editor, so the text's own boxes are measured.
                const mid = (a.top + a.bottom) / 2;
                const lineEl =
                  [...rv.contentDOM.children].find((el) => {
                    const r = el.getBoundingClientRect();
                    return r.top <= mid && mid <= r.bottom;
                  }) ?? null;
                let right = a.right;
                if (lineEl) {
                  // Text only: a range over the element would include its full-width box.
                  const doc = lineEl.ownerDocument;
                  const walk = doc.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
                  const range = doc.createRange();
                  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
                    if (!t.textContent?.trim()) continue;
                    range.selectNodeContents(t);
                    for (const r of range.getClientRects()) if (r.width > 0 && r.bottom > a.top && r.top < a.bottom) right = Math.max(right, r.right);
                  }
                }
                const h = dom.offsetHeight || 28;
                return { x: Math.max(0, right - a.left) + 12, y: h + (a.bottom - a.top - h) / 2 };
              },
              write: (m) => {
                // CodeMirror wraps hover cards in one box with its own background: move that.
                const box = dom.parentElement?.classList.contains('cm-tooltip-hover') ? dom.parentElement : dom;
                if (m) box.style.transform = `translate(${Math.round(m.x)}px, ${Math.round(m.y)}px)`;
              },
            }),
        };
      },
    };
  },
  { hoverTime: 500 },
);

const originTheme = EditorView.baseTheme({
  '.self-origin-chip': {
    display: 'inline-flex',
    alignItems: 'baseline',
    gap: '5px',
    maxWidth: '100%',
    margin: '0 0 0 12px',
    padding: '0 8px',
    border: '1px solid var(--ui-border, rgba(127,127,127,.3))',
    borderRadius: '999px',
    background: 'var(--ui-bg-sunken, rgba(127,127,127,.08))',
    color: 'var(--ui-fg-muted, inherit)',
    fontFamily: 'var(--font-ui, system-ui, sans-serif)',
    fontSize: '11.5px',
    fontWeight: '400',
    fontStyle: 'normal',
    lineHeight: '1.6',
    textDecoration: 'none',
    whiteSpace: 'nowrap',
    verticalAlign: 'baseline',
    cursor: 'pointer',
    userSelect: 'none',
    opacity: '0.75',
  },
  '.self-origin-chip:hover, .self-origin-chip:focus-visible': {
    opacity: '1',
    color: 'var(--ui-fg, inherit)',
    borderColor: 'var(--ui-accent, currentColor)',
  },
  '.self-origin-chip:focus-visible': { outline: '2px solid var(--ui-accent, currentColor)', outlineOffset: '1px' },
  '.self-origin-name': { fontWeight: '600', color: 'var(--ui-fg, inherit)' },
  '.self-origin-pattern': { fontFamily: 'var(--font-mono, ui-monospace, monospace)', fontSize: '0.95em', background: 'none', padding: '0' },
  '.self-origin-dot': { opacity: '0.6' },
  '.self-origin-card': { padding: '4px' },
  '.self-origin-card .self-origin-chip': { margin: '0', opacity: '1' },
});

/** The chip on the caret's line and the hover card for rule-made text. */
export function ruleOrigin(options: RuleOriginOptions): Extension {
  return [optionsFacet.of(options), chipPlugin, originHover, originTheme];
}
