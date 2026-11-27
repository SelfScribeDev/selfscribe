// Draws a page of the engine's HTML in the browser: every catalog plugin block (charts,
// diagrams, music, maths…) and every data view in it, as the app's export does before it saves
// a page. The command line links it from the pages it writes (`self render --plugins`, `self pdf`):
//
//   <script src="selfscribe-embed/hydrate.js" defer></script>
//
// It is built as one classic script with everything inside (vite.hydrate.config.ts), because
// browsers refuse module scripts and their chunks on pages opened from the disk (file://). So a
// folder of pages works from the disk as well as from any static host. When every block has been
// drawn it marks the page with `data-self-ready` on <html>, which `self pdf` waits for.

import { hydrate, registerPlugin } from 'selfscribe/client';
import { catalog, readPlugin, setFields, viewPageVars, type PluginHost } from 'selfscribe-plugins/core';

/** Set on `<html>` once the page is drawn: `done`, or `timeout` when drawing took too long. */
export const READY_ATTR = 'data-self-ready';
/** Set on `<html>` beside it: the plugins that could not draw a block, comma-separated. */
export const FAILED_ATTR = 'data-self-failed';
/** The element the command line writes the document's `set` values into, as JSON. */
export const SETTINGS_ID = 'selfscribe-settings';

/** How long the page waits for its blocks before it says it is ready anyway. */
const TIMEOUT_MS = 20000;

/** What the command line wrote into the page: `{"values": [[name, value], …], "wait": ms}`. */
function pageData(doc: Document): { values?: unknown; wait?: unknown } {
  const text = doc.getElementById(SETTINGS_ID)?.textContent ?? '';
  if (!text.trim()) return {};
  try {
    const data = JSON.parse(text) as unknown;
    return data && typeof data === 'object' ? (data as { values?: unknown; wait?: unknown }) : {};
  } catch {
    return {};
  }
}

/** The document's `set` values the page carries, else none. */
export function pageSettings(doc: Document): [string, string][] {
  const values = pageData(doc).values;
  if (!Array.isArray(values)) return [];
  return values.filter((v): v is [string, string] => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string');
}

/** How long the page asks to wait for slow blocks (`self pdf --wait`), in milliseconds. */
function pageWait(doc: Document): number | null {
  const wait = pageData(doc).wait;
  return typeof wait === 'number' && Number.isFinite(wait) && wait > 0 ? wait : null;
}

/** What a plugin may ask of a page that is only a page: files beside it, and drawing inside a cell. */
function pageHost(doc: Document): PluginHost {
  return {
    async resolveMedia(_el, path) {
      try {
        return new URL(path, doc.baseURI).href;
      } catch {
        return null;
      }
    },
    hydrateIn(root) {
      void hydrate(root);
    },
  };
}

let registered = false;

/** Registers the catalog's client plugins once, each under its own name and the ones it is written with (`grid`). */
export function registerCatalog(host: PluginHost = {}): void {
  if (registered) return;
  registered = true;
  for (const info of catalog) {
    try {
      const plugin = info.create({ settings: readPlugin(info, () => null).settings, host });
      registerPlugin(plugin);
      for (const alias of info.aliases ?? []) registerPlugin({ ...plugin, name: alias });
    } catch (error) {
      console.warn(`selfscribe: plugin '${info.name}' failed to start`, error);
    }
  }
}

/**
 * A table's first row becomes its header (`thead`), so it is printed again at the top of each
 * page, as the app's export does. The engine makes rows only; the document styles already
 * draw the first row as the header. Tables of one row, tables with a header and plugins' own
 * tables are left alone.
 */
export function headTables(root: ParentNode): void {
  for (const table of Array.from(root.querySelectorAll('table'))) {
    const parts = Array.from(table.children);
    if (parts.some((el) => el.tagName === 'THEAD') || table.closest('[data-self-plugin]')) continue;
    const body = parts.find((el) => el.tagName === 'TBODY') ?? table;
    const rows = Array.from(body.children).filter((el) => el.tagName === 'TR');
    const first = rows[0];
    if (!first || rows.length < 2) continue;
    const head = table.ownerDocument.createElement('thead');
    head.appendChild(first);
    table.insertBefore(head, table.firstChild);
  }
}

const later = (ms: number): Promise<'timeout'> => new Promise((resolve) => setTimeout(() => resolve('timeout'), ms));

/** One frame drawn, or a tenth of a second where frames do not come (a page in the background). */
function frame(win: (Window & typeof globalThis) | null): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => resolve();
    setTimeout(done, 100);
    win?.requestAnimationFrame?.(() => done());
  });
}

export interface HydratePageOptions {
  /**
   * How long to wait for the blocks, in milliseconds, before marking the page ready anyway.
   * Default: what the page asks for (`self pdf --wait`), else 20 seconds.
   */
  timeout?: number;
}

/**
 * Draws every plugin block and data view on the page, then marks it ready. A block's
 * `{{name}}` and a view's money and dates follow the document's `set` lines, when the page
 * carries them.
 */
export async function hydratePage(doc: Document = document, options: HydratePageOptions = {}): Promise<'done' | 'timeout'> {
  const body = doc.body;
  const values = pageSettings(doc);
  if (body && values.length > 0) {
    // As the export does: fields on the document, `set currency` and `set dates` on the page.
    setFields(doc.querySelector('.self-doc') ?? body, values);
    const setting = (key: string): string | null => {
      let found: string | null = null;
      for (const [k, v] of values) if (k === key) found = v;
      return found;
    };
    for (const [k, v] of Object.entries(viewPageVars(setting))) body.style.setProperty(k, v);
  }
  registerCatalog(pageHost(doc));
  let failed: string[] = [];
  const drawn = await Promise.race([
    hydrate(doc).then((r) => {
      failed = r.failed.map((f) => f.plugin);
      return 'done' as const;
    }),
    later(options.timeout ?? pageWait(doc) ?? TIMEOUT_MS),
  ]);
  headTables(doc);
  // The fonts and a frame or two, so what was drawn has its size before anyone prints it.
  try {
    await Promise.race([doc.fonts?.ready, later(3000)]);
  } catch {
    // A page without fonts to wait for.
  }
  await frame(doc.defaultView);
  await frame(doc.defaultView);
  const html = doc.documentElement;
  if (failed.length > 0) html.setAttribute(FAILED_ATTR, [...new Set(failed)].join(','));
  html.setAttribute(READY_ATTR, drawn);
  doc.dispatchEvent(new CustomEvent('selfscribe:ready', { detail: { drawn, failed } }));
  return drawn;
}

// Loaded with a script tag, it draws its page by itself. Imported as a module (a test, a
// bundler), it waits to be asked.
if (typeof document !== 'undefined' && document.currentScript) {
  const go = (): void => void hydratePage(document);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true });
  else go();
}
