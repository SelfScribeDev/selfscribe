// The block handle (v1.4 W, D95): a ⋮⋮ in a narrow gutter on the first line of the block under
// the pointer (or holding the caret). Clicking it hands the block's span to the host, which
// opens its block menu (turn into, move, duplicate, delete). The blocks are the last engine
// result's, so a document with custom rules gets handles on its own blocks.

import { type Extension, RangeSet, StateEffect, StateField } from '@codemirror/state';
import { EditorView, GutterMarker, ViewPlugin, gutter } from '@codemirror/view';
import { resultField } from './state.js';

export interface BlockSpan {
  from: number;
  to: number;
}

export type OpenBlockMenu = (view: EditorView, block: BlockSpan, anchor: DOMRect) => void;

const setHover = StateEffect.define<number | null>();

/** The document position under the pointer, or null. */
const hoverField = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setHover)) return e.value;
    return value === null || !tr.docChanged ? value : tr.changes.mapPos(value);
  },
});

/** The top-level block of the last result that holds `pos` (binary search), or null. */
export function blockAt(blocks: readonly BlockSpan[], pos: number): BlockSpan | null {
  let lo = 0;
  let hi = blocks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = blocks[mid] as BlockSpan;
    if (pos < b.from) hi = mid - 1;
    else if (pos > b.to) lo = mid + 1;
    else return b;
  }
  return null;
}

class HandleMarker extends GutterMarker {
  override toDOM(): Node {
    const el = document.createElement('span');
    el.className = 'self-block-handle';
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', 'Block menu');
    el.title = 'Turn into, move, duplicate or delete this block';
    el.textContent = '⋮⋮';
    return el;
  }
}

const marker = new HandleMarker();

function handleBlock(view: EditorView): BlockSpan | null {
  const result = view.state.field(resultField, false);
  if (!result) return null;
  const hover = view.state.field(hoverField);
  const pos = hover ?? (view.hasFocus ? view.state.selection.main.head : null);
  if (pos === null) return null;
  const b = blockAt(result.blocks, pos);
  // Positions of the last result may run past a text that got shorter.
  return b && b.from <= view.state.doc.length ? b : null;
}

/** The block handle gutter; `open` is called with the block and the handle's box. */
export function blockHandles(open: OpenBlockMenu): Extension {
  const tracker = ViewPlugin.fromClass(
    class {
      private line = -1;
      // Leaving the text for the gutter keeps the handle: only leaving the editor clears it.
      private readonly onLeave = (): void => this.leave();
      constructor(readonly view: EditorView) {
        view.dom.addEventListener('mouseleave', this.onLeave);
      }
      destroy(): void {
        this.view.dom.removeEventListener('mouseleave', this.onLeave);
      }
      move(e: MouseEvent): void {
        const pos = this.view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
        const line = this.view.state.doc.lineAt(pos).number;
        if (line === this.line) return;
        this.line = line;
        this.view.dispatch({ effects: setHover.of(pos) });
      }
      leave(): void {
        if (this.line < 0) return;
        this.line = -1;
        this.view.dispatch({ effects: setHover.of(null) });
      }
    },
    {
      eventHandlers: {
        mousemove(e) {
          this.move(e);
        },
      },
    },
  );
  return [
    hoverField,
    tracker,
    gutter({
      class: 'self-handle-gutter',
      markers: (view) => {
        const b = handleBlock(view);
        return b ? RangeSet.of([marker.range(view.state.doc.lineAt(b.from).from)]) : RangeSet.empty;
      },
      domEventHandlers: {
        mousedown(view, line, event) {
          const target = event.target as Element | null;
          if (!target?.closest('.self-block-handle')) return false;
          event.preventDefault();
          const result = view.state.field(resultField, false);
          const b = result ? blockAt(result.blocks, line.from) : null;
          if (b) open(view, b, target.getBoundingClientRect());
          return true;
        },
      },
    }),
    EditorView.baseTheme({
      '.self-handle-gutter': { width: '18px', minWidth: '18px' },
      '.self-handle-gutter .cm-gutterElement': { display: 'flex', justifyContent: 'center' },
      '.self-block-handle': {
        cursor: 'pointer',
        opacity: '0.45',
        fontSize: '12px',
        letterSpacing: '-3px',
        userSelect: 'none',
        padding: '0 3px 0 0',
        borderRadius: '4px',
      },
      '.self-block-handle:hover': { opacity: '1', background: 'color-mix(in srgb, currentColor 12%, transparent)' },
    }),
  ];
}
