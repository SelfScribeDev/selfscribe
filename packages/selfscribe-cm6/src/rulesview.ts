// How the rules block presents itself in the editor (v1.4 P, a preference): `shown` as text,
// `collapsed` folded when a document opens, `hidden` as a slim chip in hybrid mode, `auto` as a
// chip in every mode. A chip stands in for the block while the selection is outside it; a click
// on it (or moving the caret into the block) shows the text again. Documents keep `set rules
// hide` (D4) on top of this.

import { Compartment, type EditorState, type Extension, Facet, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, WidgetType } from '@codemirror/view';
import { foldEffect, foldedRanges } from '@codemirror/language';
import { modeFacet } from './hybrid.js';
import { rulesBlockField, type RulesRange } from './rulesblock.js';

export type RulesBehaviour = 'shown' | 'collapsed' | 'hidden' | 'auto';

export const rulesBehaviourFacet = Facet.define<RulesBehaviour, RulesBehaviour>({ combine: (v) => v[v.length - 1] ?? 'shown' });

/**
 * What the chip's `use …` part and its "All rules" link do: the host lists every rule in effect.
 * Without it the whole chip only shows the rules block.
 */
export const rulesChipOpen = Facet.define<(view: EditorView, anchor: DOMRect) => void, ((view: EditorView, anchor: DOMRect) => void) | null>({
  combine: (v) => v[v.length - 1] ?? null,
});
export const rulesBehaviourCompartment = new Compartment();

/** Set once a tab's rules block has been folded for `collapsed`, so a tab switch keeps the user's choice. */
const markCollapsed = StateEffect.define<boolean>();
const collapsedOnce = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) => tr.effects.reduce((acc, e) => (e.is(markCollapsed) ? e.value : acc), v),
});

/** What the chip says: the imported rulebooks and how many rules the block adds. */
export function rulesSummary(state: EditorState, r: RulesRange): { uses: string[]; rules: number; lines: number } {
  const uses: string[] = [];
  let rules = 0;
  const doc = state.doc;
  const first = doc.lineAt(r.from).number;
  const last = doc.lineAt(r.to).number;
  for (let n = first + 1; n < last; n++) {
    const text = doc.line(n).text;
    const use = /^\s*use\s+(\S+)/.exec(text);
    if (use?.[1]) uses.push(use[1]);
    else if (/^\s*(inline|line|block|word|rule)\b/.test(text)) rules++;
  }
  return { uses, rules, lines: Math.max(0, last - first - 1) };
}

class RulesChip extends WidgetType {
  constructor(
    readonly label: string,
    readonly detail: string,
  ) {
    super();
  }

  override eq(other: RulesChip): boolean {
    return other.label === this.label && other.detail === this.detail;
  }

  toDOM(view: EditorView): HTMLElement {
    const doc = view.dom.ownerDocument;
    const el = doc.createElement('div');
    el.className = 'self-rules-chip';
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `Rules block: ${this.label}. Click to show it.`);
    el.title = 'Show the rules block';
    const name = doc.createElement('span');
    name.className = 'self-rules-chip-name';
    name.textContent = 'Rules';
    const label = doc.createElement('span');
    label.className = 'self-rules-chip-label';
    label.textContent = this.label;
    const detail = doc.createElement('span');
    detail.className = 'self-rules-chip-detail';
    detail.textContent = this.detail;
    el.append(name, label, detail);
    // The widget's own box carries the spacing as padding: CodeMirror measures a block widget
    // without its margins, and a margin here put every click below it one line off.
    const row = doc.createElement('div');
    row.className = 'self-rules-chip-row';
    row.append(el);
    // With a host that lists the rules: `use comments` and "All rules" list every rule in effect;
    // the rest of the chip still shows the block's text.
    const list = view.state.facet(rulesChipOpen);
    if (list) {
      label.classList.add('self-rules-chip-link');
      label.title = 'List every rule in effect';
      const all = doc.createElement('span');
      all.className = 'self-rules-chip-all self-rules-chip-link';
      all.dataset.testid = 'rules-chip-all';
      all.textContent = 'All rules';
      all.title = 'List every rule in effect';
      el.append(all);
      for (const target of [label, all]) {
        target.addEventListener('mousedown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          view.state.facet(rulesChipOpen)?.(view, el.getBoundingClientRect());
        });
      }
    }
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = view.state.field(rulesBlockField, false);
      if (!r) return;
      view.dispatch({ selection: { anchor: Math.min(r.bodyFrom, r.to) }, scrollIntoView: true });
      view.focus();
    });
    return row;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/** True when the chip stands in for the rules block of `state`. */
