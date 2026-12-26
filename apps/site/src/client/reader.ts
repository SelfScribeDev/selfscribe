// The reader (read.html): a document opened from the reader's own computer, drawn as its page
// and nothing else. The text comes from a paste, a dropped or chosen file (with the pictures and
// data files beside it), or a share link (`#s=…`, the playground's). The engine runs in a worker
// on this page and the catalog plugins draw in it, as on the Examples page: nothing is uploaded.
// Pictures from the web wait until the reader asks for them, as in the app (D233).

import type { PluginHost } from 'selfscribe-plugins';
import type { SelfscribeWorker, WorkerResult } from 'selfscribe/worker';
import { createWorker } from 'selfscribe/worker';
import { styleClasses, styleValue, styleWords } from 'selfscribe/styles';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual } from '../shared/examples.ts';
import { decodeShareAsync, encodeShareAsync } from '../shared/share-stream.ts';
import { shortenable } from './length.ts';
import { onThemeChange, setupMenu, setupThemeToggle } from './theme.ts';

function need<T extends Element>(sel: string): T {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`reader: missing ${sel}`);
  return e;
}

const main = need<HTMLElement>('.rd');
const start = need<HTMLElement>('#rd-start');
const viewEl = need<HTMLElement>('#rd-view');
const paste = need<HTMLTextAreaElement>('#rd-paste');
const status = need<HTMLElement>('#rd-status');
const fileInput = need<HTMLInputElement>('#rd-file');
const dropZone = need<HTMLElement>('#rd-drop');
const nameEl = need<HTMLElement>('#rd-name');
const problemsButton = need<HTMLButtonElement>('#rd-problems');
const textButton = need<HTMLButtonElement>('#rd-text');
const editLink = need<HTMLAnchorElement>('#rd-edit');
const host = need<HTMLElement>('#rd-page');
const source = need<HTMLElement>('#rd-source');
const sourceCode = need<HTMLElement>('#rd-source pre code');
const diagList = need<HTMLElement>('#rd-diags');
const notes = need<HTMLElement>('#rd-notes');
const webNote = need<HTMLElement>('#rd-web');
const missingNote = need<HTMLElement>('#rd-missing');
const pluginNames = JSON.parse(need<HTMLScriptElement>('#rd-plugins').textContent ?? '[]') as string[];
const pageTitle = document.title;

setupThemeToggle();
setupMenu();

// ---- the page the document is drawn in --------------------------------------------------

/** The reader's own layout of the page: a reading column, and print without the screen's margins. */
const PAGE_CSS = `
:host { display: block; }
.self-page { min-height: calc(100vh - var(--topbar, 60px) - 52px); }
.self-doc.rd-doc { box-sizing: border-box; max-width: calc(var(--doc-measure, 72ch) + 6rem); margin: 0 auto; padding: 2.75rem 3rem 5rem; font-size: 17px; }
/* A title keeps the space above it that the app gives it (a kicker line over it counts on it). */
.rd-doc h1 { margin-top: var(--doc-heading-gap, 1.6em); }
.self-doc.rd-doc > :first-child, .self-doc.rd-doc > style + * { margin-top: 0; }
img[data-rd-missing], img[data-rd-web] { display: inline-block; min-width: 8em; min-height: 3em; padding: 0.5em 0.7em; border: 1px dashed var(--doc-border, var(--border, #ccc)); border-radius: 6px; color: var(--doc-muted, var(--muted, #666)); font-size: 0.85em; }
@media (max-width: 640px) { .self-doc.rd-doc { padding: 1.6rem 1.1rem 3rem; font-size: 16px; } }
@media print {
  .self-page { min-height: 0; }
  .self-doc.rd-doc { max-width: none; margin: 0; padding: 0; }
}`;

const root = host.attachShadow({ mode: 'open' });
const page = document.createElement('div');
page.className = 'self-page';
const docEl = document.createElement('div');
docEl.className = 'self-doc rd-doc';
page.append(docEl);
{
  const style = document.createElement('style');
  style.textContent = PAGE_CSS;
  const links = ['assets/doc.css', 'assets/styles.css'].map((href) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(href, document.baseURI).href;
    return link;
  });
  root.append(...links, style, page);
}

// ---- what is open -----------------------------------------------------------------------

