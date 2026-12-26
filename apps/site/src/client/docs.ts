// Entry for the documentation pages: theme toggle, copy buttons, cross-reference links and
// "Try it" on Selfscribe examples (the editor code loads on first use).

import { XREF, xrefHref } from '../shared/links.ts';
import { setupMenu, setupThemeToggle } from './theme.ts';
import { setupDownloads } from './downloads.ts';

type LiveModule = typeof import('./live-block.ts');
let liveModule: Promise<LiveModule> | null = null;
const loadLive = (): Promise<LiveModule> => (liveModule ??= import('./live-block.ts'));

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API unavailable (insecure context): fall back to a hidden textarea.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

function flash(button: HTMLElement, text: string): void {
  const old = button.dataset['label'] ?? button.textContent ?? '';
  button.dataset['label'] = old;
  button.textContent = text;
  window.setTimeout(() => {
    button.textContent = old;
  }, 1400);
}

function setupCodeBlocks(): void {
  document.addEventListener('click', (ev) => {
    const target = ev.target instanceof Element ? ev.target : null;
    const copy = target?.closest<HTMLButtonElement>('.cb-copy');
    const tryIt = target?.closest<HTMLButtonElement>('.cb-try');
    const fig = (copy ?? tryIt)?.closest<HTMLElement>('.codeblock');
    if (!fig) return;
    if (copy) {
      void (async () => {
        // An example's file is in two parts on the page; the whole file is kept beside it.
        const whole = fig.classList.contains('ex-file') ? document.querySelector('script.ex-text')?.textContent : null;
        const text = whole ? (JSON.parse(whole) as string) : liveModule ? (await liveModule).currentText(fig) : (fig.querySelector('pre code')?.textContent ?? '');
        flash(copy, (await copyText(text)) ? 'Copied' : 'Copy failed');
      })();
    } else if (tryIt) {
      tryIt.disabled = true;
      void loadLive()
        .then((m) => (m.isOpen(fig) ? m.closeLive(fig) : m.openLive(fig)))
        .catch((err: unknown) => {
          console.error(err);
          flash(tryIt, 'Could not load the editor');
        })
        .finally(() => {
          tryIt.disabled = false;
        });
    }
  });
}

/** Turns "02 §4" and "D41" in prose into links (not inside code, links or headings). */
function linkify(): void {
  const root = document.querySelector('.self-doc');
  const max = Number(document.body.dataset['maxDecision'] ?? '0');
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest('a, pre, code, h1, h2, h3, h4, h5, h6, .h-wrap, template') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n instanceof Text) nodes.push(n);
  const here = location.pathname.slice(location.pathname.lastIndexOf('/') + 1) || 'index.html';
  for (const node of nodes) {
    const text = node.data;
    XREF.lastIndex = 0;
    let m: RegExpExecArray | null;
    let last = 0;
    const frag = document.createDocumentFragment();
    while ((m = XREF.exec(text))) {
      const href = xrefHref(m, max);
      if (!href) continue;
      frag.append(text.slice(last, m.index));
      const a = document.createElement('a');
      a.className = 'xref';
      a.href = href.startsWith(`${here}#`) ? href.slice(here.length) : href;
      a.textContent = m[0];
      frag.append(a);
      last = m.index + m[0].length;
    }
    if (last === 0) continue;
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

/**
 * Every built page (a card's picture, a demo's page, a guide example) sits in a declarative
 * shadow root. A browser without them (Firefox before 123, Safari before 16.4) leaves the
 * `<template shadowrootmode>` inert, and the page empty: attach each one by hand there.
 */
function declarativeShadows(): void {
  if ('shadowRootMode' in HTMLTemplateElement.prototype) return;
  for (const t of Array.from(document.querySelectorAll<HTMLTemplateElement>('template[shadowrootmode]'))) {
    const host = t.parentElement;
    if (!host || host.shadowRoot) continue;
    const root = host.attachShadow({ mode: t.getAttribute('shadowrootmode') === 'closed' ? 'closed' : 'open' });
    root.appendChild(t.content);
    t.remove();
  }
}

declarativeShadows();
setupThemeToggle();
setupMenu();
void setupDownloads();
setupCodeBlocks();
linkify();
