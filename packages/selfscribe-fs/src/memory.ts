/** An in-memory {@link FileStore}; the backing store of zip and gzip workbooks. */

import { copyBytes, decodeText, encodeText } from './io.js';
import { requirePath, canonicalPath } from './path.js';
import type { FileStat, FileStore } from './types.js';

interface Entry {
  bytes: Uint8Array<ArrayBuffer>;
  modified: number;
}

/** Options for {@link MemoryStore}. */
export interface MemoryStoreOptions {
  /** Modification time given to the initial files (default: now). */
  modified?: number;
  /** Clock used for writes (default `Date.now`). */
  now?: () => number;
  /** Paths this store accepts for writing; others throw. Default: every valid path. */
  accept?: (path: string) => boolean;
  /** Called after every successful write or removal. */
  onChange?: (path: string) => void;
}

/** A {@link FileStore} held entirely in memory. Paths are canonicalised like the engine's keys. */
export class MemoryStore implements FileStore {
  private readonly files = new Map<string, Entry>();
  private readonly now: () => number;
  private readonly accept: (path: string) => boolean;
  private readonly onChange: ((path: string) => void) | undefined;

  /**
   * @param files initial files, text or bytes, keyed by path. Paths that are refused by
   *   {@link canonicalPath} are skipped.
   */
  constructor(files: Iterable<[string, string | Uint8Array]> | Record<string, string | Uint8Array> = {}, options: MemoryStoreOptions = {}) {
    this.now = options.now ?? Date.now;
    this.accept = options.accept ?? (() => true);
    this.onChange = options.onChange;
    const modified = options.modified ?? this.now();
    const pairs = Symbol.iterator in files ? (files as Iterable<[string, string | Uint8Array]>) : Object.entries(files);
    for (const [path, content] of pairs) {
      const key = canonicalPath(path);
      if (key === null) continue;
      this.files.set(key, { bytes: toBytes(content), modified });
    }
  }

  async read(path: string): Promise<string | null> {
    const bytes = this.getBytes(path);
    return bytes === null ? null : decodeText(bytes);
  }

  async readBytes(path: string): Promise<Uint8Array | null> {
    const bytes = this.getBytes(path);
    return bytes === null ? null : bytes.slice();
  }

  async write(path: string, text: string): Promise<void> {
    this.writeBytesSync(path, encodeText(text));
  }

  /** Writes raw bytes. */
  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    this.writeBytesSync(path, toBytes(bytes));
  }

  async list(): Promise<string[]> {
    return [...this.files.keys()].sort();
  }

  async stat(path: string): Promise<FileStat | null> {
    const key = canonicalPath(path);
    const entry = key === null ? undefined : this.files.get(key);
    return entry ? { modified: entry.modified, size: entry.bytes.byteLength } : null;
  }

  /** Removes a file. Returns whether it existed. */
  async remove(path: string): Promise<boolean> {
    const key = canonicalPath(path);
    if (key === null || !this.files.delete(key)) return false;
    this.onChange?.(key);
    return true;
  }

  /** Every file with its bytes (not copied: do not mutate) and modification time, sorted by path. */
  snapshot(): { path: string; bytes: Uint8Array<ArrayBuffer>; modified: number }[] {
    return [...this.files.keys()].sort().map((path) => {
      const entry = this.files.get(path) as Entry;
      return { path, bytes: entry.bytes, modified: entry.modified };
    });
  }

  private getBytes(path: string): Uint8Array<ArrayBuffer> | null {
    const key = canonicalPath(path);
    if (key === null) return null;
    return this.files.get(key)?.bytes ?? null;
  }

  private writeBytesSync(path: string, bytes: Uint8Array<ArrayBuffer>): void {
    const key = requirePath(path);
    if (!this.accept(key)) throw new TypeError(`this store cannot hold '${key}'`);
    this.files.set(key, { bytes, modified: this.now() });
    this.onChange?.(key);
  }
}

function toBytes(content: string | Uint8Array): Uint8Array<ArrayBuffer> {
  return typeof content === 'string' ? encodeText(content) : copyBytes(content);
}
