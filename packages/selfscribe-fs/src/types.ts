/**
 * Structural types for the File System Access API and the store interface.
 *
 * The DOM library in TypeScript does not describe every part of the File System Access API
 * that browsers ship (directory iteration, permission methods, pickers), and tests need
 * in-memory fakes. So this package talks to handles through the small structural
 * interfaces below. Real `FileSystemFileHandle` and `FileSystemDirectoryHandle` objects are
 * assignable to them.
 */

/** Permission mode for a handle, as in the File System Access API. */
export type PermissionMode = 'read' | 'readwrite';

/** Result of `queryPermission` / `requestPermission`. */
export type PermissionStateLike = 'granted' | 'denied' | 'prompt';

/** The part of a `File` this package reads. */
export interface FileLike {
  readonly name?: string;
  readonly lastModified: number;
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** The part of a `FileSystemWritableFileStream` this package uses. */
export interface WritableLike {
  write(data: string | Blob | ArrayBuffer | ArrayBufferView<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort?(reason?: unknown): Promise<void>;
}

/** Members common to file and directory handles. */
export interface HandleLike {
  readonly kind: 'file' | 'directory';
  readonly name: string;
  isSameEntry?(other: HandleLike): Promise<boolean>;
  queryPermission?(descriptor?: { mode?: PermissionMode }): Promise<PermissionStateLike>;
  requestPermission?(descriptor?: { mode?: PermissionMode }): Promise<PermissionStateLike>;
}

/** A `FileSystemFileHandle`, structurally. */
export interface FileHandleLike extends HandleLike {
  readonly kind: 'file';
  getFile(): Promise<FileLike>;
  createWritable(options?: { keepExistingData?: boolean }): Promise<WritableLike>;
}

/** A `FileSystemDirectoryHandle`, structurally. */
export interface DirectoryHandleLike extends HandleLike {
  readonly kind: 'directory';
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>;
  removeEntry?(name: string, options?: { recursive?: boolean }): Promise<void>;
  /** Present in every browser that ships the API; absent from TypeScript's DOM types. */
  values?(): AsyncIterable<FileHandleLike | DirectoryHandleLike>;
  /** Fallback iteration when `values` is missing. */
  entries?(): AsyncIterable<[string, FileHandleLike | DirectoryHandleLike]>;
}

/** Metadata returned by {@link FileStore.stat}. */
export interface FileStat {
  /** Last modification time, milliseconds since the epoch. */
  modified: number;
  /** Size in bytes. */
  size: number;
}

/**
 * A tree of text files addressed by `/`-separated paths relative to the store root
 * (no leading `/`, no `.` or `..` segments). Folders, zip workbooks, gzip workbooks and
 * in-memory stores all implement it.
 */
export interface FileStore {
  /** The text of a file (UTF-8, decoded lossily, BOM kept), or `null` if it does not exist. */
  read(path: string): Promise<string | null>;
  /** Writes a file, creating parent folders as needed. Throws on an invalid path. */
  write(path: string, text: string): Promise<void>;
  /** Every file path in the store, sorted. Directories are not listed. */
  list(): Promise<string[]>;
  /** Metadata of a file, or `null` if it does not exist. */
  stat(path: string): Promise<FileStat | null>;
  /** The raw bytes of a file, or `null` if it does not exist. */
  readBytes?(path: string): Promise<Uint8Array | null>;
  /** Writes raw bytes (images and media pasted into a project, D85), creating parent folders. */
  writeBytes?(path: string, bytes: Uint8Array): Promise<void>;
}
