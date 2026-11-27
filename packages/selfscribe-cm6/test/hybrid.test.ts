import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { type EditorView, lineNumbers } from '@codemirror/view';
import { codeFolding, foldEffect, foldedRanges } from '@codemirror/language';
import { getMode, getResult, hybridRanges, selfscribe, setMode } from '../src/index.js';
import { hybridField, modeCompartment, modeExtension, setWindowEffect, windowField } from '../src/hybrid.js';
import { coreField, resultField, setResultEffect } from '../src/state.js';
import { engineResult, mount, ready, stateWith, until } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const DOC = [
  '~~~ selfscribe', //  1
  'use markdown', //  2
  '~~~', //  3
  '# Title', //  4
  '', //  5
  'para one', //  6
  'still para', //  7
  '', //  8
  '- a', //  9
  '- b', // 10
  '', // 11
  '## Sub', // 12
  'end', // 13
  '',
].join('\n');

const exts = [resultField, coreField, codeFolding(), modeCompartment.of(modeExtension('hybrid'))];

/** Replaced blocks as `FIRST-LAST` line ranges. */
function replaced(state: EditorState): string[] {
  return hybridRanges(state).map((r) => `${state.doc.lineAt(r.from).number}-${state.doc.lineAt(r.to).number}${r.folded ? ' folded' : ''}`);
}

const lineStart = (n: number) => DOC.split('\n').slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);

describe('hybrid block selection', () => {
  it('replaces every block except the one under the caret', () => {
    const state = stateWith(DOC, exts, { cursor: lineStart(6) + 3 });
    expect(replaced(state)).toEqual(['4-4', '9-10', '12-12', '13-13']);
    const html = hybridRanges(state).map((r) => r.html);
    expect(html[0]).toBe('<h1>Title</h1>');
    expect(html[1]).toBe('<ul><li>a</li><li>b</li></ul>');
  });

  it('keeps the rules block and blank lines as source', () => {
    const state = stateWith(DOC, exts, { cursor: 0 });
    expect(replaced(state)).toEqual(['4-4', '6-7', '9-10', '12-12', '13-13']);
  });

  it('a caret at a block edge counts as intersecting', () => {
    const state = stateWith(DOC, exts, { cursor: lineStart(10) + 3 });
    expect(replaced(state)).not.toContain('9-10');
    const atStart = stateWith(DOC, exts, { cursor: lineStart(12) });
    expect(replaced(atStart)).not.toContain('12-12');
  });

  it('a selection spanning blocks reveals all of them; multiple ranges each reveal theirs', () => {
    let state = stateWith(DOC, [exts, EditorState.allowMultipleSelections.of(true)]);
    state = state.update({ selection: EditorSelection.single(lineStart(6), lineStart(10)) }).state;
    expect(replaced(state)).toEqual(['4-4', '12-12', '13-13']);
    state = state.update({
      selection: EditorSelection.create([EditorSelection.cursor(lineStart(4)), EditorSelection.cursor(lineStart(13))]),
    }).state;
    expect(replaced(state)).toEqual(['6-7', '9-10', '12-12']);
  });

  it('shows edited blocks as source until the next result', () => {
    let state = stateWith(DOC, exts, { cursor: lineStart(6) });
    state = state.update({ changes: { from: lineStart(6), insert: 'new ' } }).state;
    // The caret moved away, but lines 6-7 are dirty.
    state = state.update({ selection: EditorSelection.cursor(0) }).state;
    expect(replaced(state)).toEqual(['4-4', '9-10', '12-12', '13-13']);
    state = state.update({ effects: setResultEffect.of(engineResult(state.doc.toString())) }).state;
    expect(replaced(state)).toEqual(['4-4', '6-7', '9-10', '12-12', '13-13']);
  });

  it('only builds widgets inside the window around the viewport', () => {
    let state = stateWith(DOC, exts, { cursor: 0 });
    state = state.update({ effects: setWindowEffect.of({ from: lineStart(9), to: lineStart(12) + 2 }) }).state;
    expect(replaced(state)).toEqual(['9-10', '12-12']);
    expect(state.field(windowField)).toEqual({ from: lineStart(9), to: lineStart(12) + 2 });
  });

  it('a folded section is absorbed into its header widget; blocks inside it are skipped', () => {
    let state = stateWith(DOC, exts, { cursor: 0 });
    const title = state.doc.line(4);
    const r = getResult(state)!.folds.find((f) => f.from === title.to)!;
    state = state.update({ effects: foldEffect.of({ from: r.from, to: r.to }) }).state;
    // `## Sub` is level 2, so the level-1 section runs to the end.
    expect(replaced(state)).toEqual(['4-13 folded']);
    let other = stateWith(DOC, exts, { cursor: 0 });
    const sub = getResult(other)!.folds.find((f) => f.from === other.doc.line(12).to)!;
    other = other.update({ effects: foldEffect.of({ from: sub.from, to: sub.to }) }).state;
    expect(replaced(other)).toEqual(['4-4', '6-7', '9-10', '12-13 folded']);
  });

  it('the decoration set holds block replace widgets for exactly those ranges', () => {
    const state = stateWith(DOC, exts, { cursor: lineStart(6) });
    const got: string[] = [];
    state.field(hybridField).between(0, state.doc.length, (from, to, d) => {
      expect(d.spec.block).toBe(true);
      got.push(`${from}-${to}`);
    });
    expect(got).toEqual(hybridRanges(state).map((r) => `${r.from}-${r.to}`));
  });

  it('source mode replaces nothing', () => {
    const state = stateWith(DOC, [resultField, coreField, modeCompartment.of(modeExtension('source'))]);
    expect(state.field(hybridField, false)).toBeUndefined();
    expect(getMode(state)).toBe('source');
  });
});

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
  document.head.querySelectorAll('style[data-selfscribe]').forEach((s) => s.remove());
});

