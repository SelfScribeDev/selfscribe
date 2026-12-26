// "Try it": turns a Selfscribe code block into an editor with a live preview beside it.
// Loaded on the first click, so pages without interaction never download CodeMirror.

import type { EditorView } from '@codemirror/view';
import { dispose, hydrate, registerPlugin, type EditHost } from 'selfscribe/client';
import { catalog, readPlugin } from 'selfscribe-plugins';
import { TEMPLATE_INFO, templateDocument } from '../shared/examples.ts';
import { type LiveKind, liveSource } from '../shared/live.ts';
import { encodeShare } from '../shared/share.ts';
import { renderDiagnostics, summary } from './diags.ts';
import { createEditor } from './editor.ts';
import { parseExample } from './engine.ts';
import { ShadowPreview } from './preview.ts';
import { applyChanges, difference } from './source-change.ts';

// The client plugins, registered once: a data view or a diagram in an example draws here as on
// its page, and a change made in it goes into the example's text.
let registered = false;
function registerCatalog(): readonly string[] {
  if (!registered) {
    registered = true;
    for (const info of catalog) {
      const { settings } = readPlugin(info, () => null);
      try {
        registerPlugin(info.create({ settings, host: {} }));
      } catch (error) {
        console.warn(`selfscribe: plugin '${info.name}' failed to start`, error);
      }
    }
  }
  return catalog.map((p) => p.name);
}

interface Live {
  view: EditorView;
  panel: HTMLElement;
}

const open = new WeakMap<HTMLElement, Live>();

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The text the block's editor holds (or would start with). */
export function currentText(fig: HTMLElement): string {
  const live = open.get(fig);
  if (live) return live.view.state.doc.toString();
  return fig.querySelector('pre code')?.textContent ?? '';
}

export function isOpen(fig: HTMLElement): boolean {
  return open.has(fig);
}

export function openLive(fig: HTMLElement): void {
  if (open.has(fig)) return;
  const pre = fig.querySelector('pre');
  const button = fig.querySelector<HTMLButtonElement>('.cb-try');
  if (!pre) return;
  const kind = (fig.dataset['live'] === 'rules' ? 'rules' : 'document') as LiveKind;
  const code = pre.querySelector('code')?.textContent ?? '';
  const start = fig.dataset['example']?.startsWith('templates-') ? templateStart(fig, code) : liveSource(code, kind);

  const panel = el('div', 'live');
  const grid = el('div', 'live-grid');
  const edHost = el('div', 'live-editor');
  const out = el('div', 'live-out');
  const caption = el('div', 'live-caption', 'Preview');
  const host = el('div', 'preview-host live-preview');
  out.append(caption, host);
  grid.append(edHost, out);
  const foot = el('div', 'live-foot');
  const diagSummary = el('span', 'live-diag-summary muted', 'Parsing…');
  const list = el('ul', 'diag-list');
  const links = el('span', 'live-links');
  const reset = el('button', 'cb-btn', 'Reset');
  reset.type = 'button';
  const playground = el('a', 'cb-btn', 'Open in playground');
  links.append(reset, playground);
  foot.append(diagSummary, links);
  panel.append(grid, foot, list);
  if (fig.dataset['expectErrors']) {
    panel.prepend(el('p', 'live-note', `This example shows an error on purpose: ${fig.dataset['expectErrors']}.`));
  }
  pre.hidden = true;
  fig.append(panel);
  fig.classList.add('is-live');

  const preview = new ShadowPreview(host);
  const setLink = (text: string) => {
    playground.setAttribute('href', `playground.html#${encodeShare(text)}`);
  };
  setLink(start);
  const plugins = registerCatalog();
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
  const view = createEditor({
    parent: edHost,
    doc: start,
    mode: 'source',
    wrap: false,
    label: 'Example source',
    parse: (s) => parseExample(s, plugins),
    onResult: (result, v) => {
      const root = preview.page.getRootNode();
      if (root instanceof ShadowRoot) dispose(root);
      preview.update(result);
      if (root instanceof ShadowRoot) void hydrate(root, { edits });
      diagSummary.textContent = summary(result.diagnostics);
      renderDiagnostics(list, result.diagnostics, v);
      fig.dataset['state'] = 'rendered';
    },
    onChange: (v) => setLink(v.state.doc.toString()),
  });
  reset.addEventListener('click', () => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: start } });
    view.focus();
  });
  open.set(fig, { view, panel });
  if (button) {
    button.textContent = 'Close';
    button.setAttribute('aria-pressed', 'true');
  }
  view.focus();
}

/** A template block starts with the template and its sample body. */
function templateStart(fig: HTMLElement, code: string): string {
  const name = fig.closest<HTMLElement>('.tpl')?.dataset['template'];
  const sample = TEMPLATE_INFO.find((t) => t.name === name)?.sample ?? '';
  return templateDocument(code, sample);
}

export function closeLive(fig: HTMLElement): void {
  const live = open.get(fig);
  if (!live) return;
  live.view.destroy();
  live.panel.remove();
  open.delete(fig);
  fig.classList.remove('is-live');
  delete fig.dataset['state'];
  const pre = fig.querySelector('pre');
  if (pre) pre.hidden = false;
  const button = fig.querySelector<HTMLButtonElement>('.cb-try');
  if (button) {
    button.textContent = 'Try it';
    button.setAttribute('aria-pressed', 'false');
    button.focus();
  }
}
