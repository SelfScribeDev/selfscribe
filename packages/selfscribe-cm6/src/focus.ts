// Focus mode and typewriter scrolling (UX v2 "Focus / zen mode"). Focus mode dims every
// top-level block except the one holding the caret: rendered hybrid widgets are dimmed by CSS
// (the caret's block is never a widget), and only the active block's visible lines get a line
// decoration, so the cost per update is a handful of lines. Typewriter scrolling keeps the
// caret line vertically centred while typing and moving with the keyboard.

import { EditorState, type Extension, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { rulesBlock } from './rulesblock.js';
import { getCore } from './state.js';

const ACTIVE = Decoration.line({ class: 'self-focus-active' });

/** The line range of the top-level block holding `pos`: an engine block, the rules block, or the paragraph. */
export function activeBlock(state: EditorState, pos: number): { from: number; to: number } {
  const doc = state.doc;
  const rules = rulesBlock(state);
  if (rules && pos >= rules.from && pos <= rules.to) return { from: rules.from, to: rules.to };
  let hit: { from: number; to: number } | null = null;
  const core = getCore(state);
  if (!core.dirty.some(([a, b]) => a <= pos && b >= pos)) {
    core.blocks.between(pos, pos, (from, to) => {
      if (from <= pos && to >= pos && (hit === null || to - from < hit.to - hit.from)) hit = { from, to };
    });
  }
  if (hit) {
    const h = hit as { from: number; to: number };
    return { from: doc.lineAt(h.from).from, to: doc.lineAt(Math.min(h.to, doc.length)).to };
  }
  // No engine block (blank line, or text edited since the last parse): the paragraph around pos.
  let a = doc.lineAt(pos);
  let b = a;
  if (a.text.trim() === '') return { from: a.from, to: a.to };
  while (a.number > 1) {
    const prev = doc.line(a.number - 1);
    if (prev.text.trim() === '') break;
    a = prev;
  }
  while (b.number < doc.lines) {
    const next = doc.line(b.number + 1);
    if (next.text.trim() === '') break;
    b = next;
  }
  return { from: a.from, to: b.to };
}

function build(view: EditorView): DecorationSet {
  const state = view.state;
  const block = activeBlock(state, state.selection.main.head);
  const b = new RangeSetBuilder<Decoration>();
  for (const vr of view.visibleRanges) {
    const from = Math.max(vr.from, block.from);
    const to = Math.min(vr.to, block.to);
    if (from > to) continue;
    for (let pos = state.doc.lineAt(from).from; pos <= to; ) {
      const line = state.doc.lineAt(pos);
      b.add(line.from, line.from, ACTIVE);
      pos = line.to + 1;
    }
  }
  return b.finish();
}

const focusPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(u: ViewUpdate): void {
      if (u.docChanged || u.selectionSet || u.viewportChanged || getCore(u.state).generation !== getCore(u.startState).generation) {
        this.decorations = build(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

/** Focus mode: every block but the caret's is dimmed to `--ed-dim`. */
export function focusMode(): Extension {
  return [EditorView.editorAttributes.of({ class: 'self-focus-mode' }), focusPlugin];
}

/**
 * Typewriter scrolling: once the caret reaches the middle of the editor, its line stays there.
 * A short document starts at the top like any other.
 */
export function typewriter(): Extension {
  return [
    EditorView.editorAttributes.of({ class: 'self-typewriter' }),
    EditorState.transactionExtender.of((tr) => {
      if (!tr.selection && !tr.docChanged) return null;
      const typed = tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('undo') || tr.isUserEvent('redo');
      const moved = tr.isUserEvent('select') && !tr.isUserEvent('select.pointer');
      if (!typed && !moved) return null;
      return { effects: EditorView.scrollIntoView(tr.newSelection.main.head, { y: 'center' }) };
    }),
  ];
}
