// `selfscribe/worker`: runs the engine in a Web Worker (06 §2, 06 §7). The main thread keeps
// the file handles and answers the worker's file requests through `resolve`.

import { type FromWorker, type ToWorker, type WorkerParseOptions, type WorkerResult, unpackResult } from './worker-core.js';

export type { PackedResult, WorkerParseOptions, WorkerResult } from './worker-core.js';
export { MAX_ROUNDS } from './worker-core.js';

export interface CreateWorkerOptions {
  /** URL of the worker script; defaults to this package's `worker-script.js`. */
  url?: string | URL;
  /** Loads a file by canonical key (D17); `null` if missing or not allowed (D67). */
  resolve: (key: string) => Promise<string | null>;
  /**
   * The worker found that a result it built from the one before (parsing only what changed)
   * differs from a whole parse: parse the document at `path` again. Rare; see `patch.ts`.
   */
  onStale?: (path: string | null) => void;
}

export interface SelfscribeWorker {
  /** Parses and renders in the worker, resolving imports and includes through `resolve`. */
  parse(source: string | Uint8Array, options?: WorkerParseOptions): Promise<WorkerResult>;
  /** Drops a cached file (after it changed); without a key, drops every cached file. */
  invalidate(key?: string): void;
  /** Stops the worker; pending parses reject. */
  terminate(): void;
}

/** The part of `Worker` that `connectWorker` uses. */
export interface WorkerPort {
  postMessage(msg: ToWorker): void;
  addEventListener(type: 'message', listener: (ev: { data: FromWorker }) => void): void;
  terminate(): void;
}

/** Starts a module worker running the engine. */
export function createWorker(options: CreateWorkerOptions): SelfscribeWorker {
  const worker = options.url
    ? new Worker(options.url, { type: 'module' })
    : new Worker(new URL('./worker-script.js', import.meta.url), { type: 'module' });
  return connectWorker(worker as unknown as WorkerPort, options.resolve, options.onStale);
}

/** Speaks the worker protocol over `port`. Exposed for hosts with their own worker setup. */
export function connectWorker(port: WorkerPort, resolve: (key: string) => Promise<string | null>, onStale?: (path: string | null) => void): SelfscribeWorker {
  const pending = new Map<number, { ok: (r: WorkerResult) => void; fail: (e: Error) => void }>();
  let nextId = 1;
  let closed = false;
  // The rule table of the last result: a result whose rules are the same gets this array
  // (`PackedResult.rulesSame`), so its identity says "nothing changed".
  let lastRules: WorkerResult['rules'] = [];

  const answer = async (id: number, keys: string[]): Promise<void> => {
    const files = await Promise.all(
      keys.map(async (key): Promise<[string, string | null]> => {
        try {
          const text = await resolve(key);
          return [key, typeof text === 'string' ? text : null];
        } catch {
          return [key, null];
        }
      }),
    );
    if (!closed) port.postMessage({ type: 'files', id, files });
  };

  port.addEventListener('message', (ev) => {
    const msg = ev.data;
    if (msg.type === 'need') {
      void answer(msg.id, msg.keys);
      return;
    }
    if (msg.type === 'stale') {
      try {
        onStale?.(msg.path);
      } catch {
        // A host's handler must not break the protocol.
      }
      return;
    }
    // Before anything can drop the message: the worker counts on every result being seen.
    if (msg.type === 'packed') {
      if (msg.packed.rulesSame) msg.packed.rules = lastRules;
      else lastRules = msg.packed.rules;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.type === 'result') p.ok(msg.result);
    else if (msg.type === 'packed') {
      let result: WorkerResult;
      try {
        result = unpackResult(msg.packed);
      } catch (err) {
        p.fail(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      p.ok(result);
    } else p.fail(new Error(msg.message));
  });

  return {
    parse(source, options = {}) {
      if (closed) return Promise.reject(new Error('selfscribe: worker terminated'));
      const id = nextId++;
      return new Promise<WorkerResult>((ok, fail) => {
        pending.set(id, { ok, fail });
        port.postMessage({ type: 'parse', id, source, options });
      });
    },
    invalidate(key) {
      if (!closed) port.postMessage(key === undefined ? { type: 'invalidate' } : { type: 'invalidate', key });
    },
    terminate() {
      if (closed) return;
      closed = true;
      port.terminate();
      for (const p of pending.values()) p.fail(new Error('selfscribe: worker terminated'));
      pending.clear();
    },
  };
}
