/**
 * Opening and saving single files and folders: the File System Access pickers where the
 * browser has them, an `<input type=file>` upload and an `<a download>` link where it does not.
 */

import { FolderStore, type FolderStoreOptions } from './folder.js';
import { copyBytes, ensurePermission, isAbort, writeHandle } from './io.js';
import { MemoryStore } from './memory.js';
import type { DirectoryHandleLike, FileHandleLike, FileLike, PermissionMode } from './types.js';

/** A file type filter for the pickers, as in `showOpenFilePicker({ types })`. */
export interface PickerType {
  description?: string;
  /** MIME type to extensions, e.g. `{ 'text/plain': ['.self', '.md'] }`. */
  accept: Record<string, string[]>;
}

/** Picker filters for Selfscribe documents and workbooks. */
export const SELFSCRIBE_TYPES: PickerType[] = [
  { description: 'Selfscribe documents', accept: { 'text/plain': ['.self', '.md', '.txt'] } },
  { description: 'Workbooks', accept: { 'application/zip': ['.zip'], 'application/gzip': ['.gz'] } },
];

/** Options for {@link openFile}. */
export interface OpenFileOptions {
  /** File type filters. Default: any file. */
  types?: PickerType[];
  /** Picker id, so the browser remembers the last directory per purpose. */
  id?: string;
}

/** A file the user picked. */
export interface OpenedFile {
  /** The file name (no directories). */
  name: string;
  /** The handle to save back to, or `null` when the file came from an upload fallback. */
  handle: FileHandleLike | null;
  /** The file's content. */
  file: FileLike;
}

/** Where {@link saveFileAs} put the data. */
export interface SavedFile {
  /** The chosen (or suggested, for downloads) file name. */
  name: string;
  /** The new handle, or `null` when the data was offered as a download. */
  handle: FileHandleLike | null;
}

/** Options for {@link saveFileAs}. */
export interface SaveFileAsOptions {
  types?: PickerType[];
  id?: string;
  /** MIME type of the download fallback's blob. Default `text/plain` for text, else `application/octet-stream`. */
  mime?: string;
}

/** Options for {@link openFolder}. */
export interface OpenFolderOptions extends FolderStoreOptions {
  /** Permission requested with the picker. Default `readwrite`. */
  mode?: PermissionMode;
  id?: string;
}

/** Thrown when an operation needs the File System Access API and the browser lacks it. */
export class FsUnsupportedError extends Error {
  override readonly name = 'FsUnsupportedError';
  constructor(what: string) {
    super(`${what} is not supported in this environment`);
  }
}

interface PickerGlobals {
  showOpenFilePicker?: (options?: object) => Promise<FileHandleLike[]>;
  showSaveFilePicker?: (options?: object) => Promise<FileHandleLike>;
  showDirectoryPicker?: (options?: object) => Promise<DirectoryHandleLike>;
  document?: Document;
}

function globals(): PickerGlobals {
  return globalThis as unknown as PickerGlobals;
}

/** Which File System Access pickers this environment has. */
export function fileSystemAccessSupport(): { open: boolean; save: boolean; directory: boolean } {
  const g = globals();
  return {
    open: typeof g.showOpenFilePicker === 'function',
    save: typeof g.showSaveFilePicker === 'function',
    directory: typeof g.showDirectoryPicker === 'function',
  };
}

/**
 * Lets the user pick one file. Uses `showOpenFilePicker` when available, else an
 * `<input type=file>` (the result then has no handle). Resolves `null` when the user cancels.
 * (Browsers without the input's `cancel` event leave a cancelled upload pending forever.)
 */
export async function openFile(options: OpenFileOptions = {}): Promise<OpenedFile | null> {
  const g = globals();
  if (typeof g.showOpenFilePicker === 'function') {
    try {
      const [handle] = await g.showOpenFilePicker(pickerOptions(options.types, options.id, { multiple: false }));
      if (!handle) return null;
      return { name: handle.name, handle, file: await handle.getFile() };
    } catch (error) {
      if (isAbort(error)) return null;
      if (!isSecurity(error)) throw error;
      // Cross-origin iframes may not show pickers: fall through to the upload.
    }
  }
  const files = await pickWithInput(acceptList(options.types), false);
  const file = files?.[0];
  return file ? { name: file.name, handle: null, file } : null;
}

/**
 * Writes the whole file behind a handle (asking for write permission first if needed). The write
 * is atomic: the file changes only when the stream closes. Throws if permission is denied.
 * For files without a handle (from the upload fallback), use {@link saveFileAs}.
 */
export async function saveFile(handle: FileHandleLike, data: string | Uint8Array): Promise<void> {
  if (!(await ensurePermission(handle, 'readwrite'))) {
    throw permissionDenied(handle.name);
  }
  await writeHandle(handle, typeof data === 'string' ? data : copyBytes(data));
}

/**
 * Asks where to save and writes the data there. Uses `showSaveFilePicker` when available and
 * returns the new handle; otherwise offers the data as a download named `suggestedName`
 * (handle `null`). Resolves `null` when the user cancels the picker.
 */