export function rulesChipShown(state: EditorState): boolean {
  const behaviour = state.facet(rulesBehaviourFacet);
  if (behaviour !== 'auto' && !(behaviour === 'hidden' && state.facet(modeFacet) === 'hybrid')) return false;
  const r = state.field(rulesBlockField, false);
  if (!r) return false;
  for (const s of state.selection.ranges) {
    // A caret parked at the very start of the document (where every document opens) does
    // not count as being in the block.
    if (s.empty && s.head === r.from) continue;
    if (s.from <= r.to && s.to >= r.from) return false;
  }
  return true;
}

function chipDecos(state: EditorState): DecorationSet {
  if (!rulesChipShown(state)) return Decoration.none;
  const r = state.field(rulesBlockField, false) as RulesRange;
  const s = rulesSummary(state, r);
  const label = s.uses.length > 0 ? `use ${s.uses.join(', ')}` : 'own rules';
  const detail = [s.rules > 0 ? `${s.rules} rule${s.rules === 1 ? '' : 's'}` : '', `${s.lines} line${s.lines === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
  return Decoration.set([Decoration.replace({ widget: new RulesChip(label, detail), block: true }).range(r.from, r.to)]);
}

const chipField = StateField.define<DecorationSet>({
  create: chipDecos,
  update(deco, tr) {
    const relevant =
      tr.docChanged ||
      tr.selection !== undefined ||
      tr.reconfigured ||
      tr.state.field(rulesBlockField, false) !== tr.startState.field(rulesBlockField, false);
    return relevant ? chipDecos(tr.state) : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** `collapsed`: fold the block once per tab, when it first exists. */
const collapser = ViewPlugin.define((view) => {
  let queued = false;
  let live = true;
  const check = (): void => {
    const state = view.state;
    if (queued || state.facet(rulesBehaviourFacet) !== 'collapsed' || state.field(collapsedOnce, false) !== false) return;
    const r = state.field(rulesBlockField, false);
    if (!r) return;
    const from = state.doc.lineAt(r.from).to;
    if (r.to <= from) return;
    queued = true;
    // Not inside an update, and never as a microtask chain: on the next macrotask.
    setTimeout(() => {
      queued = false;
      if (!live) return;
      let already = false;
      foldedRanges(view.state).between(from, r.to, (a, b) => {
        if (a === from && b === r.to) already = true;
      });
      view.dispatch({ effects: already ? [markCollapsed.of(true)] : [foldEffect.of({ from, to: r.to }), markCollapsed.of(true)] });
    }, 0);
  };
  check();
  return {
    update: () => check(),
    destroy() {
      live = false;
    },
  };
});

const chipTheme = EditorView.baseTheme({
  '.self-rules-chip-row': { padding: '4px 0 8px' },
  // A quiet bar, not a badge: the word "Rules" in the ink, the block's text, how long it is.
  '.self-rules-chip': {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    width: 'fit-content',
    maxWidth: '100%',
    height: '24px',
    padding: '0 10px',
    borderRadius: '6px',
    border: '1px solid var(--ui-border, rgba(127,127,127,.3))',
    background: 'transparent',
    color: 'var(--ui-fg-muted, inherit)',
    fontFamily: 'var(--font-ui, system-ui, sans-serif)',
    fontSize: '12px',
    cursor: 'pointer',
    userSelect: 'none',
  },
  '.self-rules-chip:hover': { color: 'var(--ui-fg, inherit)', borderColor: 'var(--ui-border-strong, currentColor)', background: 'var(--ui-bg-hover, rgba(127,127,127,.08))' },
  '.self-rules-chip-name': {
    color: 'var(--ui-fg, inherit)',
    fontWeight: '600',
  },
  '.self-rules-chip-label': { fontFamily: 'var(--font-mono, ui-monospace, monospace)', color: 'var(--ui-fg, inherit)' },
  '.self-rules-chip-detail': { opacity: '0.8' },
  '.self-rules-chip-link:hover': { textDecoration: 'underline', color: 'var(--ui-fg, inherit)' },
  '.self-rules-chip-all': { paddingLeft: '8px', borderLeft: '1px solid var(--ui-border, rgba(127,127,127,.3))', color: 'var(--ui-fg-muted, inherit)' },
});

/** The rules-block behaviour extension (put it in `rulesBehaviourCompartment` to change it later). */
export function rulesBehaviour(mode: RulesBehaviour): Extension {
  return [rulesBehaviourFacet.of(mode), collapsedOnce, chipField, collapser, chipTheme];
}

/** Changes the behaviour of a view's state (a no-op when the compartment is not installed). */
export function setRulesBehaviour(view: EditorView, mode: RulesBehaviour): void {
  if (rulesBehaviourCompartment.get(view.state) === undefined || view.state.facet(rulesBehaviourFacet) === mode) return;
  view.dispatch({ effects: rulesBehaviourCompartment.reconfigure(rulesBehaviour(mode)) });
}

/** The behaviour of `state` (`shown` when the extension is absent). */
export function getRulesBehaviour(state: EditorState): RulesBehaviour {
  return state.facet(rulesBehaviourFacet);
}
