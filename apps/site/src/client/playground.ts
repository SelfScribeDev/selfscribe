// The playground: editor and preview (06 §1 modes), template picker, diagnostics list,
// AST JSON view, and a shareable link that carries the document in the URL fragment.

import { Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { dispose, hydrate, registerPlugin, type EditHost } from 'selfscribe/client';
import { type EngineResult, setMode, syncScroll } from 'selfscribe-cm6';
import { catalog, readPlugin } from 'selfscribe-plugins';
import { decodeShare, encodeShare } from '../shared/share.ts';
import type { AstRequest, AstResponse } from './ast-worker.ts';
import { renderDiagnostics, summary } from './diags.ts';
import { HANDS_CSS, markDrawings, placeOf, playIn } from './drawn.ts';
import { createEditor } from './editor.ts';
import { parseExample } from './engine.ts';
import { ShadowPreview } from './preview.ts';
import { applyChanges, difference } from './source-change.ts';
import { setupMenu, setupThemeToggle } from './theme.ts';

// The client plugins, as the example pages have them: an example opened here ("Edit it in the
// playground") draws its chart, board or poll, and a change made in them goes into the text.
for (const info of catalog) {
  const { settings } = readPlugin(info, () => null);
  try {
    registerPlugin(info.create({ settings, host: {} }));
  } catch (error) {
    console.warn(`selfscribe: plugin '${info.name}' failed to start`, error);
  }
}
const PLUGIN_NAMES = catalog.map((p) => p.name);

interface Template {
  name: string;
  label: string;
  doc: string;
}

// No Hybrid here: the playground's editor draws Source only (the app has Hybrid).
type Mode = 'source' | 'split' | 'preview';
type Tab = 'preview' | 'ast';

function need<T extends Element>(sel: string): T {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`playground: missing ${sel}`);
  return e;
}

const main = need<HTMLElement>('.pg');
const select = need<HTMLSelectElement>('#pg-template');
const status = need<HTMLElement>('#pg-status');
const shareButton = need<HTMLButtonElement>('#pg-share');
const editorHost = need<HTMLElement>('#pg-editor');
const previewHost = need<HTMLElement>('#pg-preview');
const astPane = need<HTMLElement>('#pg-ast');
const astCode = need<HTMLElement>('#pg-ast pre code');
const diagSummary = need<HTMLElement>('#pg-diag-summary');
const diagList = need<HTMLElement>('#pg-diag-list');
const templates = JSON.parse(need<HTMLScriptElement>('#pg-templates').textContent ?? '[]') as Template[];

setupThemeToggle();
setupMenu();

let statusTimer = 0;
function say(text: string, sticky = false): void {
  status.textContent = text;
  window.clearTimeout(statusTimer);
  if (!sticky) statusTimer = window.setTimeout(() => (status.textContent = ''), 4000);
}

function templateFor(text: string): string {
  return templates.find((t) => t.doc === text)?.name ?? '';
}

// Initial document: the shared one in the fragment, else the Markdown template.
const fallback = templates[0]?.doc ?? '';
let initial = fallback;
if (location.hash.length > 1) {
  const shared = decodeShare(location.hash);
  if (shared === null) say('The link could not be read; showing the Markdown template.', true);
  else initial = shared;
}
select.value = templateFor(initial);

// ---- preview, diagnostics, AST -------------------------------------------------------

const preview = new ShadowPreview(previewHost, 'pg-scroll');
let renders = 0;

/** A plugin's change goes into the editor's text; the preview follows from the text. */
const edits: EditHost = {
  read: (_element, file) => Promise.resolve(file === null ? view.state.doc.toString() : null),
  propose: (_element, request) => {
    if (request.file !== null) return Promise.resolve(false);
    const text = view.state.doc.toString();
    const next = applyChanges(text, request);
    if (next === null) return Promise.resolve(false);
    view.dispatch({ changes: difference(text, next), userEvent: 'input.plugin' });
    return Promise.resolve(true);
  },
};

// Text a rule draws (`draw bar`) is dragged and tapped on the page; the editor's text follows.
let drawings: HTMLElement[] = [];
const hands = document.createElement('style');
hands.textContent = HANDS_CSS;
preview.page.before(hands);
playIn(previewHost, (e) => {
  const el = e.composedPath().find((x): x is HTMLElement => x instanceof HTMLElement && x.dataset['play'] !== undefined);
  const n = el ? drawings.indexOf(el) : -1;
  if (!el || n < 0) return null;
  const from = placeOf(el, view.state.doc.toString());
  if (from < 0) return null;
  const text = el.textContent ?? '';
  let length = text.length;
  const put = (insert: string, kept: boolean): void => {
    view.dispatch({ changes: { from, to: from + length, insert }, userEvent: 'input.scrub', annotations: Transaction.addToHistory.of(kept) });
    length = insert.length;
  };
  return {
    name: getComputedStyle(el).getPropertyValue('--draw').trim(),
    text,
    el: () => drawings[n] ?? null,
    write: (next) => {
      const now = drawings[n];
      if (now) now.textContent = next;
      put(next, false);
    },
    // One step to undo, however long the drag was.
    done: (start, now) => {
      put(start, false);
      put(now, true);
    },
  };
});

