/**
 * selfscribe-fs: files for the Selfscribe editor and hosts.
 *
 * - {@link FileStore}: a tree of text files (folders, zip and gzip workbooks, memory).
 * - {@link openFile}, {@link saveFile}, {@link saveFileAs}, {@link openFolder}: the File System
 *   Access API with an upload/download fallback.
 * - {@link openWorkbook}, {@link createWorkbook}: `.zip`, `.gz` and folder workbooks (05 §3).
 * - {@link createResolver}: the synchronous engine resolver (D17) over a store, refusing `..` (D67).
 * - {@link createAutosave}: debounced per-file writes.
 * - {@link addRecent}, {@link listRecents}, {@link requestAccess}: recent handles in IndexedDB.
 * - {@link loadState}, {@link saveState}: `.selfscribe/state.json`, tabs and folds only (05 §4).
 *
 * Browser-only APIs are looked up when called, so the package also loads in Node and workers.
 */

export type {
  DirectoryHandleLike,
  FileHandleLike,
  FileLike,
  FileStat,
  FileStore,
  HandleLike,
  PermissionMode,
  PermissionStateLike,
  WritableLike,
} from './types.js';

export { basename, canonicalPath, dirname, requirePath } from './path.js';
export { copyBytes, decodeText, encodeText, ensurePermission, writeHandle } from './io.js';
export { MemoryStore, type MemoryStoreOptions } from './memory.js';
export { IdbStore, type IdbStoreOptions } from './idb.js';
export { FolderStore, isWorkbookFolder, type FolderStoreOptions } from './folder.js';
export {
  download,
  fileSystemAccessSupport,
  FsUnsupportedError,
  SELFSCRIBE_TYPES,
  openFile,
  openFolder,
  saveFile,
  saveFileAs,
  setDownloader,
  uploadFolder,
  type Downloader,
  type OpenedFile,
  type OpenFileOptions,
  type OpenFolderOptions,
  type PickerType,
  type SavedFile,
  type SaveFileAsOptions,
} from './files.js';
export {
  createWorkbook,
  gzipEntryName,
  openWorkbook,
  WORKBOOK_MANIFEST,
  type CreateWorkbookOptions,
  type OpenWorkbookOptions,
  type Workbook,
  type WorkbookKind,
  type WorkbookSource,
} from './workbook.js';
export { createResolver, type Resolver } from './resolver.js';
export { createAutosave, type Autosave, type AutosaveOptions } from './autosave.js';
export {
  addRecent,
  clearRecents,
  listRecents,
  removeRecent,
  requestAccess,
  type RecentEntry,
  type RecentKind,
  type RecentsOptions,
} from './recents.js';
export { emptyState, loadState, sanitizeState, saveState, STATE_PATH, type EditorState } from './state.js';
