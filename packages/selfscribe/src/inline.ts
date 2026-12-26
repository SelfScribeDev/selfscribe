// `selfscribe/inline`: the worker's protocol without a worker. For a page that cannot start one,
// such as a single `.html` file opened from a disk: the engine runs on the page's own thread and
// answers exactly as `createWorker` does.

import { init } from './core.js';
import type { WasmSource } from './types.js';
import { createWorkerHandler, type FromWorker, type ToWorker } from './worker-core.js';
import { connectWorker, type SelfscribeWorker, type WorkerPort } from './worker.js';

export type { SelfscribeWorker } from './worker.js';
export type { WorkerParseOptions, WorkerResult } from './worker-core.js';

export interface CreateInlineOptions {
  /** The engine: its bytes, a `Response` or a URL (see `init`). */
  wasm?: WasmSource;
  /** Loads a file by canonical key (D17); `null` if missing. */
  resolve: (key: string) => Promise<string | null>;
  /** As `createWorker`'s. */
  onStale?: (path: string | null) => void;
}

/** The engine on this thread, spoken to like a worker. */
export function createInline(options: CreateInlineOptions): SelfscribeWorker {
  const listeners: ((ev: { data: FromWorker }) => void)[] = [];
  let open = true;
  const handle = createWorkerHandler((data) => {
    // Not inside the caller's turn: a message never comes back before `postMessage` returns.
    queueMicrotask(() => {
      if (open) for (const l of listeners) l({ data });
    });
  }, init(options.wasm));
  const port: WorkerPort = {
    postMessage(msg: ToWorker) {
      setTimeout(() => open && void handle(msg), 0);
    },
    addEventListener: (_type, listener) => void listeners.push(listener),
    terminate: () => void (open = false),
  };
  return connectWorker(port, options.resolve, options.onStale);
}