interface Opened {
  text: string;
  /** The engine's name for it: messages, and where its relative files are looked for. */
  path: string;
  /** Its file name, for the bar and Save; null for pasted text. */
  file: string | null;
  from: 'paste' | 'file' | 'link';
}

let current: Opened | null = null;
/** The text files dropped with it, by path: what `use`, `include` and `view:` lines read. */
const texts = new Map<string, string>();
/** Every file dropped with it, by path: pictures and files its links name. */
const blobs = new Map<string, Blob>();
const objectUrls = new Map<string, string>();
/** Web pictures load once the reader asks, for this document only. */
let webAllowed = false;
let lastResult: WorkerResult | null = null;
let shown = 0;
/** The fragment this page wrote itself, so its own hashchange is not a new link. */
let ownHash = '';

const TEXT_FILE = /\.(self|md|markdown|txt|csv|tsv|json|jsonl|flow|svg)$/i;
const DOCUMENT_FILE = /\.(self|md|markdown|txt)$/i;

const baseName = (p: string): string => p.slice(p.lastIndexOf('/') + 1);
const dirOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');

/** `a/b/../c.png` as `a/c.png`; null when it climbs out of the dropped files. */
function normalise(path: string): string | null {
  const out: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else if (part !== '.' && part !== '') out.push(part);
  }
  return out.join('/');
}

/** A map's entry by exact path, else the one file of that name (files dropped without their folder). */
function lookup<T>(map: ReadonlyMap<string, T>, path: string): T | undefined {
  const hit = map.get(path);
  if (hit !== undefined) return hit;
  const name = baseName(path).toLowerCase();
  let found: T | undefined;
  let count = 0;
  for (const [k, v] of map) {
    if (baseName(k).toLowerCase() !== name) continue;
    found = v;
    count++;
  }
  return count === 1 ? found : undefined;
}

function resolveFile(key: string): string | null {
  // `use NAME` of a rulebook is a library key (D72): a dropped NAME.self stands in.
  const hit = key.startsWith('lib:') ? lookup(texts, `${key.slice(4)}.self`) : lookup(texts, key);
  if (hit !== undefined) return hit;
  // A playground link reads the playground's stand-in files, so it draws as it did there.
  return current?.from === 'link' ? resolveVirtual(key) : null;
}

let worker: SelfscribeWorker | null = null;
function engine(): SelfscribeWorker {
  worker ??= createWorker({ resolve: (key) => Promise.resolve(resolveFile(key)) });
  return worker;
}

interface Drawing {
  hydrate: (root: ParentNode) => Promise<unknown>;
  dispose: (root: ParentNode) => number;
  highlight: (code: string) => string | null;
}

/** The document a drawn element belongs to: a grid cell's own, else the open one. */
function pathOf(el: Element): string {
  return el.closest('[data-self-layout-key]')?.getAttribute('data-self-layout-key') ?? current?.path ?? '';
}

/** A dropped text file named from the document `from`, by its path (or its name alone). */
function textFile(from: string, path: string): { key: string; text: string } | null {
  let name = path.trim();
  try {
    name = decodeURIComponent(name);
  } catch {
    // as written
  }
  const key = normalise(`${dirOf(from)}${name}`);
  if (key === null) return null;
  const hit = texts.has(key) ? key : [...texts.keys()].find((k) => baseName(k).toLowerCase() === baseName(key).toLowerCase());
  const text = hit === undefined ? undefined : texts.get(hit);
  return hit === undefined || text === undefined ? null : { key: hit, text };
}

/**
 * What the plugins may ask of this page: the other files dropped with the document. A grid
 * draws the documents it names, a flow block reads its diagram file, a recording plays from its
 * file, and Open shows another document here.
 */