describe('hybrid mode in a view', () => {
  it('renders widgets with the block HTML and reveals source under the caret', async () => {
    view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s) }));
    await until(() => getResult(view!.state) !== null);
    const widgets = () => Array.from(view!.dom.querySelectorAll('.self-hybrid-block')).map((w) => w.innerHTML);
    // The caret starts in the rules block: every block is rendered.
    expect(widgets()).toEqual(getResult(view.state)!.blocks.map((b) => b.html));
    view.dispatch({ selection: { anchor: lineStart(7) } });
    expect(widgets()).toContain('<h1>Title</h1>');
    expect(widgets()).not.toContain('<p>para one\nstill para</p>');
    // The revealed block shows its source lines.
    expect(view.dom.textContent).toContain('still para');
  });

  it('reuses widget DOM for unchanged blocks', async () => {
    view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s) }));
    await until(() => getResult(view!.state) !== null);
    const h1 = view.dom.querySelector('.self-hybrid-block h1')?.parentElement;
    expect(h1).toBeTruthy();
    view.dispatch({ changes: { from: view.state.doc.length, insert: 'x' }, selection: { anchor: view.state.doc.length + 1 } });
    expect(view.dom.querySelector('.self-hybrid-block h1')?.parentElement).toBe(h1);
  });

  it('clicking a widget puts the caret at the block start', async () => {
    view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s) }));
    await until(() => getResult(view!.state) !== null);
    const list = Array.from(view.dom.querySelectorAll<HTMLElement>('.self-hybrid-block')).find((w) => w.innerHTML.startsWith('<ul>'))!;
    list.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    expect(view.state.selection.main.head).toBe(lineStart(9));
    expect(Array.from(view.dom.querySelectorAll('.self-hybrid-block')).some((w) => w.innerHTML.startsWith('<ul>'))).toBe(false);
  });

  it('setMode switches between hybrid and source', async () => {
    view = mount(DOC, selfscribe({ parse: async (s) => engineResult(s) }));
    await until(() => getResult(view!.state) !== null);
    expect(getMode(view.state)).toBe('hybrid');
    expect(view.dom.querySelectorAll('.self-hybrid-block').length).toBeGreaterThan(0);
    setMode(view, 'source');
    expect(getMode(view.state)).toBe('source');
    expect(view.dom.querySelectorAll('.self-hybrid-block').length).toBe(0);
    expect(view.dom.querySelector('.self-t-h1')).not.toBeNull();
    setMode(view, 'hybrid');
    expect(view.dom.querySelectorAll('.self-hybrid-block').length).toBeGreaterThan(0);
  });

  it('injects the result CSS into one style element, rewritten only when it changes', async () => {
    const src = '~~~ selfscribe\nline ! _ -> p.hot { color: red }\n~~~\n! a\n';
    view = mount(src, selfscribe({ parse: async (s) => engineResult(s), debounce: 1 }));
    await until(() => getResult(view!.state) !== null);
    const styles = () => Array.from(document.head.querySelectorAll('style[data-selfscribe]'));
    expect(styles()).toHaveLength(1);
    const style = styles()[0]!;
    expect(style.textContent).toContain('color: red');
    const first = style.firstChild;
    view.dispatch({ changes: { from: src.length, insert: '! b\n' } });
    await until(() => getResult(view!.state)?.blocks.length === 2);
    expect(styles()).toHaveLength(1);
    expect(style.firstChild).toBe(first); // same CSS: untouched
    setMode(view, 'source');
    expect(styles()).toHaveLength(0);
  });

  it('hides `editor hide` delimiters in hybrid mode except on selected lines', async () => {
    const src = ['~~~ selfscribe', 'rule', '  where inline', '  match **_**', '  out b', '  editor hide', '~~~', 'line **one**', 'line two', ''].join('\n');
    view = mount(src, selfscribe({ parse: async (s) => engineResult(s) }));
    await until(() => getResult(view!.state) !== null);
    const lineText = (n: number) => view!.dom.querySelectorAll('.cm-line')[n - 1]?.textContent;
    // Caret on "line two": the paragraph shows its source, and line 8 hides the delimiters.
    view.dispatch({ selection: { anchor: src.indexOf('two') } });
    expect(lineText(8)).toBe('line one');
    expect(lineText(9)).toBe('line two');
    // Caret on line 8: its delimiters come back.
    view.dispatch({ selection: { anchor: src.indexOf('one') } });
    expect(lineText(8)).toBe('line **one**');
    // Source mode never hides.
    view.dispatch({ selection: { anchor: src.indexOf('two') } });
    setMode(view, 'source');
    expect(lineText(8)).toBe('line **one**');
  });

  it('the fold gutter marks header widgets and folds them on click; widgets show line numbers', async () => {
    view = mount(DOC, [lineNumbers(), selfscribe({ parse: async (s) => engineResult(s) })]);
    await until(() => getResult(view!.state) !== null);
    const OPEN = 'Fold';
    const marker = (e: Element) => e.querySelector('.self-foldMarker')?.getAttribute('title') ?? '';
    const markers = () => Array.from(view!.dom.querySelectorAll<HTMLElement>('.self-foldGutter .cm-gutterElement')).filter((e) => marker(e) === OPEN);
    // Rules block line, `# Title` widget, `## Sub` widget.
    expect(markers()).toHaveLength(3);
    const numbers = Array.from(view.dom.querySelectorAll('.cm-lineNumbers .cm-gutterElement')).map((e) => e.textContent);
    expect(numbers).toEqual(expect.arrayContaining(['4', '6', '9', '12', '13']));
    // Gutter clicks locate the block by its y coordinate, which happy-dom does not lay out;
    // fold through the effect the click handler dispatches.
    const r = getResult(view.state)!.folds.find((f) => f.from === view!.state.doc.line(4).to)!;
    view.dispatch({ effects: foldEffect.of({ from: r.from, to: r.to }) });
    expect(foldedRanges(view.state).size).toBe(1);
    expect(replaced(view.state)).toContain('4-13 folded');
    expect(view.dom.querySelector('.self-hybrid-folded .self-hybrid-fold')).not.toBeNull();
    const closed = Array.from(view.dom.querySelectorAll<HTMLElement>('.self-foldGutter .cm-gutterElement'))
      .filter((e) => e.style.visibility !== 'hidden') // the width spacer
      .map(marker);
    expect(closed.filter((t) => t === 'Unfold')).toHaveLength(1);
    expect(closed.filter((t) => t === OPEN)).toHaveLength(1); // the rules block
  });
});
