// The engine in a Web Worker, the same way the editor runs it (apps/editor/src/engine.ts):
// `selfscribe/worker` starts its worker script, which loads the WASM from next to its glue;
// Vite bundles both through their `new URL(.., import.meta.url)`. One worker per page.
// Imports resolve to the site's stand-in files only (no network, D67).

import { createWorker, type SelfscribeWorker, type WorkerResult } from 'selfscribe/worker';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual } from '../shared/examples.ts';

let worker: SelfscribeWorker | null = null;

function engine(): SelfscribeWorker {
  worker ??= createWorker({ resolve: (key) => Promise.resolve(resolveVirtual(key)) });
  return worker;
}

/**
 * Parses and renders `source` as the site's example document; `plugins` are the client plugins
 * the page will draw (their markers are emitted, D48).
 */
export function parseExample(source: string, plugins?: readonly string[]): Promise<WorkerResult> {
  return engine().parse(source, { path: EXAMPLE_PATH, vars: { ...EXAMPLE_VARS }, ...(plugins ? { plugins: [...plugins] } : {}) });
}