const pluginHost: PluginHost = {
  async loadDocument(el, path) {
    const file = textFile(pathOf(el), path);
    if (!file) return null;
    const r = await engine().parse(file.text, { path: file.key, plugins: pluginNames, defaults: folderRules(file.key) });
    const tpl = document.createElement('template');
    tpl.innerHTML = r.html;
    placeMedia(tpl.content, file.key);
    const title = r.settings.title?.trim() || tpl.content.querySelector('h1')?.textContent?.trim() || baseName(file.key);
    return { key: file.key, title, html: tpl.innerHTML, css: r.css, classes: styleClasses(styleWords(styleValue(r.settings))) };
  },
  async readFile(el, path) {
    return textFile(pathOf(el), path);
  },
  async resolveMedia(el, path) {
    const file = localPath(path, pathOf(el));
    return file === null ? null : objectUrl(file);
  },
  openDocument(key) {
    if (current?.from === 'file' && texts.has(key)) void openFiles(droppedNow(), key);
  },
  hydrateIn(el) {
    void loaded?.hydrate(el);
  },
};

let drawing: Promise<Drawing | null> | null = null;
/** The plugins once they have loaded: what was drawn with them is disposed of without waiting. */
let loaded: Drawing | null = null;
/** The client plugins of the catalog, as the Examples page registers them; loaded on first use. */
function plugins(): Promise<Drawing | null> {
  drawing ??= Promise.all([import('selfscribe/client'), import('selfscribe-plugins')]).then(
    ([client, cat]) => {
      for (const info of cat.catalog) {
        const { settings } = cat.readPlugin(info, () => null);
        try {
          const plugin = info.create({ settings, host: pluginHost });
          client.registerPlugin(plugin);
          // The names it is written with besides its own (D245: `grid` for `layout`), as in the app.
          for (const alias of info.aliases ?? []) client.registerPlugin({ ...plugin, name: alias });
        } catch (error) {
          console.warn(`selfscribe: plugin '${info.name}' failed to start`, error);
        }
      }
      loaded = {
        hydrate: (r: ParentNode) => client.hydrate(r),
        dispose: (r: ParentNode) => client.dispose(r),
        highlight: (code: string) => cat.highlightHtml(code, 'selfscribe', { lines: true }),
      };
      return loaded;
    },
    (error: unknown) => {
      console.warn('selfscribe: the plugins could not be loaded', error);
      return null;
    },
  );
  return drawing;
}

/** Starts the engine and the plugins loading at the first sign of use, so the page is quick to draw. */
let warmed = false;
function warm(): void {
  // Opened from disk, no worker starts (a browser allows one only from a web server): show() says so.
  if (warmed || location.protocol === 'file:') return;
  warmed = true;
  void engine().parse('', { path: 'warm.self' }).catch(() => undefined);
  void plugins();
}
for (const type of ['pointerdown', 'focusin', 'dragenter', 'keydown']) document.addEventListener(type, warm, { once: true, capture: true });

// ---- settings the page reads -------------------------------------------------------------

function settingOf(result: WorkerResult, key: string): string | null {
  let value: string | null = null;
  for (const [k, v] of result.settings.values) if (k === key) value = v;
  return value;
}

const WIDTH = /^(\d{1,4}(?:\.\d+)?)(em|rem|ch|px|mm|cm|in)$/i;
const WIDTH_WORDS: Readonly<Record<string, number>> = { compact: 0.8, narrow: 0.8, normal: 1, reading: 1, wide: 1.6 };

/** `set width` as the column's CSS width (the app's rule: a length, a word, or full). */
function widthOf(value: string | null): string | null {
  const v = (value ?? '').trim().toLowerCase();
  if (v === 'full') return '100%';
  const word = WIDTH_WORDS[v];
  if (word !== undefined) return `calc(var(--measure, 72ch) * ${word})`;
  return WIDTH.test(v) ? v : null;
}

// ---- drawing -----------------------------------------------------------------------------

/**
 * A relative address in the document `from` as a dropped file's path, or null for any other
 * address. One that climbs above the dropped files keeps the rest of its path, so the file can
 * still be found by its name (files dropped without their folder).
 */