function onResult(result: EngineResult, view: EditorView): void {
  const root = preview.page.getRootNode();
  if (root instanceof ShadowRoot) dispose(root);
  preview.update(result);
  drawings = result.css.includes('--draw:') ? markDrawings(preview.content) : [];
  if (root instanceof ShadowRoot) void hydrate(root, { edits });
  diagSummary.textContent = summary(result.diagnostics);
  renderDiagnostics(diagList, result.diagnostics, view);
  main.dataset['renders'] = String(++renders);
  if (tab === 'ast') requestAst();
}

let astWorker: Worker | null = null;
let astId = 0;
let astTimer = 0;
function requestAst(): void {
  // Opened from disk, no worker starts (engine.ts); the page says so.
  if (location.protocol === 'file:') return;
  window.clearTimeout(astTimer);
  astTimer = window.setTimeout(() => {
    if (!astWorker) {
      astWorker = new Worker(new URL('./ast-worker.ts', import.meta.url), { type: 'module' });
      astWorker.addEventListener('message', (ev: MessageEvent<AstResponse>) => {
        if (ev.data.id !== astId) return; // a newer request is on its way
        let text = ev.data.ast;
        try {
          text = JSON.stringify(JSON.parse(text) as unknown, null, 2);
        } catch {
          // show it raw
        }
        astCode.textContent = text;
        astPane.dataset['id'] = String(ev.data.id);
      });
    }
    const req: AstRequest = { id: ++astId, source: view.state.doc.toString() };
    astWorker.postMessage(req);
  }, 120);
}

// ---- share link ----------------------------------------------------------------------

let hashTimer = 0;
let ownHash = '';
function writeHash(): string {
  const hash = `#${encodeShare(view.state.doc.toString())}`;
  if (hash !== location.hash) {
    ownHash = hash;
    history.replaceState(null, '', hash);
  }
  readLink.href = `read.html${hash}`;
  return location.href;
}

// The same document as a page to read (read.html takes the same links).
const readLink = need<HTMLAnchorElement>('#pg-read');
const readerHref = (): string => `read.html#${encodeShare(view.state.doc.toString())}`;
for (const type of ['pointerdown', 'focus', 'click']) readLink.addEventListener(type, () => (readLink.href = readerHref()));
need<HTMLButtonElement>('#pg-read-copy').addEventListener('click', () => {
  const url = new URL(readerHref(), location.href).href;
  navigator.clipboard.writeText(url).then(
    () => say(`Reader link copied (${url.length} characters).`),
    () => say('The link could not be copied. Use Read it as a page, then copy the address bar.'),
  );
});

function onChange(): void {
  window.clearTimeout(hashTimer);
  hashTimer = window.setTimeout(writeHash, 300);
  select.value = templateFor(view.state.doc.toString());
}

shareButton.addEventListener('click', () => {
  window.clearTimeout(hashTimer);
  const url = writeHash();
  navigator.clipboard.writeText(url).then(
    () => say(`Link copied (${url.length} characters).`),
    () => say('Copy the address bar: it holds the link.'),
  );
});

window.addEventListener('hashchange', () => {
  if (location.hash === ownHash) return;
  const text = decodeShare(location.hash);
  if (text === null) {
    say('The link could not be read.');
    return;
  }
  replaceDoc(text);
});

// ---- editor --------------------------------------------------------------------------

const view = createEditor({ parent: editorHost, doc: initial, mode: 'source', label: 'Document source', onResult, onChange, parse: (s) => parseExample(s, PLUGIN_NAMES) });

function replaceDoc(text: string): void {
  if (text === view.state.doc.toString()) return;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 0 }, scrollIntoView: true });
}

select.addEventListener('change', () => {
  const t = templates.find((x) => x.name === select.value);
  if (!t) return;
  replaceDoc(t.doc);
  window.clearTimeout(hashTimer);
  writeHash();
  say(`Loaded the ${t.label} template.`);
});

// ---- modes and tabs ------------------------------------------------------------------

let mode: Mode = 'split';
let tab: Tab = 'preview';
let stopSync: (() => void) | null = null;

/** A touch screen: focusing the editor would open the keyboard over what was asked for. */
const touchScreen = (): boolean => matchMedia('(pointer: coarse)').matches;

function applyMode(next: Mode, focus = true): void {
  mode = next;
  main.dataset['mode'] = mode;
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-mode]')) {
    b.setAttribute('aria-pressed', String(b.dataset['mode'] === mode));
  }
  setMode(view, 'source');
  stopSync?.();
  stopSync = mode === 'split' && tab === 'preview' ? syncScroll(view, preview.content) : null;
  view.requestMeasure();
  if (focus && mode !== 'preview' && !touchScreen()) view.focus();
}

function applyTab(next: Tab): void {
  tab = next;
  main.dataset['tab'] = tab;
  for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-tab]')) {
    b.setAttribute('aria-selected', String(b.dataset['tab'] === tab));
  }
  previewHost.hidden = tab !== 'preview';
  astPane.hidden = tab !== 'ast';
  if (tab === 'ast') requestAst();
  // A tab is about the pane beside the text: the focus stays on the tab.
  applyMode(mode, false);
}

// Buttons only: `main` carries data-mode and data-tab too (the CSS reads them), and a click
// anywhere in it would apply the mode again and take the focus (the template list closed at once).
for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-mode]')) {
  b.addEventListener('click', () => applyMode((b.dataset['mode'] ?? 'split') as Mode));
}
for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-tab]')) {
  b.addEventListener('click', () => applyTab((b.dataset['tab'] ?? 'preview') as Tab));
}

applyMode('split');
readLink.href = readerHref();
