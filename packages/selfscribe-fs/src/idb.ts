/**
 * `IdbStore`: a {@link FileStore} kept in IndexedDB, for app data that must survive reloads
 * in a browser: the saved rulebook library (D72) and `preferences.self`. Text only.
 */

import { canonicalPath, requirePath } from './path.js';
import type { FileStat, FileStore } from './types.js';

/** Options for {@link IdbStore.open}. */
export interface IdbStoreOptions {
  /** Database name (default `selfscribe-app`). */
  dbName?: string;
  /** The IndexedDB factory (default `globalThis.indexedDB`; tests pass `fake-indexeddb`). */
  indexedDB?: IDBFactory;
  /** Clock for modification times. */
  now?: () => number;
}

interface Row {
  path: string;
  text: string;
  modified: number;
}

const STORE = 'files';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

/** A persistent text {@link FileStore} in IndexedDB. */
export class IdbStore implements FileStore {
  private constructor(
    private readonly db: IDBDatabase,
    private readonly now: () => number,
  ) {}

  /** Opens (creating if needed) the store. Throws if IndexedDB is unavailable. */
  static async open(options: IdbStoreOptions = {}): Promise<IdbStore> {
    const factory = options.indexedDB ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    if (!factory) throw new Error('IndexedDB is not available');
    const req = factory.open(options.dbName ?? 'selfscribe-app', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'path' });
    };
    const db = await request(req);
    return new IdbStore(db, options.now ?? Date.now);
  }

  private tx(mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(STORE, mode).objectStore(STORE);
  }

  async read(path: string): Promise<string | null> {
    const key = canonicalPath(path);
    if (key === null) return null;
    const row = (await request(this.tx('readonly').get(key))) as Row | undefined;
    return row ? row.text : null;
  }

  async write(path: string, text: string): Promise<void> {
    const key = requirePath(path);
    const row: Row = { path: key, text, modified: this.now() };
    await request(this.tx('readwrite').put(row));
  }

  async list(): Promise<string[]> {
    const keys = (await request(this.tx('readonly').getAllKeys())) as IDBValidKey[];
    return keys.filter((k): k is string => typeof k === 'string').sort();
  }

  async stat(path: string): Promise<FileStat | null> {
    const key = canonicalPath(path);
    if (key === null) return null;
    const row = (await request(this.tx('readonly').get(key))) as Row | undefined;
    return row ? { modified: row.modified, size: new TextEncoder().encode(row.text).length } : null;
  }

  /** Deletes a file; missing files are fine. */
  async remove(path: string): Promise<void> {
    const key = canonicalPath(path);
    if (key === null) return;
    await request(this.tx('readwrite').delete(key));
  }

  /** Renames a file (overwriting `to`). Returns false if `from` does not exist. */
  async rename(from: string, to: string): Promise<boolean> {
    const text = await this.read(from);
    if (text === null) return false;
    await this.write(to, text);
    if (requirePath(from) !== requirePath(to)) await this.remove(from);
    return true;
  }

  /** Closes the database connection. */
  close(): void {
    this.db.close();
  }
}