function localPath(url: string, from: string): string | null {
  const u = url.trim();
  if (u === '' || /^[a-z][a-z0-9+.-]*:/i.test(u) || /^[#?\\]/.test(u)) return null;
  let path = u.split(/[?#]/, 1)[0] ?? '';
  try {
    path = decodeURIComponent(path);
  } catch {
    // kept as written
  }
  if (path.startsWith('/')) return normalise(path) ?? '';
  return normalise(`${dirOf(from)}${path}`) ?? normalise(path.replace(/^(\.\.?\/)+/, '')) ?? '';
}

function objectUrl(path: string): string | null {
  const blob = blobs.get(path) ?? lookup(blobs, path);
  if (!blob) return null;
  let url = objectUrls.get(path);
  if (!url) {
    url = URL.createObjectURL(blob);
    objectUrls.set(path, url);
  }
  return url;
}

const isWeb = (url: string): boolean => /^(?:https?:)?\/\//i.test(url.trim());

/**
 * Pictures and links before the page shows them: a dropped file's address becomes the file, a
 * picture that is not here and a web picture not yet allowed load nothing (no request leaves the
 * page for them), and web links open beside the page so the document stays open.
 */
function placeMedia(scope: ParentNode, from: string | null = null): { web: number; missing: number } {
  let web = 0;
  let missing = 0;
  for (const el of scope.querySelectorAll<HTMLElement>('img[src], video[src], audio[src], source[src], video[poster]')) {
    const attr = el.hasAttribute('src') ? 'src' : 'poster';
    const url = el.getAttribute(attr) ?? '';
    if (isWeb(url)) {
      if (webAllowed) continue;
      el.setAttribute('data-rd-web', url);
      el.removeAttribute(attr);
      web++;
      continue;
    }
    const path = localPath(url, from ?? pathOf(el));
    if (path === null) continue;
    const found = objectUrl(path);
    if (found) el.setAttribute(attr, found);
    else {
      el.setAttribute('data-rd-missing', url);
      el.removeAttribute(attr);
      missing++;
    }
  }
  for (const a of scope.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = a.getAttribute('href') ?? '';
    if (isWeb(href)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      continue;
    }
    const path = localPath(href, from ?? pathOf(a));
    if (path === null || DOCUMENT_FILE.test(path)) continue;
    const found = objectUrl(path);
    if (found) {
      a.href = found;
      a.target = '_blank';
    }
  }
  return { web, missing };
}

function note(el: HTMLElement, text: string): void {
  el.hidden = text === '';
  const span = el.querySelector('span');
  if (span) span.textContent = text;
  else el.textContent = text;
}

function showNotes(count: { web: number; missing: number }): void {
  const pictures = (n: number): string => (n === 1 ? '1 picture' : `${n} pictures`);
  note(webNote, count.web === 0 ? '' : count.web === 1 ? '1 picture from the web waits until you load it.' : `${pictures(count.web)} from the web wait until you load them.`);
  note(missingNote, count.missing > 0 ? `${pictures(count.missing)} ${count.missing === 1 ? 'is' : 'are'} not here. To see ${count.missing === 1 ? 'it' : 'them'}, drop the document together with its pictures.` : '');
  notes.hidden = webNote.hidden && missingNote.hidden;
}

/** The document's own title: `set title`, else its first heading, else its file name. */
function titleOf(result: WorkerResult): string {
  const set = result.settings.title?.trim();
  if (set) return set;
  const h1 = docEl.querySelector('h1')?.textContent?.trim();
  if (h1) return h1;
  if (current?.file) return current.file.replace(/\.[^.]+$/, '');
  return 'Untitled document';
}

/** The slider in the bar: how long the page is. */
const short = shortenable(need<HTMLElement>('#rd-length'), page, docEl);

/** Draws a parse result into the page (plugins follow in `show`). */
function draw(result: WorkerResult): void {
  const words = styleWords(styleValue(result.settings));
  const cls = `self-page ${styleClasses(words)}`.trim();
  if (page.className !== cls) page.className = cls;
  const width = widthOf(settingOf(result, 'width'));
  if (width) page.style.setProperty('--doc-measure', width);
  else page.style.removeProperty('--doc-measure');
  const lang = settingOf(result, 'lang');
  if (lang) page.lang = lang;
  else page.removeAttribute('lang');
  // Engine HTML: text and attributes escaped, elements and URLs allowlisted (D39, D43). It is
  // parsed in a template first, where nothing loads, so pictures are placed before they fetch.
  const tpl = document.createElement('template');
  tpl.innerHTML = `<style>${result.css.replace(/<\/style/gi, '<\\/style')}</style>${result.html}`;
  showNotes(placeMedia(tpl.content));
  short.wait();
  docEl.replaceChildren(tpl.content);
  const title = titleOf(result);
  document.title = title;
  nameEl.textContent = title;
  const n = result.diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning').length;
  problemsButton.hidden = n === 0;
  problemsButton.textContent = n === 1 ? '1 problem' : `${n} problems`;
}

async function hydrateNow(seq: number): Promise<void> {
  const d = await plugins();
  if (!d || seq !== shown) return;
  await d.hydrate(root);
  if (seq !== shown) return;
  // The slider that shortens it, once what the plugins draw is there and can be left whole.
  short.ready();
  // Plugins draw pictures too (cards with a picture column): their dropped files are placed now.
  placeMedia(docEl);
  host.dataset['drawn'] = 'done';
}

/** A folder's own rules (05 §2): the nearest `selfscribe.self` above the document, as in the app. */
function folderRules(path: string): { key: string; level: 'project' }[] {
  for (let dir = dirOf(path); ; dir = dirOf(dir.slice(0, -1))) {
    const key = `${dir}selfscribe.self`;
    if (key !== path && texts.has(key)) return [{ key, level: 'project' }];
    if (dir === '') return [];
  }
}

function parseOptions(o: Opened) {
  if (o.from === 'link') return { path: EXAMPLE_PATH, vars: { ...EXAMPLE_VARS }, plugins: pluginNames };
  return { path: o.path, plugins: pluginNames, defaults: folderRules(o.path) };
}

async function show(o: Opened): Promise<void> {
  if (location.protocol === 'file:') {
    say('The reader draws a document with the engine, which your browser runs only for a page from a web server, not one opened from disk.', true);
    return;
  }
  const seq = ++shown;
  current = o;
  webAllowed = false;
  engine().invalidate();
  setState('open');
  setTextView(false);
  host.dataset['drawn'] = 'pending';
  nameEl.textContent = o.file ?? 'Opening…';
  let result: WorkerResult;
  try {
    result = await engine().parse(o.text, parseOptions(o));
  } catch (error) {
    if (seq !== shown) return;
    console.error(error);
    setState('empty');
    say('The engine could not start in this browser. It needs WebAssembly.', true);
    return;
  }
  if (seq !== shown) return;
  lastResult = result;
  loaded?.dispose(root);
  draw(result);
  host.dataset['drawn'] = 'html';
  main.dataset['renders'] = String(Number(main.dataset['renders'] ?? '0') + 1);
  window.scrollTo(0, 0);
  void links(o, seq);
  await hydrateNow(seq);
}

/** Draws the open document again (a new theme: charts and diagrams take its colours). */
async function redraw(): Promise<void> {
  if (!current || !lastResult) return;
  const seq = ++shown;
  const y = window.scrollY;
  loaded?.dispose(root);
  draw(lastResult);
  window.scrollTo(0, y);
  await hydrateNow(seq);
}
onThemeChange(() => void redraw());

/** The playground link, and this page's own address for the document. */
async function links(o: Opened, seq: number): Promise<void> {
  let hash = o.from === 'link' ? location.hash.slice(1) : '';
  if (hash === '') {
    try {
      hash = await encodeShareAsync(o.text);
    } catch {
      return;
    }
  }
  if (seq !== shown) return;
  editLink.href = `playground.html#${hash}`;
  // A document on its own can live in the address, so a reload keeps it. One with files beside
  // it cannot (they would not come back), and a very long one is left out of the address.
  if (o.from === 'link') return;
  if (blobs.size <= 1 && hash.length < 64_000) {
    ownHash = `#${hash}`;
    history.replaceState(null, '', ownHash);
  } else if (location.hash) {
    // The address must not keep the document opened before this one.
    ownHash = '';
    history.replaceState(null, '', location.pathname + location.search);
  }
}

// ---- the two states -----------------------------------------------------------------------

function setState(state: 'empty' | 'open'): void {
  main.dataset['state'] = state;
  document.body.dataset['reader'] = state;
  start.hidden = state !== 'empty';
  viewEl.hidden = state !== 'open';
}

let statusTimer = 0;
/** The open view's own message line: the start page's is hidden while a document is open. */
const viewStatus = document.querySelector<HTMLElement>('#rd-view-status');
function say(text: string, sticky = false): void {
  status.textContent = text;
  if (viewStatus) viewStatus.textContent = text;
  window.clearTimeout(statusTimer);
  if (!sticky)
    statusTimer = window.setTimeout(() => {
      status.textContent = '';
      if (viewStatus) viewStatus.textContent = '';
    }, 6000);
}

function clearFiles(): void {
  for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  objectUrls.clear();
  blobs.clear();
  texts.clear();
}

/** Back to the empty page. `keepAddress` when the address already changed (Back). */
function startOver(keepAddress = false): void {
  ++shown;
  loaded?.dispose(root);
  docEl.replaceChildren();
  current = null;
  lastResult = null;
  clearFiles();
  document.title = pageTitle;
  setState('empty');
  if (!keepAddress && location.hash) history.replaceState(null, '', location.pathname + location.search);
  ownHash = '';
  paste.value = '';
  paste.focus();
}

// ---- the text view ------------------------------------------------------------------------

function setTextView(on: boolean): void {
  textButton.setAttribute('aria-pressed', String(on));
  textButton.textContent = on ? 'See the page' : 'See its text';
  host.hidden = on;
  source.hidden = !on;
  viewEl.dataset['show'] = on ? 'text' : 'page';
  if (!on || !current) return;
  const text = current.text;
  const diags = lastResult?.diagnostics.filter((d) => d.severity !== 'info') ?? [];
  diagList.replaceChildren(
    ...diags.map((d) => {
      const li = document.createElement('li');
      li.className = `rd-diag rd-diag-${d.severity}`;
      li.textContent = `Line ${d.line}: ${d.message}`;
      return li;
    }),
  );
  diagList.hidden = diags.length === 0;
  const pre = sourceCode.parentElement;
  sourceCode.textContent = text;
  if (pre) pre.className = 'rd-code';
  // Coloured as the site colours its examples, with line numbers; a very long text stays plain.
  if (text.length > 400_000) return;
  void plugins().then((d) => {
    if (!d || current?.text !== text || source.hidden) return;
    const html = d.highlight(text);
    if (html === null) return;
    sourceCode.className = 'selfhl';
    sourceCode.innerHTML = html;
    if (pre) pre.className = 'rd-code selfhl-pre selfhl-numbered';
  });
}

textButton.addEventListener('click', () => setTextView(textButton.getAttribute('aria-pressed') !== 'true'));
problemsButton.addEventListener('click', () => setTextView(true));

// ---- opening ------------------------------------------------------------------------------

function openText(text: string, from: 'paste' | 'link'): void {
  if (text.trim() === '') {
    say('There is nothing to read yet. Paste a document, or open a file.');
    return;
  }
  clearFiles();
  void show({ text, path: 'document.self', file: null, from });
}

interface Dropped {
  path: string;
  file: File;
}

/** The files dropped with the open document, to open another of them. */
function droppedNow(): Dropped[] {
  return [...blobs].map(([path, blob]) => ({ path, file: blob as File }));
}

/**
 * The document among dropped files: the shallowest, an index or readme first and a folder's
 * rules or workbook list last, `.self` before `.md`.
 */
function pickDocument(files: readonly Dropped[]): Dropped | undefined {
  const docs = files.filter((f) => DOCUMENT_FILE.test(f.path));
  const rank = (f: Dropped): number[] => {
    const name = baseName(f.path).toLowerCase();
    const kind = /\.self$/.test(name) ? 0 : /\.(md|markdown)$/.test(name) ? 1 : 2;
    const role = /^(index|readme|main)\./.test(name) ? 0 : name === 'selfscribe.self' || name === 'workbook.self' ? 2 : 1;
    return [f.path.split('/').length, role, kind];
  };
  return docs.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) if ((ra[i] ?? 0) !== (rb[i] ?? 0)) return (ra[i] ?? 0) - (rb[i] ?? 0);
    return a.path.localeCompare(b.path);
  })[0];
}

async function openFiles(files: readonly Dropped[], chosen?: string): Promise<void> {
  if (files.length === 0) return;
  const doc = chosen ? files.find((f) => f.path === chosen) : pickDocument(files);
  if (!doc) {
    // A screenshot may carry the document it shows (D282).
    const shots = files.filter((f) => f.file.type.startsWith('image/'));
    if (shots.length > 0) {
      const { readPicture } = await import('./shot.ts');
      let part = 0;
      for (const f of shots) {
        const got = await readPicture(f.file);
        if (got && typeof got === 'object') {
          clearFiles();
          await show({ text: got.text, path: 'document.self', file: null, from: 'paste' });
          return;
        }
        if (typeof got === 'number') part = got;
      }
      if (part > 0) {
        say(`This picture shows ${Math.floor(part * 100)}% of the document it carries. Add another screenshot of the page.`);
        return;
      }
    }
    say('None of these is a document. Drop a .self, .md or .txt file, with its pictures and data files if it has any.');
    return;
  }
  clearFiles();
  try {
    for (const f of files) {
      blobs.set(f.path, f.file);
      if (TEXT_FILE.test(f.path)) texts.set(f.path, await f.file.text());
    }
  } catch {
    say('A file could not be read.');
    return;
  }
  const text = texts.get(doc.path) ?? '';
  await show({ text, path: doc.path, file: baseName(doc.path), from: 'file' });
}

/** Every file of a drop, folders included, each with its path inside what was dropped. */
async function droppedFiles(data: DataTransfer): Promise<Dropped[]> {
  // Read while the drop event lasts: afterwards the browser empties the lists.
  const plain = Array.from(data.files).map((file) => ({ path: file.name, file }));
  const entries = Array.from(data.items)
    .filter((i) => i.kind === 'file')
    .map((i) => (typeof i.webkitGetAsEntry === 'function' ? i.webkitGetAsEntry() : null));
  if (entries.length === 0 || entries.some((e) => e === null)) return plain;
  const out: Dropped[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (out.length > 500) return;
    if (entry.isFile) {
      const file = await new Promise<File>((ok, fail) => (entry as FileSystemFileEntry).file(ok, fail));
      out.push({ path: entry.fullPath.replace(/^\/+/, ''), file });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail));
        if (batch.length === 0) break;
        for (const e of batch) await walk(e);
      }
    }
  };
  try {
    for (const e of entries) if (e) await walk(e);
  } catch {
    return plain;
  }
  return out;
}

