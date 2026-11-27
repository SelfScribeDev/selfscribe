/**
 * Workbooks (05 §3): a folder or a `.zip` with `workbook.self` at its root, or a `.gz`
 * single-file workbook. Zip and gzip workbooks are held in memory; `save()` builds the whole
 * archive first and then replaces the file in one write.
 */

import { gunzipSync, gzipSync, unzipSync, zipSync, type Zippable } from 'fflate';
import { saveFileAs } from './files.js';
import { FolderStore, type FolderStoreOptions } from './folder.js';
import { ensurePermission, fileBytes, writeHandle } from './io.js';
import { MemoryStore } from './memory.js';
import { canonicalPath } from './path.js';
import type { DirectoryHandleLike, FileHandleLike, FileLike, FileStore } from './types.js';

/** The file at a workbook's root that lists its documents. */
export const WORKBOOK_MANIFEST = 'workbook.self';

/** How a workbook is stored. */
export type WorkbookKind = 'zip' | 'gz' | 'folder';

/** An open workbook. */
export interface Workbook {
  readonly kind: WorkbookKind;
  /** File name of the archive, or the folder's name. */
  readonly name: string;
  /**
   * The workbook's files, paths relative to its root. For `zip` and `gz` this is a
   * {@link MemoryStore}; writes stay in memory until {@link Workbook.save}. For `folder` it is a
   * {@link FolderStore} and writes go straight to disk.
   */
  readonly store: FileStore;
  /**
   * The path of the workbook's own document: `workbook.self`, or for a `gz` workbook its single
   * entry. The editor parses it with the engine to get the document list.
   */
  readonly manifest: string;
  /** The handle saves go to, `null` until one is known (uploads, new workbooks). */
  readonly handle: FileHandleLike | DirectoryHandleLike | null;
  /** Problems found while opening (skipped zip entries). */
  readonly warnings: readonly string[];
  /** Whether the in-memory store changed since it was opened or last saved (always false for folders). */
  readonly dirty: boolean;
  /**
   * Writes the workbook back. Zip and gzip: builds the archive, then one atomic write to the
   * handle (asking for write permission if needed); with no handle, asks where to save
   * ({@link saveFileAs}, a download without the File System Access API) and keeps the new
   * handle. Resolves `false` if the user cancelled. Folders: nothing to do, resolves `true`.
   */
  save(): Promise<boolean>;
  /** The archive bytes as `save()` would write them. Throws for folders. */
  toBytes(): Uint8Array;
}

/** Something {@link openWorkbook} can open. */
export type WorkbookSource =
  | DirectoryHandleLike
  | FileHandleLike
  | FileLike
  | { name: string; handle: FileHandleLike | null; file: FileLike };

/** Options for {@link openWorkbook}. */
export interface OpenWorkbookOptions extends FolderStoreOptions {
  /** Clock for in-memory writes (default `Date.now`). */
  now?: () => number;
}

/**
 * Opens a workbook from a directory handle (a folder workbook), a file handle, a `File` from an
 * upload, or an `openFile()` result. The format is detected from the content (zip or gzip magic
 * bytes), then from the name (`.zip`, `.gz`). Throws a `TypeError` for other files and an
 * `Error` for corrupt archives. A missing `workbook.self` is not an error: check with
 * `store.read(manifest)` (and {@link isWorkbookFolder} for folders).
 */
export async function openWorkbook(source: WorkbookSource, options: OpenWorkbookOptions = {}): Promise<Workbook> {
  if (isDirectory(source)) {
    return new FolderWorkbook(new FolderStore(source, options));
  }
  let handle: FileHandleLike | null = null;
  let file: FileLike;
  let name: string;
  if (isFileHandle(source)) {
    handle = source;
    file = await source.getFile();
    name = source.name;
  } else if ('file' in source) {
    handle = source.handle;
    file = source.file;
    name = source.name;
  } else {
    file = source;
    name = source.name ?? 'workbook.zip';
  }
  const bytes = await fileBytes(file);
  const kind = detectKind(bytes, name);
  if (kind === 'zip') return ArchiveWorkbook.fromZip(bytes, name, handle, file.lastModified, options.now);
  if (kind === 'gz') return ArchiveWorkbook.fromGzip(bytes, name, handle, file.lastModified, options.now);
  throw new TypeError(`'${name}' is not a zip or gzip workbook`);
}

