/**
 * Recently opened files, folders and workbooks (06 §5). Handles are stored in IndexedDB
 * (browsers serialise File System Access handles there); access is re-requested on open.
 */

import { ensurePermission } from './io.js';
import type { DirectoryHandleLike, FileHandleLike, PermissionMode } from './types.js';

/** What a recent entry was opened as. */
export type RecentKind = 'file' | 'folder' | 'workbook';

/** One recent entry. */
export interface RecentEntry {
  /** Stable id, for {@link removeRecent}. */
  id: string;
  /** The handle's name at the time it was added. */
  name: string;
  kind: RecentKind;
  handle: FileHandleLike | DirectoryHandleLike;
  /** When it was last opened, milliseconds since the epoch. */
  opened: number;
}

/** Options shared by the recents functions. */
export interface RecentsOptions {
  /** IndexedDB factory. Default: the global `indexedDB`. */
  indexedDB?: IDBFactory;
  /** Database name. Default `selfscribe-fs`. */
  dbName?: string;
  /** Maximum entries kept by {@link addRecent}; the oldest are dropped. Default 20. */
  limit?: number;
  /** Clock. Default `Date.now`. */
  now?: () => number;
}

const STORE = 'recents';

/**
 * Records that a handle was opened. An entry for the same handle (`isSameEntry`, or the same
 * name and kind when the handle cannot compare) is replaced and moves to the top.
 */
export async function addRecent(
  handle: FileHandleLike | DirectoryHandleLike,
  kind: RecentKind,
  options: RecentsOptions = {},
): Promise<RecentEntry> {
  const now = options.now ?? Date.now;
  const limit = Math.max(1, options.limit ?? 20);
  const existing = await listRecents(options);
  const same: string[] = [];
  for (const entry of existing) {
    if (entry.kind === kind && (await sameHandle(entry.handle, handle))) same.push(entry.id);
  }
  const entry: RecentEntry = { id: same[0] ?? newId(), name: handle.name, kind, handle, opened: now() };
  const keep = existing.filter((e) => !same.includes(e.id));
  const drop = [...same.slice(1), ...keep.slice(limit - 1).map((e) => e.id)];
  await withStore(options, 'readwrite', (store) => {
    store.put(entry);
    for (const id of drop) store.delete(id);
  });
  return entry;
}

/** Every recent entry, most recently opened first. */
export async function listRecents(options: RecentsOptions = {}): Promise<RecentEntry[]> {
  let entries: RecentEntry[] = [];
  await withStore(options, 'readonly', (store) => {
    const request = store.getAll();
    request.onsuccess = () => {
      entries = (request.result as RecentEntry[]).filter(isEntry);
    };
  });
  return entries.sort((a, b) => b.opened - a.opened);
}

/** Removes one entry. */
export async function removeRecent(id: string, options: RecentsOptions = {}): Promise<void> {
  await withStore(options, 'readwrite', (store) => {
    store.delete(id);
  });
}

/** Removes every entry. */
export async function clearRecents(options: RecentsOptions = {}): Promise<void> {
  await withStore(options, 'readwrite', (store) => {
    store.clear();
  });
}

/**
 * Makes sure the page may use a recent entry's handle: `queryPermission`, then
 * `requestPermission` if needed (call it from a user gesture, such as the click that picked
 * the entry). Returns whether access was granted.
 */
export async function requestAccess(entry: RecentEntry, mode: PermissionMode = 'readwrite'): Promise<boolean> {
  return ensurePermission(entry.handle, mode);
}

async function sameHandle(a: FileHandleLike | DirectoryHandleLike, b: FileHandleLike | DirectoryHandleLike): Promise<boolean> {
  if (a.kind !== b.kind) return false;
  if (typeof a.isSameEntry === 'function') {
    try {
      return await a.isSameEntry(b);
    } catch {
      // Fall back to names.
    }
  }
  return a.name === b.name;
}

function isEntry(value: unknown): value is RecentEntry {
  const e = value as Partial<RecentEntry> | null;
  return !!e && typeof e.id === 'string' && typeof e.opened === 'number' && !!e.handle;
}

function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function openDb(options: RecentsOptions): Promise<IDBDatabase> {
  const factory = options.indexedDB ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (!factory) return Promise.reject(new Error('IndexedDB is not available'));
  return new Promise((resolve, reject) => {
    const request = factory.open(options.dbName ?? 'selfscribe-fs', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('cannot open IndexedDB'));
    request.onblocked = () => reject(new Error('IndexedDB upgrade blocked'));
  });
}

/** Runs `body` in one transaction and resolves when it commits. */
async function withStore(
  options: RecentsOptions,
  mode: IDBTransactionMode,
  body: (store: IDBObjectStore) => void,
): Promise<void> {
  const db = await openDb(options);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      body(tx.objectStore(STORE));
    });
  } finally {
    db.close();
  }
}