export async function saveFileAs(
  data: string | Uint8Array,
  suggestedName: string,
  options: SaveFileAsOptions = {},
): Promise<SavedFile | null> {
  const g = globals();
  if (typeof g.showSaveFilePicker === 'function') {
    let handle: FileHandleLike | undefined;
    try {
      handle = await g.showSaveFilePicker({ ...pickerOptions(options.types, options.id), suggestedName });
    } catch (error) {
      if (isAbort(error)) return null;
      if (!isSecurity(error)) throw error;
    }
    if (handle) {
      await writeHandle(handle, typeof data === 'string' ? data : copyBytes(data));
      return { name: handle.name, handle };
    }
  }
  download(data, suggestedName, options.mime);
  return { name: suggestedName, handle: null };
}

/**
 * Lets the user pick a folder and returns a {@link FolderStore} over it, or `null` if they
 * cancel. Throws {@link FsUnsupportedError} without `showDirectoryPicker`; see
 * {@link uploadFolder} for the read-only fallback.
 */
export async function openFolder(options: OpenFolderOptions = {}): Promise<FolderStore | null> {
  const g = globals();
  if (typeof g.showDirectoryPicker !== 'function') throw new FsUnsupportedError('showDirectoryPicker');
  try {
    const handle = await g.showDirectoryPicker({ mode: options.mode ?? 'readwrite', ...(options.id ? { id: options.id } : {}) });
    return new FolderStore(handle, options);
  } catch (error) {
    if (isAbort(error)) return null;
    throw error;
  }
}

/**
 * Fallback for {@link openFolder}: uploads a folder with `<input type=file webkitdirectory>`
 * into a {@link MemoryStore} (paths relative to the chosen folder). Writes stay in memory; save
 * them with {@link saveFileAs} or a zip workbook. Resolves `null` when the user cancels.
 */
export async function uploadFolder(): Promise<{ name: string; store: MemoryStore } | null> {
  const files = await pickWithInput('', true);
  if (!files || files.length === 0) return null;
  const entries: [string, Uint8Array][] = [];
  let name = '';
  for (const file of files) {
    const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const slash = relative.indexOf('/');
    if (name === '' && slash > 0) name = relative.slice(0, slash);
    entries.push([slash > 0 ? relative.slice(slash + 1) : relative, new Uint8Array(await file.arrayBuffer())]);
  }
  const modified = Math.max(0, ...files.map((f) => f.lastModified));
  return { name, store: new MemoryStore(entries, { modified }) };
}

/** Where {@link download} hands its data instead of a link: the bytes, the name and the type. */
export type Downloader = (data: Uint8Array, name: string, mime: string) => void;

let downloader: Downloader | null = null;

/**
 * Sends every download somewhere else, or back to the `<a download>` link with `null`. A web
 * view that ignores download links (the Android app's) saves through its own picker this way.
 */
export function setDownloader(fn: Downloader | null): void {
  downloader = fn;
}

/**
 * Offers data as a download through a temporary `<a download>` link to a blob URL, or hands it
 * to the {@link setDownloader} one. Throws {@link FsUnsupportedError} without a `document`.
 */
export function download(data: string | Uint8Array, name: string, mime?: string): void {
  const type = mime ?? (typeof data === 'string' ? 'text/plain;charset=utf-8' : 'application/octet-stream');
  if (downloader) {
    downloader(typeof data === 'string' ? new TextEncoder().encode(data) : copyBytes(data), name, type);
    return;
  }
  const doc = globals().document;
  if (!doc) throw new FsUnsupportedError('download');
  const blob = new Blob([typeof data === 'string' ? data : copyBytes(data)], { type });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  doc.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function pickWithInput(accept: string, directory: boolean): Promise<File[] | null> {
  const doc = globals().document;
  if (!doc) return Promise.reject(new FsUnsupportedError('file upload'));
  const input = doc.createElement('input');
  input.type = 'file';
  if (accept) input.accept = accept;
  if (directory) (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
  input.style.display = 'none';
  doc.body.appendChild(input);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (files: File[] | null): void => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => {
      const list = input.files;
      finish(list && list.length > 0 ? Array.from(list) : null);
    });
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

function pickerOptions(types: PickerType[] | undefined, id: string | undefined, extra: object = {}): object {
  return { ...extra, ...(types && types.length > 0 ? { types } : {}), ...(id ? { id } : {}) };
}

function acceptList(types: PickerType[] | undefined): string {
  if (!types) return '';
  const out = new Set<string>();
  for (const type of types) {
    for (const [mime, extensions] of Object.entries(type.accept)) {
      out.add(mime);
      for (const ext of extensions) out.add(ext);
    }
  }
  return [...out].join(',');
}

function isSecurity(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'SecurityError';
}

function permissionDenied(name: string): Error {
  const error = new Error(`write permission denied for '${name}'`);
  error.name = 'NotAllowedError';
  return error;
}