need<HTMLButtonElement>('#rd-go').addEventListener('click', () => openText(paste.value, 'paste'));
paste.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    openText(paste.value, 'paste');
  }
});
// A paste into the empty box is read at once: that is what the box is for.
paste.addEventListener('paste', () => {
  if (paste.value.trim() !== '') return;
  window.setTimeout(() => openText(paste.value, 'paste'), 0);
});
// A paste anywhere else on the empty page reads it too, a file from the clipboard included.
document.addEventListener('paste', (e) => {
  if (main.dataset['state'] !== 'empty' || e.target === paste || !e.clipboardData) return;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('input, textarea, [contenteditable]')) return;
  const files = Array.from(e.clipboardData.files);
  e.preventDefault();
  if (files.length > 0) void openFiles(files.map((file) => ({ path: file.name, file })));
  else openText(e.clipboardData.getData('text/plain'), 'paste');
});

need<HTMLButtonElement>('#rd-pick').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const files = Array.from(fileInput.files ?? []).map((file) => ({ path: file.webkitRelativePath || file.name, file }));
  fileInput.value = '';
  void openFiles(files);
});

// Dropping anywhere on the page, empty or open: a new drop replaces what is open.
let dragDepth = 0;
// A drag that starts on this page (selected text, a picture) is not a document coming in:
// dropping it must not replace what is open.
let draggingFromHere = false;
document.addEventListener('dragstart', () => (draggingFromHere = true));
document.addEventListener('dragend', () => (draggingFromHere = false));
const carriesSomething = (e: DragEvent): boolean =>
  !draggingFromHere && Array.from(e.dataTransfer?.types ?? []).some((t) => t === 'Files' || t === 'text/plain');
