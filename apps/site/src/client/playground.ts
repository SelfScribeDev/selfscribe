// The playground: editor and preview (06 §1 modes), template picker, diagnostics list,
// AST JSON view, and a shareable link that carries the document in the URL fragment.

import type { EditorView } from '@codemirror/view';
import { type EngineResult, setMode, syncScroll } from 'selfscribe-cm6';
import { decodeShare, encodeShare } from '../shared/share.ts';
import type { AstRequest, AstResponse } from './ast-worker.ts';
import { renderDiagnostics, summary } from './diags.ts';
import { createEditor } from './editor.ts';
import { ShadowPreview } from './preview.ts';
import { setupMenu, setupThemeToggle } from './theme.ts';

interface Template {
  name: string;
  label: string;
  doc: string;
}

type Mode = 'source' | 'hybrid' | 'split' | 'preview';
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

function onResult(result: EngineResult, view: EditorView): void {
  preview.update(result);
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

const view = createEditor({ parent: editorHost, doc: initial, mode: 'source', label: 'Document source', onResult, onChange });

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

function applyMode(next: Mode): void {
  mode = next;
  main.dataset['mode'] = mode;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    b.setAttribute('aria-pressed', String(b.dataset['mode'] === mode));
  }
  setMode(view, mode === 'hybrid' ? 'hybrid' : 'source');
  stopSync?.();
  stopSync = mode === 'split' && tab === 'preview' ? syncScroll(view, preview.content) : null;
  view.requestMeasure();
  if (mode !== 'preview') view.focus();
}

function applyTab(next: Tab): void {
  tab = next;
  main.dataset['tab'] = tab;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
    b.setAttribute('aria-selected', String(b.dataset['tab'] === tab));
  }
  previewHost.hidden = tab !== 'preview';
  astPane.hidden = tab !== 'ast';
  if (tab === 'ast') requestAst();
  applyMode(mode);
}

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  b.addEventListener('click', () => applyMode((b.dataset['mode'] ?? 'split') as Mode));
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
  b.addEventListener('click', () => applyTab((b.dataset['tab'] ?? 'preview') as Tab));
}

applyMode('split');
readLink.href = readerHref();
