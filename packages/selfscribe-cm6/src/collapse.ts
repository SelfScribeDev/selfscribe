// Long raw blocks, folded in the middle (v1.7): a code block, a chart's data or any plugin block
// longer than `lines` shows its first and last `keep` lines, with "⋯ N more lines" between.
// Putting the caret in it (or clicking the line) opens it; leaving it folds it again. Where the
// text is drawn as the page (hybrid without syntax) the block is already a picture, so nothing
// folds there. Line numbers stay those of the text: the hidden lines are skipped, not renumbered.

import { RangeSetBuilder, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { modeFacet, syntaxShown } from './hybrid.js';
import { getCore } from './state.js';

export interface CollapseOptions {
  /** Blocks longer than this many lines fold. */
  lines: number;
  /** How many lines stay showing at each end. */
  keep: number;
}

export const DEFAULT_COLLAPSE: Readonly<CollapseOptions> = Object.freeze({ lines: 12, keep: 3 });

/** A block that is raw text: code, a plugin's text (a chart, data, a diagram). */
const RAW = /^\s*<pre\b|^\s*<[a-z]+\b[^>]*\bdata-self-plugin=/i;

class MoreLines extends WidgetType {
  constructor(
    readonly count: number,
    readonly at: number,
  ) {
    super();
  }
  override eq(other: MoreLines): boolean {
    return other.count === this.count && other.at === this.at;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('div');
    el.className = 'self-collapsed';
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `⋯ ${this.count} more line${this.count === 1 ? '' : 's'}`;
    b.title = 'Show the whole block (or put the caret in it)';
    b.addEventListener('mousedown', (e) => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: this.at }, scrollIntoView: true });
      view.focus();
    });
    el.append(b);
    return el;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

function build(state: EditorState, opts: CollapseOptions): DecorationSet {
  // Hybrid replaces blocks with the page: only the raw text folds.
  if (state.facet(modeFacet) === 'hybrid' && !syntaxShown(state)) return Decoration.none;
  const core = getCore(state);
  if (!core.result) return Decoration.none;
  const doc = state.doc;
  const sel = state.selection.ranges;
  const b = new RangeSetBuilder<Decoration>();
  let lastTo = -1;
  core.blocks.between(0, doc.length, (bFrom, bTo, value) => {
    if (bFrom <= lastTo || !RAW.test(value.html)) return;
    const first = doc.lineAt(bFrom);
    const last = doc.lineAt(Math.max(bFrom, bTo - (bTo > bFrom && doc.sliceString(bTo - 1, bTo) === '\n' ? 1 : 0)));
    const count = last.number - first.number + 1;
    if (count <= opts.lines) return;
    for (const r of sel) if (r.from <= last.to && r.to >= first.from) return;
    const hideFrom = doc.line(first.number + opts.keep);
    const hideTo = doc.line(last.number - opts.keep);
    const hidden = hideTo.number - hideFrom.number + 1;
    if (hidden < 2) return;
    b.add(hideFrom.from, hideTo.to, Decoration.replace({ widget: new MoreLines(hidden, hideFrom.from), block: true }));
    lastTo = last.to;
  });
  return b.finish();
}

/** Folds the middle of long raw blocks while the caret is elsewhere. */
export function collapseLongBlocks(opts: CollapseOptions = DEFAULT_COLLAPSE): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => build(state, opts),
    update(deco, tr) {
      const coreChanged = getCore(tr.state) !== getCore(tr.startState);
      if (!tr.docChanged && !tr.selection && !coreChanged && tr.startState.facet(modeFacet) === tr.state.facet(modeFacet)) return deco;
      return build(tr.state, opts);
    },
    provide: (f) => EditorView.decorations.from(f),
  });
  return [
    field,
    EditorView.baseTheme({
      '.self-collapsed': { padding: '1px 0 3px' },
      '.self-collapsed button': {
        font: 'inherit',
        fontSize: '0.85em',
        padding: '1px 10px',
        border: '1px dashed color-mix(in srgb, currentColor 30%, transparent)',
        borderRadius: '999px',
        background: 'color-mix(in srgb, currentColor 6%, transparent)',
        color: 'inherit',
        opacity: '0.75',
        cursor: 'pointer',
      },
      '.self-collapsed button:hover': { opacity: '1' },
    }),
  ];
}