document.addEventListener('dragenter', (e) => {
  if (!carriesSomething(e)) return;
  e.preventDefault();
  dragDepth++;
  dropZone.hidden = false;
});
document.addEventListener('dragover', (e) => {
  if (!carriesSomething(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
});
document.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropZone.hidden = true;
});
document.addEventListener('drop', (e) => {
  dragDepth = 0;
  dropZone.hidden = true;
  const data = e.dataTransfer;
  if (!data || draggingFromHere) return;
  e.preventDefault();
  if (data.files.length > 0) void droppedFiles(data).then((files) => openFiles(files));
  else openText(data.getData('text/plain'), 'paste');
});

// ---- links inside the document --------------------------------------------------------------

root.addEventListener('click', (e) => {
  const a = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement);
  const href = a?.getAttribute('href') ?? '';
  if (!a || href === '') return;
  if (href.startsWith('#')) {
    // A heading of the document: the browser looks for it outside the page's shadow root.
    e.preventDefault();
    let id = href.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // as written
    }
    // Just below the reader's own bar, which sits under the site's and is taller on a phone.
    const target = root.getElementById(id);
    if (target) {
      const bar = document.querySelector('.rd-bar')?.getBoundingClientRect().bottom ?? 0;
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - bar - 12, behavior: 'smooth' });
    }
    return;
  }
  // Another document dropped with this one opens here, with the same files.
  if (!current || current.from !== 'file' || !DOCUMENT_FILE.test(href.split(/[?#]/, 1)[0] ?? '')) return;
  const file = textFile(pathOf(a), href.split(/[?#]/, 1)[0] ?? '');
  if (!file) return;
  e.preventDefault();
  void openFiles(droppedNow(), file.key);
});

need<HTMLButtonElement>('#rd-web-load').addEventListener('click', () => {
  webAllowed = true;
  for (const el of root.querySelectorAll<HTMLElement>('[data-rd-web]')) {
    const url = el.getAttribute('data-rd-web') ?? '';
    el.removeAttribute('data-rd-web');
    el.setAttribute(el.tagName === 'VIDEO' && el.hasAttribute('src') ? 'poster' : 'src', url);
  }
  note(webNote, '');
  notes.hidden = missingNote.hidden;
});

// ---- the bar's actions -------------------------------------------------------------------------

need<HTMLButtonElement>('#rd-print').addEventListener('click', () => {
  setTextView(false);
  window.print();
});

need<HTMLButtonElement>('#rd-reset').addEventListener('click', () => startOver());

// Open in the app hands it the document being read, in the link's fragment (the playground's
// share format, which never reaches a server): the app opens it as a new, unsaved document
// (apps/editor/src/features/start/openLink.ts). Files dropped with it stay here.
const appLink = need<HTMLAnchorElement>('#rd-app');
appLink.addEventListener('click', (e) => {
  if (!current) return;
  e.preventDefault();
  const text = current.text;
  const name = current.file ?? `${(document.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'document').slice(0, 60)}.self`;
  // Opened at once, so the browser allows the new tab; the address follows when it is ready.
  const tab = window.open('about:blank', '_blank');
  void encodeShareAsync(text).then((payload) => {
    const url = `${appLink.href.split('#')[0]}#open=1&n=${encodeURIComponent(name)}&${payload}`;
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else window.location.href = url;
  });
});

need<HTMLButtonElement>('#rd-save').addEventListener('click', () => {
  if (!current) return;
  const name = current.file ?? `${(document.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'document').slice(0, 60)}.self`;
  const url = URL.createObjectURL(new Blob([current.text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
});

// Copy buttons of the code on the empty page.
document.addEventListener('click', (e) => {
  const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('.cb-copy') : null;
  const code = button?.closest('.codeblock')?.querySelector('pre code')?.textContent;
  if (!button || code === undefined || code === null) return;
  const done = (text: string): void => {
    button.textContent = text;
    window.setTimeout(() => (button.textContent = 'Copy'), 1400);
  };
  navigator.clipboard.writeText(code).then(
    () => done('Copied'),
    () => done('Select it and copy'),
  );
});

// ---- the address ------------------------------------------------------------------------------

async function openHash(): Promise<void> {
  if (location.hash === ownHash && current) return;
  if (location.hash.length <= 1) {
    if (current) startOver(true);
    return;
  }
  const text = await decodeShareAsync(location.hash);
  if (text === null) {
    // Not a document: a link to a heading of the open one, or a broken link.
    if (!current) say('The link could not be read. Paste the document instead, or open its file.', true);
    return;
  }
  ownHash = location.hash;
  clearFiles();
  await show({ text, path: EXAMPLE_PATH, file: null, from: 'link' });
}

window.addEventListener('hashchange', () => void openHash());
setState('empty');
if (location.hash.length > 1) void openHash();
