// Folding from the engine's fold ranges (D51) through a custom `foldService` (06 §2), and a
// fold gutter that, unlike `@codemirror/language`'s, also marks hybrid block widgets.

import type { EditorState, Extension } from '@codemirror/state';
import { type BlockInfo, type EditorView, GutterMarker, gutter } from '@codemirror/view';
import { codeFolding, foldEffect, foldService, foldable, foldedRanges, unfoldEffect } from '@codemirror/language';
import { BlockWidget } from './hybrid.js';
import { iconSvg } from './icons.js';
import { getCore } from './state.js';

/**
 * The fold starting on the line [lineStart, lineEnd], or null. An engine fold starts at the
 * end of its header line (D51); when several start there, the longest wins.
 */
export function foldAt(state: EditorState, lineStart: number, lineEnd: number): { from: number; to: number } | null {
  let best: { from: number; to: number } | null = null;
  getCore(state).folds.between(lineEnd, lineEnd, (from, to) => {
    if (from === lineEnd && to > from && (best === null || to > best.to)) best = { from, to };
  });
  void lineStart;
  return best;
}

/** The engine fold service. */
export const selfscribeFolding = foldService.of(foldAt);

class FoldMarker extends GutterMarker {
  constructor(readonly open: boolean) {
    super();
  }
  override eq(other: GutterMarker): boolean {
    return other instanceof FoldMarker && other.open === this.open;
  }
  override toDOM(view: EditorView): Node {
    const span = view.dom.ownerDocument.createElement('span');
    span.className = this.open ? 'self-foldMarker' : 'self-foldMarker self-folded';
    span.innerHTML = iconSvg(this.open ? 'chevronDown' : 'chevronRight', 14);
    span.title = this.open ? 'Fold' : 'Unfold';
    return span;
  }
}

const OPEN = new FoldMarker(true);
const CLOSED = new FoldMarker(false);

/** A folded range starting inside [from, to]. */
function foldedIn(state: EditorState, from: number, to: number): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  foldedRanges(state).between(from, to, (a, b) => {
    if (found === null && a >= from && a <= to) found = { from: a, to: b };
  });
  return found;
}

/** The foldable range of the first line of [from, to] (a line, or a hybrid block). */
function foldableIn(state: EditorState, from: number): { from: number; to: number } | null {
  const first = state.doc.lineAt(from);
  return foldable(state, first.from, first.to);
}

function markerFor(state: EditorState, from: number, to: number): GutterMarker | null {
  if (foldedIn(state, from, to)) return CLOSED;
  return foldableIn(state, from) ? OPEN : null;
}

function toggle(view: EditorView, block: BlockInfo): boolean {
  const folded = foldedIn(view.state, block.from, block.to);
  if (folded) {
    view.dispatch({ effects: unfoldEffect.of(folded) });
    return true;
  }
  const range = foldableIn(view.state, block.from);
  if (range) {
    view.dispatch({ effects: foldEffect.of(range) });
    return true;
  }
  return false;
}

/** Fold markers for text lines and hybrid widgets; click folds or unfolds. */
export function selfscribeFoldGutter(): Extension {
  return [
    gutter({
      class: 'self-foldGutter',
      lineMarker: (view, line) => markerFor(view.state, line.from, line.to),
      widgetMarker: (view, widget, block) => (widget instanceof BlockWidget && widget.kind === 'replace' ? markerFor(view.state, block.from, block.to) : null),
      lineMarkerChange: (u) =>
        foldedRanges(u.startState) !== foldedRanges(u.state) || getCore(u.startState).generation !== getCore(u.state).generation,
      initialSpacer: () => CLOSED,
      domEventHandlers: {
        click: (view, block) => toggle(view, block),
      },
    }),
    codeFolding(),
  ];
}
