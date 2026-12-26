// An example page that answers clicks the way the app does: a vote on a poll, a switch on a
// circuit with `set keep=`, a ticked task. The page keeps its own copy of the file; a plugin's
// change (D83) is made to that copy, then the page and the file beside it are drawn again from
// it. Nothing is saved: a reload starts from the file as published.

import { dispose, hydrate, type EditHost } from 'selfscribe/client';
import { previewHtml } from 'selfscribe-cm6';
import { catalog, highlightHtml } from 'selfscribe-plugins';
import { styleClasses, styleValue, styleWords } from 'selfscribe/styles';
import { engineRuns, parseExample } from './engine.ts';
import { applyPageVars, pageVars } from '../shared/page-vars.ts';
import { applyChanges } from './source-change.ts';

const lineCount = (text: string): number => text.split('\n').filter((l, i, a) => i < a.length - 1 || l !== '').length;

/** The rules block (through its closing `~~~`) and the text after it, as the build splits them. */
function split(text: string): [string, string] | null {
  const all = text.split('\n');
  if (!/^(﻿)?~~~ +selfscribe\s*$/i.test(all[0] ?? '')) return null;
  const close = all.findIndex((l, i) => i > 0 && /^~~~\s*$/.test(l));
  return close < 0 ? null : [`${all.slice(0, close + 1).join('\n')}\n`, all.slice(close + 1).join('\n')];
}

/** The file beside the page, coloured and split as the build does it (examples-page.ts). */
function drawSource(text: string): void {
  const paint = (code: HTMLElement | null, part: string): void => {
    const html = code ? highlightHtml(part, 'selfscribe', { lines: true }) : null;
    if (code && html !== null) code.innerHTML = html;
  };
  const parts = split(text);
  const rules = document.querySelector<HTMLElement>('#ex-rules pre.selfhl-pre');
  const body = document.querySelector<HTMLElement>('#ex-text pre.selfhl-pre');
  if (parts && rules && body) {
    paint(rules.querySelector('code'), parts[0]);
    paint(body.querySelector('code'), parts[1]);
    const first = lineCount(parts[0]) + 1;
    body.style.setProperty('--from', String(first - 1));
    const what = (id: string, from: number, part: string): void => {
      const el = document.querySelector(`#${id} .ex-part-what`);
      if (el?.textContent) el.textContent = el.textContent.replace(/lines \d+–\d+$/, `lines ${from}–${from + lineCount(part) - 1}`);
    };
    what('ex-rules', 1, parts[0]);
    what('ex-text', first, parts[1]);
  } else {
    paint(document.querySelector<HTMLElement>('.ex-source pre.selfhl-pre > code'), text);
  }
  const label = document.querySelector('.ex-source .cb-label');
  if (label?.textContent) label.textContent = label.textContent.replace(/\d+ lines$/, `${lineCount(text)} lines`);
  // Copy takes the file as it is now.
  const kept = document.querySelector('script.ex-text');
  if (kept) kept.textContent = JSON.stringify(text).replace(/</g, '\\u003c');
}

/**
 * The buttons over the file go to its rules or its text, and the one for the part at the top
 * of the panel is pressed.
 */
export function fileJumps(): void {
  const scroller = document.querySelector<HTMLElement>('.ex-source .ex-file-scroll');
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.ex-source .ex-jump'));
  if (!scroller || buttons.length === 0) return;
  const parts = buttons.map((b) => document.getElementById(b.dataset['jump'] ?? '')).filter((p): p is HTMLElement => p !== null);
  // The panel scrolls by itself beside the page; on a narrow screen the page scrolls instead.
  const ownScroll = (): boolean => scroller.scrollHeight > scroller.clientHeight + 1 && getComputedStyle(scroller).overflowY !== 'visible';
  const mark = (): void => {
    const top = ownScroll() ? scroller.getBoundingClientRect().top : 80;
    let current = parts[0];
    for (const p of parts) if (p.getBoundingClientRect().top <= top + 8) current = p;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset['jump'] === current?.id));
  };
  for (const b of buttons) {
    b.addEventListener('click', () => {
      const part = document.getElementById(b.dataset['jump'] ?? '');
      if (!part) return;
      if (ownScroll()) scroller.scrollTo({ top: part.offsetTop, behavior: 'smooth' });
      else part.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  scroller.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('scroll', mark, { passive: true });
  mark();
}

/**
 * Makes the example in `host` (a preview with a declarative shadow root) live over `text`, its
 * file. Returns the edit host its plugins are hydrated with.
 */
export function liveExample(host: HTMLElement, initial: string): EditHost | undefined {
  const root = host.shadowRoot;
  if (!root || !engineRuns) return undefined;
  let text = initial;
  let drawing: Promise<void> = Promise.resolve();
  const plugins = catalog.map((p) => p.name);

  const redraw = async (): Promise<void> => {
    const result = await parseExample(text, plugins);
    const page = root.querySelector<HTMLElement>('.self-page');
    const doc = root.querySelector<HTMLElement>('.self-doc');
    if (!page || !doc) return;
    dispose(root);
    // The build's rule styles sit outside the page; the new ones come inside it.
    for (const s of Array.from(root.children)) if (s.tagName === 'STYLE') s.remove();
    page.className = `self-page ${styleClasses(styleWords(styleValue(result.settings)))}`.trim();
    applyPageVars(page, pageVars(result.settings));
    // Engine HTML: text and attributes escaped, elements and URLs allowlisted (D39, D43).
    doc.innerHTML = previewHtml(result);
    drawSource(text);
    await hydrate(root, { edits });
  };

  const edits: EditHost = {
    read: (_element, file) => Promise.resolve(file === null ? text : null),
    propose: (_element, request) => {
      if (request.file !== null) return Promise.resolve(false);
      const next = applyChanges(text, request);
      if (next === null) return Promise.resolve(false);
      text = next;
      // One redraw after another, each from the text as it is by then.
      drawing = drawing.then(redraw, redraw);
      return Promise.resolve(true);
    },
  };
  return edits;
}

/** The file of the example on this page, which the build writes beside it. */
export function exampleText(): string | null {
  const script = document.querySelector('script.ex-text');
  if (!script?.textContent) return null;
  try {
    const value: unknown = JSON.parse(script.textContent);
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}
