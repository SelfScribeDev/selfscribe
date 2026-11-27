// View options (D79): marks that make the invisible visible while writing. Show blank lines
// (a faint rule on empty lines), show whitespace (spaces as dots, tabs as arrows, trailing
// whitespace tinted), show line endings (a mark at each line end) and indentation guides.
// Editor state only, never document state. Every one is computed for the visible lines only
// and rebuilt on edits or scrolling, so typing costs the same on a 2 MB document.

import type { Extension, EditorState } from '@codemirror/state';
import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, highlightTrailingWhitespace, highlightWhitespace } from '@codemirror/view';
import { getCore } from './state.js';

/** Which view options are on. */
export interface ViewOptions {
  blankLines: boolean;
  whitespace: boolean;
  lineEndings: boolean;
  indentGuides: boolean;
}

export const NO_VIEW_OPTIONS: Readonly<ViewOptions> = Object.freeze({ blankLines: false, whitespace: false, lineEndings: false, indentGuides: false });

/** Calls `line(from, to, text, number)` for each visible line once, in order. */
function eachVisibleLine(view: EditorView, line: (from: number, to: number, text: string, n: number) => void): void {
  const doc = view.state.doc;
  let last = -1;
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const l = doc.lineAt(pos);
      if (l.from > last) {
        line(l.from, l.to, l.text, l.number);
        last = l.from;
      }
      pos = l.to + 1;
    }
  }
}

/** A ViewPlugin whose decorations are rebuilt for the visible lines on edits and scrolling. */
function visiblePlugin(build: (view: EditorView) => DecorationSet, extra?: (u: ViewUpdate) => boolean): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(u: ViewUpdate): void {
        if (u.docChanged || u.viewportChanged || (extra?.(u) ?? false)) this.decorations = build(u.view);
      }
    },
    { decorations: (v) => v.decorations },
  );
}

const BLANK = Decoration.line({ class: 'cm-self-blank' });

/** A faint rule on every empty (or whitespace-only) line. */
export function showBlankLines(): Extension {
  return visiblePlugin((view) => {
    const b = new RangeSetBuilder<Decoration>();
    eachVisibleLine(view, (from, _to, text) => {
      if (text.trim() === '') b.add(from, from, BLANK);
    });
    return b.finish();
  });
}

const EOL = Decoration.line({ class: 'cm-self-eol' });
/** An empty line holds only a `<br>`: its mark goes before it, or the line would grow a row. */
const EOL_EMPTY = Decoration.line({ class: 'cm-self-eol cm-self-eol-empty' });

/** A mark at the end of every line that ends with a line break. */
export function showLineEndings(): Extension {
  return visiblePlugin((view) => {
    const b = new RangeSetBuilder<Decoration>();
    const lines = view.state.doc.lines;
    eachVisibleLine(view, (from, to, _text, n) => {
      if (n < lines) b.add(from, from, from === to ? EOL_EMPTY : EOL);
    });
    return b.finish();
  });
}

/** Spaces as dots, tabs as arrows, trailing whitespace tinted (CodeMirror's own, themed). */
export function showWhitespace(): Extension {
  return [highlightWhitespace(), highlightTrailingWhitespace()];
}

const GUIDE = Decoration.mark({ class: 'cm-self-indent' });

/** Spaces per indentation level: the document's `set indent` (01 §2), else 2. */
function indentUnit(state: EditorState): number {
  const n = getCore(state).result?.settings.indent;
  return typeof n === 'number' && n >= 1 && n <= 16 ? n : 2;
}

/**
 * Indentation guides: each level of a line's leading whitespace (a tab, or `set indent`
 * spaces) is marked, and the marks draw a hairline at their left edge. Blank lines have none.
 */
export function indentGuides(): Extension {
  return visiblePlugin(
    (view) => {
      const unit = indentUnit(view.state);
      const b = new RangeSetBuilder<Decoration>();
      eachVisibleLine(view, (from, _to, text) => {
        if (text.trim() === '') return;
        let i = 0;
        let spaces = 0;
        let start = 0;
        while (i < text.length) {
          const c = text.charCodeAt(i);
          if (c === 9) {
            // A tab is one level; spaces before it that do not make a level join it.
            b.add(from + start, from + i + 1, GUIDE);
            i++;
            start = i;
            spaces = 0;
          } else if (c === 32) {
            i++;
            spaces++;
            if (spaces === unit) {
              b.add(from + start, from + i, GUIDE);
              start = i;
              spaces = 0;
            }
          } else break;
        }
      });
      return b.finish();
    },
    (u) => getCore(u.state).result?.settings.indent !== getCore(u.startState).result?.settings.indent,
  );
}

/** The extensions for `opts`. */
export function viewOptions(opts: ViewOptions): Extension {
  return [
    opts.blankLines ? showBlankLines() : [],
    opts.whitespace ? showWhitespace() : [],
    opts.lineEndings ? showLineEndings() : [],
    opts.indentGuides ? indentGuides() : [],
    opts.blankLines || opts.whitespace || opts.lineEndings || opts.indentGuides ? visibleTheme : [],
  ];
}

const MARK = 'var(--syn-mark, var(--self-mark, #9aa0a6))';

/** Every colour is a theme token (docs/design/tokens.md). */
export const visibleTheme = EditorView.theme({
  '.cm-line.cm-self-blank': {
    backgroundImage: `linear-gradient(to right, color-mix(in srgb, ${MARK} 55%, transparent) 50%, transparent 50%)`,
    backgroundSize: '6px 1px',
    backgroundRepeat: 'repeat-x',
    backgroundPosition: '0 55%',
    backgroundOrigin: 'content-box',
    backgroundClip: 'content-box',
  },
  '.cm-line.cm-self-eol:not(.cm-self-eol-empty)::after, .cm-line.cm-self-eol-empty::before': {
    content: '"¬"',
    color: MARK,
    opacity: '0.6',
    paddingLeft: '1px',
    pointerEvents: 'none',
    userSelect: 'none',
  },
  '.cm-highlightSpace': {
    backgroundImage: `radial-gradient(circle at 50% 55%, ${MARK} 16%, transparent 21%)`,
    opacity: '0.9',
  },
  '.cm-highlightTab': {
    backgroundImage: 'none',
    position: 'relative',
  },
  '.cm-highlightTab::before': {
    content: '"→"',
    position: 'absolute',
    left: '0.1em',
    color: MARK,
    opacity: '0.7',
    pointerEvents: 'none',
  },
  '.cm-trailingSpace': {
    backgroundColor: 'color-mix(in srgb, var(--syn-error, var(--ui-danger, #d1242f)) 22%, transparent)',
  },
  '.cm-self-indent': {
    display: 'inline-block',
    boxShadow: `inset 1px 0 0 color-mix(in srgb, ${MARK} 45%, transparent)`,
  },
});
