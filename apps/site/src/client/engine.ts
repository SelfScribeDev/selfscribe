// The engine in a Web Worker, the same way the editor runs it (apps/editor/src/engine.ts):
// `selfscribe/worker` starts its worker script, which loads the WASM from next to its glue;
// Vite bundles both through their `new URL(.., import.meta.url)`. One worker per page.
// Imports resolve to the site's stand-in files only (no network, D67).

import { createWorker, type SelfscribeWorker, type WorkerResult } from 'selfscribe/worker';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual } from '../shared/examples.ts';

let worker: SelfscribeWorker | null = null;

/**
 * Whether the engine can start here. A page opened from disk cannot: a browser runs a worker only
 * from a web server. Such a page shows what was drawn when the site was built, and says why the
 * rest waits (the `is-file` rules in site.css).
 */
export const engineRuns = typeof location === 'undefined' || location.protocol !== 'file:';

function engine(): SelfscribeWorker {
  worker ??= createWorker({ resolve: (key) => Promise.resolve(resolveVirtual(key)) });
  return worker;
}

/**
 * Parses and renders `source` as the site's example document; `plugins` are the client plugins
 * the page will draw (their markers are emitted, D48).
 */
export function parseExample(source: string, plugins?: readonly string[]): Promise<WorkerResult> {
  // Never settles from disk: the editor keeps its text and the page what was drawn.
  if (!engineRuns) return new Promise<WorkerResult>(() => undefined);
  return engine().parse(source, { path: EXAMPLE_PATH, vars: { ...EXAMPLE_VARS }, ...(plugins ? { plugins: [...plugins] } : {}) });
}
