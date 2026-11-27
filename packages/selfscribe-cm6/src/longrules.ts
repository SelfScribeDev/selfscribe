/**
 * Long rule lines, shortened (v1.5): a line of the rules block longer than about a hundred
 * characters shows its start and its end with an ellipsis between, so the block reads as a
 * list of rules; the full line comes back when the caret or a selection is on it, and a click
 * on the ellipsis puts the caret there. Nothing changes in the text.
 */
import { type Extension, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { rulesBlockField } from './rulesblock.js';

const LONG = 90;
const HEAD = 50;
const TAIL = 22;

class More extends WidgetType {
  constructor(readonly at: number, readonly hidden: string) {
    super();
  }
  override eq(other: More): boolean {
    return other.at === this.at && other.hidden === this.hidden;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('span');
    el.className = 'self-rule-more';
    el.textContent = '…';
    el.title = `${this.hidden.length} more characters: click to show the whole line`;
    el.setAttribute('aria-label', 'Show the whole rule');
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: this.at }, scrollIntoView: true });
      view.focus();
    });
    return el;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

/** Where to cut a long line: after a word near HEAD, before a word near the end. */
export function cutOf(text: string): [number, number] | null {
  if (text.length <= LONG || /^\s*#/.test(text)) return null;
  let a = HEAD;
  const space = text.indexOf(' ', HEAD);
  if (space > 0 && space < HEAD + 14) a = space;
  let b = text.length - TAIL;
  const back = text.lastIndexOf(' ', b);
  if (back > b - 14 && back > a) b = back;
  return b - a > 10 ? [a, b] : null;
}

function decorations(view: EditorView): DecorationSet {
  const out = new RangeSetBuilder<Decoration>();
  const range = view.state.field(rulesBlockField, false);
  if (!range) return out.finish();
  const doc = view.state.doc;
  const sel = view.state.selection.ranges;
  const first = doc.lineAt(range.from).number + 1;
  const last = doc.lineAt(range.to).number - 1;
  for (const vr of view.visibleRanges) {
    const from = Math.max(first, doc.lineAt(vr.from).number);
    const to = Math.min(last, doc.lineAt(vr.to).number);
    for (let n = from; n <= to; n++) {
      const line = doc.line(n);
      const cut = cutOf(line.text);
      if (!cut) continue;
      if (sel.some((r) => r.to >= line.from && r.from <= line.to)) continue;
      const a = line.from + cut[0];
      const b = line.from + cut[1];
      out.add(a, b, Decoration.replace({ widget: new More(a, line.text.slice(cut[0], cut[1])) }));
    }
  }
  return out.finish();
}

export const longRules: Extension = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = decorations(view);
      }
      update(u: ViewUpdate): void {
        if (u.docChanged || u.selectionSet || u.viewportChanged) this.decorations = decorations(u.view);
      }
    },
    { decorations: (v) => v.decorations },
  ),
  EditorView.baseTheme({
    '.self-rule-more': {
      display: 'inline-block',
      minWidth: '1.6em',
      textAlign: 'center',
      padding: '0 4px',
      margin: '0 3px',
      fontFamily: 'var(--font-ui, system-ui, sans-serif)',
      fontWeight: '700',
      borderRadius: '4px',
      background: 'color-mix(in srgb, currentColor 10%, transparent)',
      color: 'var(--ui-fg-muted, #888)',
      cursor: 'pointer',
      lineHeight: '1.2',
    },
    '.self-rule-more:hover': { background: 'color-mix(in srgb, currentColor 18%, transparent)' },
  }),
];
