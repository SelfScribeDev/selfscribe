// "Try it": turns a Selfscribe code block into an editor with a live preview beside it.
// Loaded on the first click, so pages without interaction never download CodeMirror.

import type { EditorView } from '@codemirror/view';
import { TEMPLATE_INFO, templateDocument } from '../shared/examples.ts';
import { type LiveKind, liveSource } from '../shared/live.ts';
import { encodeShare } from '../shared/share.ts';
import { renderDiagnostics, summary } from './diags.ts';
import { createEditor } from './editor.ts';
import { ShadowPreview } from './preview.ts';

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
  const view = createEditor({
    parent: edHost,
    doc: start,
    mode: 'source',
    wrap: false,
    label: 'Example source',
    onResult: (result, v) => {
      preview.update(result);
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
