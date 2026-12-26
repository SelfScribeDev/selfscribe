// The front page's documents, editable: CodeMirror in place of the text, the page drawn again by
// the engine (in a worker) as you type, and the tours' plugins (diagrams, tables, maps) drawn
// into it. Loaded on the first click, or when the page is idle and a tour starts by itself.

import type { EditorView } from '@codemirror/view';
import { hydrate, type EditHost } from 'selfscribe/client';
import { applyChanges, difference } from './source-change.ts';
import { toggleTask } from 'selfscribe/tutorials';
import { createEditor } from './editor.ts';
import { parseExample } from './engine.ts';
import { HERO_PLUGINS, registerHeroPlugins } from './hero-draw.ts';
import { ShadowPreview } from './preview.ts';

export { HERO_PLUGINS };

const views = new Map<HTMLElement, EditorView>();
/** Panels whose page waits for a tour to finish a line (see `holdPage`). */
const held = new Map<HTMLElement, { on: boolean; draw: (() => void) | null }>();

/**
 * While a tour types half a rule, the page keeps what it last drew; when `on` goes false it
 * draws the latest text (the engine has already parsed it).
 */
export function holdPage(panel: HTMLElement, on: boolean): void {
  const h = held.get(panel);
  if (!h || h.on === on) return;
  h.on = on;
  if (!on && h.draw) {
    const draw = h.draw;
    h.draw = null;
    draw();
  }
}

/** Page styles for the hero only: a paper sheet sized for a small window. */
const HERO_CSS = '.self-page.self-s-paper .self-doc { margin: 0; padding: 1.4rem 1.6rem; }';

/** The task checkboxes of a drawn page, in order (a plugin's own controls are not tasks). */
function taskBoxes(root: ParentNode): HTMLInputElement[] {
  return Array.from(root.querySelectorAll<HTMLInputElement>('input[type=checkbox]')).filter((b) => !b.closest('[data-self-plugin], .selfp'));
}

/**
 * What a panel's plugins write through: a change (a board's card saved, a cell edited, a vote)
 * goes into the panel's text, as in the app, and the page follows from the text.
 */
function editsOf(panel: HTMLElement): EditHost {
  return {
    read: (_element, file) => Promise.resolve(file === null ? (views.get(panel)?.state.doc.toString() ?? null) : null),
    propose: (_element, request) => {
      const v = views.get(panel);
      if (!v || request.file !== null) return Promise.resolve(false);
      const text = v.state.doc.toString();
      const next = applyChanges(text, request);
      if (next === null) return Promise.resolve(false);
      v.dispatch({ changes: difference(text, next), userEvent: 'input.plugin' });
      return Promise.resolve(true);
    },
  };
}

/** For a page drawn before its text was editable: makes it editable, then takes the change. */
export function liveEdits(panel: HTMLElement): EditHost {
  makeLive(panel);
  return editsOf(panel);
}

/** Makes a panel's text editable (once); returns its editor. */
export function makeLive(panel: HTMLElement): EditorView | null {
  const had = views.get(panel);
  if (had) return had;
  const src = panel.querySelector<HTMLElement>('.demo-src');
  const host = panel.querySelector<HTMLElement>('.demo-out .preview-host');
  if (!src || !host) return null;
  registerHeroPlugins();
  const preview = new ShadowPreview(host);
  const extra = document.createElement('style');
  extra.textContent = HERO_CSS;
  host.shadowRoot?.append(extra);
  const hold = { on: false, draw: null as (() => void) | null };
  held.set(panel, hold);
  const doc = src.dataset['source'] ?? src.textContent ?? '';
  // A box ticked on the page ticks its line in the text, as in the app.
  host.addEventListener('click', (e) => {
    const box = e.composedPath()[0];
    if (!(box instanceof HTMLInputElement) || box.type !== 'checkbox') return;
    const v = views.get(panel);
    const n = taskBoxes(preview.content).indexOf(box);
    const next = v && n >= 0 ? toggleTask(v.state.doc.toString(), n) : null;
    if (!v || next === null) return;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: next }, userEvent: 'input.tick' });
  });
  const edits = editsOf(panel);
  src.replaceChildren();
  src.classList.add('is-live');
  let drawn = 0;
  const view = createEditor({
    parent: src,
    doc,
    mode: 'source',
    wrap: true,
    lineNumbers: false,
    label: 'The document’s text; the page beside it follows as you type',
    parse: (s) => parseExample(s, HERO_PLUGINS),
    onResult: (result) => {
      if (hold.on) {
        hold.draw = () => show(result);
        return;
      }
      show(result);
    },
  });
  function show(result: Parameters<ShadowPreview['update']>[0]): void {
    // The page keeps its height while a diagram draws again, so nothing below it jumps.
    const content = preview.content;
    content.style.minHeight = `${content.offsetHeight}px`;
    preview.update(result);
    for (const box of taskBoxes(preview.content)) box.disabled = false;
    const n = ++drawn;
    const root = preview.page.getRootNode() as ShadowRoot;
    const done = (): void => {
      if (n === drawn) content.style.minHeight = '';
    };
    if (root) void hydrate(root, { only: [...HERO_PLUGINS], onError: () => undefined, edits }).then(done, done);
    else done();
  }
  views.set(panel, view);
  return view;
}

/** How long the engine takes for `text`, round trip through its worker (the best of three). */
export async function timeEngine(text: string): Promise<number> {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    await parseExample(text);
    best = Math.min(best, performance.now() - t);
  }
  return best;
}
