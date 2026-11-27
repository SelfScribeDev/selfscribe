/**
 * A synchronous import resolver (D17) over an asynchronous {@link FileStore}.
 *
 * The engine calls `resolver(key)` synchronously during a parse. Browsers read files
 * asynchronously, so the host keeps a cache: it prefetches the keys it knows about, parses,
 * reads the unresolved keys from `document.imports` (or {@link Resolver.misses}), prefetches
 * those and parses again.
 */

import { canonicalPath } from './path.js';
import type { FileStore } from './types.js';

/** The object returned by {@link createResolver}. */
export interface Resolver {
  /**
   * The engine resolver: the cached text for a key, or `null` when the key is not cached, the
   * file does not exist, or the key is refused (a `..` segment, D67, or a remote URL).
   */
  resolver: (key: string) => string | null;
  /** Reads the given keys into the cache (keys already cached are not read again). */
  prefetch(keys: Iterable<string>): Promise<void>;
  /** Drops one key from the cache (after the file changed), or every key when called with none. */
  invalidate(key?: string): void;
  /**
   * The canonical keys `resolver` was asked for that were neither cached nor known to be missing,
   * since the last call. Clears the list. Prefetch these and parse again.
   */
  misses(): string[];
  /** Whether a key is cached (as text or as known missing). */
  has(key: string): boolean;
}

/**
 * Creates a {@link Resolver} for a store. Keys are canonicalised like the engine's (leading `/`
 * and `.` segments dropped); keys with a `..` segment are refused and never reach the store.
 */
export function createResolver(store: FileStore): Resolver {
  const cache = new Map<string, string | null>();
  const inflight = new Map<string, Promise<void>>();
  const missed = new Set<string>();
  /** Bumped per key on invalidate, so a read that started before it is not cached. */
  const generation = new Map<string, number>();
  let epoch = 0;

  const gen = (key: string): string => `${epoch}:${generation.get(key) ?? 0}`;

  const load = (key: string): Promise<void> => {
    const pending = inflight.get(key);
    if (pending) return pending;
    const started = gen(key);
    const promise = store
      .read(key)
      .then(
        (text) => {
          if (gen(key) === started) cache.set(key, text);
        },
        () => {
          // An unreadable file resolves like a missing one; the engine reports the import.
          if (gen(key) === started) cache.set(key, null);
        },
      )
      .finally(() => {
        if (inflight.get(key) === promise) inflight.delete(key);
      });
    inflight.set(key, promise);
    return promise;
  };

  return {
    resolver(key: string): string | null {
      const canonical = canonicalPath(key);
      if (canonical === null) return null;
      const hit = cache.get(canonical);
      if (hit !== undefined) return hit;
      missed.add(canonical);
      return null;
    },

    async prefetch(keys: Iterable<string>): Promise<void> {
      const loads: Promise<void>[] = [];
      for (const key of keys) {
        const canonical = canonicalPath(key);
        if (canonical === null || cache.has(canonical)) continue;
        loads.push(load(canonical));
      }
      await Promise.all(loads);
    },

    invalidate(key?: string): void {
      if (key === undefined) {
        epoch += 1;
        generation.clear();
        cache.clear();
        inflight.clear();
        return;
      }
      const canonical = canonicalPath(key);
      if (canonical === null) return;
      generation.set(canonical, (generation.get(canonical) ?? 0) + 1);
      cache.delete(canonical);
      inflight.delete(canonical);
    },

    misses(): string[] {
      const out = [...missed].filter((key) => !cache.has(key));
      missed.clear();
      return out;
    },

    has(key: string): boolean {
      const canonical = canonicalPath(key);
      return canonical !== null && cache.has(canonical);
    },
  };
}
