/** {@link FileStore} over a `FileSystemDirectoryHandle`: projects and folder workbooks. */

import { copyBytes, decodeText, encodeText, fileBytes, isNotFound, writeHandle } from './io.js';
import { basename, canonicalPath, dirname, requirePath, splitPath } from './path.js';
import type { DirectoryHandleLike, FileHandleLike, FileStat, FileStore } from './types.js';

/** Options for {@link FolderStore}. */
export interface FolderStoreOptions {
  /**
   * Directories to leave out of {@link FolderStore.list}, by name or by path. Called with the
   * directory's name and its path relative to the root. Default: none skipped.
   */
  skip?: (name: string, path: string) => boolean;
}

/** A {@link FileStore} over a directory handle. Paths are relative to that directory. */
export class FolderStore implements FileStore {
  /** The directory this store reads and writes. */
  readonly handle: DirectoryHandleLike;
  private readonly options: FolderStoreOptions;

  constructor(handle: DirectoryHandleLike, options: FolderStoreOptions = {}) {
    this.handle = handle;
    this.options = options;
  }

  /** The directory's name. */
  get name(): string {
    return this.handle.name;
  }

  async read(path: string): Promise<string | null> {
    const bytes = await this.readBytes(path);
    return bytes === null ? null : decodeText(bytes);
  }

  async readBytes(path: string): Promise<Uint8Array | null> {
    const file = await this.fileHandle(path, false);
    if (file === null) return null;
    try {
      return await fileBytes(await file.getFile());
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async write(path: string, text: string): Promise<void> {
    await this.writeBytes(path, encodeText(text));
  }

  /** Writes raw bytes, creating parent directories. The write is one writable stream. */
  async writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    const key = requirePath(path);
    const file = await this.fileHandle(key, true);
    if (file === null) throw new TypeError(`cannot write '${key}'`);
    await writeHandle(file, copyBytes(bytes));
  }

  async list(): Promise<string[]> {
    const out: string[] = [];
    await this.walk(this.handle, '', out);
    return out.sort();
  }

  async stat(path: string): Promise<FileStat | null> {
    const file = await this.fileHandle(path, false);
    if (file === null) return null;
    try {
      const f = await file.getFile();
      return { modified: f.lastModified, size: f.size };
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  /** Removes a file. Returns whether it existed. */
  async remove(path: string): Promise<boolean> {
    const key = canonicalPath(path);
    if (key === null) return false;
    const dir = await this.directory(dirname(key), false);
    if (dir === null || !dir.removeEntry) return false;
    try {
      await dir.removeEntry(basename(key));
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  /** A store over a subdirectory (for example a folder workbook), or `null` if it is missing. */
  async subfolder(path: string, options: { create?: boolean } = {}): Promise<FolderStore | null> {
    const key = canonicalPath(path);
    if (key === null) return null;
    const dir = await this.directory(key, options.create ?? false);
    return dir === null ? null : new FolderStore(dir, this.options);
  }

  /** The file handle for a path, or `null` when the path is refused or missing. */
  async fileHandle(path: string, create: boolean): Promise<FileHandleLike | null> {
    const key = canonicalPath(path);
    if (key === null) return null;
    const dir = await this.directory(dirname(key), create);
    if (dir === null) return null;
    try {
      return await dir.getFileHandle(basename(key), { create });
    } catch (error) {
      if (!create && isNotFound(error)) return null;
      throw error;
    }
  }

  private async directory(path: string, create: boolean): Promise<DirectoryHandleLike | null> {
    let dir = this.handle;
    if (path === '') return dir;
    for (const name of splitPath(path)) {
      try {
        dir = await dir.getDirectoryHandle(name, { create });
      } catch (error) {
        if (!create && isNotFound(error)) return null;
        throw error;
      }
    }
    return dir;
  }

  private async walk(dir: DirectoryHandleLike, prefix: string, out: string[]): Promise<void> {
    for await (const child of children(dir)) {
      const path = prefix === '' ? child.name : `${prefix}/${child.name}`;
      if (child.kind === 'file') {
        out.push(path);
      } else if (!this.options.skip?.(child.name, path)) {
        await this.walk(child, path, out);
      }
    }
  }
}

/** Iterates a directory's children with `values()`, or `entries()` where that is missing. */
async function* children(dir: DirectoryHandleLike): AsyncGenerator<FileHandleLike | DirectoryHandleLike> {
  if (dir.values) {
    yield* dir.values();
  } else if (dir.entries) {
    for await (const [, child] of dir.entries()) yield child;
  } else {
    throw new TypeError('directory handle cannot be iterated');
  }
}

/** Whether a directory holds a `workbook.self` at its root, which makes it a workbook (05 §3). */
export async function isWorkbookFolder(handle: DirectoryHandleLike): Promise<boolean> {
  try {
    await handle.getFileHandle('workbook.self');
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}