/** Options for {@link createWorkbook}. */
export interface CreateWorkbookOptions {
  /** Initial files, text or bytes, keyed by path. */
  files?: Record<string, string | Uint8Array>;
  /** Where `save()` writes. Without one, the first save asks. */
  handle?: FileHandleLike | null;
  now?: () => number;
}

/**
 * Creates a new in-memory zip or gzip workbook named `name` (e.g. `plan.zip`, `notes.self.gz`).
 * It starts dirty; nothing is written until `save()`.
 */
export function createWorkbook(kind: 'zip' | 'gz', name: string, options: CreateWorkbookOptions = {}): Workbook {
  const files = Object.entries(options.files ?? {});
  const now = options.now ?? Date.now;
  const workbook =
    kind === 'zip'
      ? new ArchiveWorkbook('zip', name, files, options.handle ?? null, now(), now, WORKBOOK_MANIFEST, '', [])
      : new ArchiveWorkbook('gz', name, files, options.handle ?? null, now(), now, gzipEntryName(name), '', []);
  workbook.markDirty();
  return workbook;
}

class FolderWorkbook implements Workbook {
  readonly kind = 'folder' as const;
  readonly manifest = WORKBOOK_MANIFEST;
  readonly warnings: readonly string[] = [];
  readonly dirty = false;
  readonly store: FolderStore;

  constructor(store: FolderStore) {
    this.store = store;
  }

  get name(): string {
    return this.store.name;
  }

  get handle(): DirectoryHandleLike {
    return this.store.handle;
  }

  async save(): Promise<boolean> {
    return true;
  }

  toBytes(): Uint8Array {
    throw new TypeError('a folder workbook has no archive bytes');
  }
}

class ArchiveWorkbook implements Workbook {
  readonly kind: 'zip' | 'gz';
  readonly manifest: string;
  readonly warnings: readonly string[];
  readonly store: MemoryStore;
  private currentName: string;
  private currentHandle: FileHandleLike | null;
  /** Prefix stripped from every zip entry (a zip of a folder), re-added on save. */
  private readonly prefix: string;
  private changes = 0;
  private savedChanges = 0;

  constructor(
    kind: 'zip' | 'gz',
    name: string,
    files: [string, string | Uint8Array][],
    handle: FileHandleLike | null,
    modified: number,
    now: () => number,
    manifest: string,
    prefix: string,
    warnings: string[],
  ) {
    this.kind = kind;
    this.currentName = name;
    this.currentHandle = handle;
    this.manifest = manifest;
    this.prefix = prefix;
    this.warnings = warnings;
    this.store = new MemoryStore(files, {
      modified,
      now,
      onChange: () => {
        this.changes += 1;
      },
      ...(kind === 'gz' ? { accept: (path: string) => path === manifest } : {}),
    });
  }

  static fromZip(
    bytes: Uint8Array,
    name: string,
    handle: FileHandleLike | null,
    modified: number,
    now?: () => number,
  ): ArchiveWorkbook {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch (error) {
      throw new Error(`cannot read zip '${name}': ${message(error)}`);
    }
    const warnings: string[] = [];
    const files: [string, Uint8Array][] = [];
    for (const [raw, data] of Object.entries(entries)) {
      if (raw.endsWith('/')) continue; // directory entry
      const key = canonicalPath(raw.replace(/\\/g, '/'));
      if (key === null) {
        warnings.push(`skipped zip entry '${raw}'`);
        continue;
      }
      files.push([key, data]);
    }
    const prefix = folderPrefix(files.map(([path]) => path));
    const stripped = files.map(([path, data]): [string, Uint8Array] => [path.slice(prefix.length), data]);
    return new ArchiveWorkbook('zip', name, stripped, handle, modified, now ?? Date.now, WORKBOOK_MANIFEST, prefix, warnings);
  }

  static fromGzip(
    bytes: Uint8Array,
    name: string,
    handle: FileHandleLike | null,
    modified: number,
    now?: () => number,
  ): ArchiveWorkbook {
    let data: Uint8Array;
    try {
      data = gunzipSync(bytes);
    } catch (error) {
      throw new Error(`cannot read gzip '${name}': ${message(error)}`);
    }
    const entry = gzipEntryName(name);
    return new ArchiveWorkbook('gz', name, [[entry, data]], handle, modified, now ?? Date.now, entry, '', []);
  }

  get name(): string {
    return this.currentName;
  }

  get handle(): FileHandleLike | null {
    return this.currentHandle;
  }

  get dirty(): boolean {
    return this.changes !== this.savedChanges;
  }

  markDirty(): void {
    this.changes += 1;
  }

  toBytes(): Uint8Array<ArrayBuffer> {
    const entries = this.store.snapshot();
    if (this.kind === 'gz') {
      const entry = entries.find((e) => e.path === this.manifest);
      return gzipSync(entry?.bytes ?? new Uint8Array(0), { level: 9, mtime: zipTime(entry?.modified ?? Date.now()), filename: this.manifest });
    }
    const zippable: Zippable = {};
    for (const { path, bytes, modified } of entries) {
      zippable[this.prefix + path] = [bytes, { level: storedExtension(path) ? 0 : 6, mtime: zipTime(modified) }];
    }
    return zipSync(zippable);
  }

  async save(): Promise<boolean> {
    const changes = this.changes;
    // Build the complete archive before touching the file: a failure here writes nothing.
    const bytes = this.toBytes();
    if (this.currentHandle) {
      if (!(await ensurePermission(this.currentHandle, 'readwrite'))) {
        const error = new Error(`write permission denied for '${this.currentName}'`);
        error.name = 'NotAllowedError';
        throw error;
      }
      await writeHandle(this.currentHandle, bytes);
    } else {
      const saved = await saveFileAs(bytes, this.currentName, {
        mime: this.kind === 'zip' ? 'application/zip' : 'application/gzip',
      });
      if (saved === null) return false;
      this.currentHandle = saved.handle;
      this.currentName = saved.name;
    }
    this.savedChanges = changes;
    return true;
  }
}

function detectKind(bytes: Uint8Array, name: string): 'zip' | 'gz' | null {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05) && (bytes[3] === 0x04 || bytes[3] === 0x06)) {
    return 'zip';
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return 'gz';
  const lower = name.toLowerCase();
  if (lower.endsWith('.zip')) return 'zip';
  if (lower.endsWith('.gz')) return 'gz';
  return null;
}

/**
 * A zip made by compressing a folder has every entry under one top-level directory. When the
 * root has no `workbook.self` but that directory does, the directory is the workbook root.
 */
function folderPrefix(paths: string[]): string {
  if (paths.length === 0 || paths.includes(WORKBOOK_MANIFEST)) return '';
  const first = paths[0] as string;
  const slash = first.indexOf('/');
  if (slash < 0) return '';
  const prefix = first.slice(0, slash + 1);
  if (!paths.every((p) => p.startsWith(prefix))) return '';
  return paths.includes(prefix + WORKBOOK_MANIFEST) ? prefix : '';
}

/** The single entry of a gzip workbook: its file name without `.gz` (`notes.self.gz` is `notes.self`). */
export function gzipEntryName(name: string): string {
  const base = name.slice(name.lastIndexOf('/') + 1);
  const stripped = base.toLowerCase().endsWith('.gz') ? base.slice(0, -3) : base;
  return canonicalPath(stripped) ?? WORKBOOK_MANIFEST;
}

const STORED = /\.(png|jpe?g|gif|webp|avif|zip|gz|br|zst|woff2?|mp[34]|webm|pdf)$/i;

function storedExtension(path: string): boolean {
  return STORED.test(path);
}

/** Zip timestamps are DOS times, valid 1980-2099; clamp so odd clocks cannot break a save. */
function zipTime(ms: number): number {
  const min = Date.UTC(1980, 0, 2);
  const max = Date.UTC(2099, 11, 30);
  return Math.min(max, Math.max(min, ms));
}

function isDirectory(source: WorkbookSource): source is DirectoryHandleLike {
  return (source as { kind?: unknown }).kind === 'directory';
}

function isFileHandle(source: WorkbookSource): source is FileHandleLike {
  return (source as { kind?: unknown }).kind === 'file' && typeof (source as FileHandleLike).getFile === 'function';
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
