import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  download,
  fileSystemAccessSupport,
  FolderStore,
  FsUnsupportedError,
  SELFSCRIBE_TYPES,
  openFile,
  openFolder,
  saveFile,
  saveFileAs,
  setDownloader,
  uploadFolder,
} from '../src/index.js';
import { FakeDocument, FakeFile, FakeFileHandle, makeTree } from './fakes.js';

function abortError(): Error {
  return new DOMException('The user aborted a request.', 'AbortError');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('with the File System Access API', () => {
  it('reports support', () => {
    expect(fileSystemAccessSupport()).toEqual({ open: false, save: false, directory: false });
    vi.stubGlobal('showOpenFilePicker', async () => []);
    vi.stubGlobal('showDirectoryPicker', async () => null);
    expect(fileSystemAccessSupport()).toEqual({ open: true, save: false, directory: true });
  });

  it('opens a file with its handle', async () => {
    const handle = new FakeFileHandle('doc.self', 'hello');
    const picker = vi.fn(async () => [handle]);
    vi.stubGlobal('showOpenFilePicker', picker);
    const opened = await openFile({ types: SELFSCRIBE_TYPES, id: 'docs' });
    expect(opened?.name).toBe('doc.self');
    expect(opened?.handle).toBe(handle);
    expect(new TextDecoder().decode(await opened!.file.arrayBuffer())).toBe('hello');
    expect(picker).toHaveBeenCalledWith({ multiple: false, types: SELFSCRIBE_TYPES, id: 'docs' });
  });

  it('returns null when the open picker is cancelled', async () => {
    vi.stubGlobal('showOpenFilePicker', async () => {
      throw abortError();
    });
    expect(await openFile()).toBeNull();
  });

  it('saves through a handle, asking for permission first', async () => {
    const handle = new FakeFileHandle('doc.self', 'old');
    handle.permission = 'prompt';
    await saveFile(handle, 'new');
    expect(handle.requests).toBe(1);
    expect(handle.text).toBe('new');
    expect(handle.writables).toBe(1);
  });

  it('refuses to save when permission is denied', async () => {
    const handle = new FakeFileHandle('doc.self', 'old');
    handle.permission = 'prompt';
    handle.requestAnswer = 'denied';
    await expect(saveFile(handle, 'new')).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(handle.text).toBe('old');
  });

  it('leaves the file unchanged when a write fails', async () => {
    const handle = new FakeFileHandle('doc.self', 'old');
    handle.failWrites = true;
    await expect(saveFile(handle, 'new')).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect(handle.text).toBe('old');
    expect(handle.aborts).toBe(1);
  });

  it('saves as a new file', async () => {
    const created = new FakeFileHandle('chosen.self');
    const picker = vi.fn(async () => created);
    vi.stubGlobal('showSaveFilePicker', picker);
    const saved = await saveFileAs('text', 'suggested.self');
    expect(saved).toEqual({ name: 'chosen.self', handle: created });
    expect(created.text).toBe('text');
    expect(picker).toHaveBeenCalledWith({ suggestedName: 'suggested.self' });
  });

  it('returns null when the save picker is cancelled', async () => {
    vi.stubGlobal('showSaveFilePicker', async () => {
      throw abortError();
    });
    expect(await saveFileAs('text', 'x.self')).toBeNull();
  });

  it('opens a folder as a FolderStore', async () => {
    const root = makeTree('proj', { 'a.self': 'A' });
    const picker = vi.fn(async () => root);
    vi.stubGlobal('showDirectoryPicker', picker);
    const store = await openFolder({ id: 'proj' });
    expect(store).toBeInstanceOf(FolderStore);
    expect(await store!.read('a.self')).toBe('A');
    expect(picker).toHaveBeenCalledWith({ mode: 'readwrite', id: 'proj' });
  });

  it('returns null when the folder picker is cancelled', async () => {
    vi.stubGlobal('showDirectoryPicker', async () => {
      throw abortError();
    });
    expect(await openFolder()).toBeNull();
  });
});

describe('without the File System Access API', () => {
  let doc: FakeDocument;
  beforeEach(() => {
    doc = new FakeDocument();
    vi.stubGlobal('document', doc);
  });

  it('opens a file through <input type=file>', async () => {
    doc.onClick = (el) => {
      el.files = [new FakeFile('up.self', new TextEncoder().encode('uploaded'), 5)];
      el.dispatch('change');
    };
    const opened = await openFile({ types: SELFSCRIBE_TYPES });
    expect(opened?.name).toBe('up.self');
    expect(opened?.handle).toBeNull();
    expect(new TextDecoder().decode(await opened!.file.arrayBuffer())).toBe('uploaded');
    const input = doc.clicks[0]!;
    expect(input.tagName).toBe('input');
    expect(input.type).toBe('file');
    expect(input.accept).toBe('text/plain,.self,.md,.txt,application/zip,.zip,application/gzip,.gz');
    expect(doc.body.children).toHaveLength(0); // cleaned up
  });

  it('returns null when the upload is cancelled', async () => {
    doc.onClick = (el) => el.dispatch('cancel');
    expect(await openFile()).toBeNull();
  });

  it('falls back to the upload when the picker is blocked (cross-origin iframe)', async () => {
    vi.stubGlobal('showOpenFilePicker', async () => {
      throw new DOMException('blocked', 'SecurityError');
    });
    doc.onClick = (el) => {
      el.files = [new FakeFile('f.self', new Uint8Array([0x41]), 1)];
      el.dispatch('change');
    };
    expect((await openFile())?.name).toBe('f.self');
  });

  it('saves as a download through <a download>', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:fake';
    });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const saved = await saveFileAs('body text', 'out.self');
      expect(saved).toEqual({ name: 'out.self', handle: null });
      const a = doc.clicks[0]!;
      expect(a.tagName).toBe('a');
      expect(a.download).toBe('out.self');
      expect(a.href).toBe('blob:fake');
      expect(await blobs[0]!.text()).toBe('body text');
      expect(blobs[0]!.type).toBe('text/plain;charset=utf-8');
      expect(doc.body.children).toHaveLength(0);
      vi.runAllTimers();
      expect(revoke).toHaveBeenCalledWith('blob:fake');
    } finally {
      vi.useRealTimers();
    }
  });

  it('downloads bytes with a given type', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:x';
    });
    download(new Uint8Array([1, 2, 3]), 'w.zip', 'application/zip');
    expect(blobs[0]!.type).toBe('application/zip');
    expect(Array.from(new Uint8Array(await blobs[0]!.arrayBuffer()))).toEqual([1, 2, 3]);
  });

  it('openFolder throws FsUnsupportedError; uploadFolder reads a directory upload', async () => {
    await expect(openFolder()).rejects.toBeInstanceOf(FsUnsupportedError);
    doc.onClick = (el) => {
      expect(el.webkitdirectory).toBe(true);
      const a = Object.assign(new FakeFile('a.self', new TextEncoder().encode('A'), 10), { webkitRelativePath: 'proj/a.self' });
      const b = Object.assign(new FakeFile('b.self', new TextEncoder().encode('B'), 20), { webkitRelativePath: 'proj/sub/b.self' });
      el.files = [a, b];
      el.dispatch('change');
    };
    const uploaded = await uploadFolder();
    expect(uploaded?.name).toBe('proj');
    expect(await uploaded!.store.list()).toEqual(['a.self', 'sub/b.self']);
    expect(await uploaded!.store.read('sub/b.self')).toBe('B');
  });

  it('throws FsUnsupportedError without a document', async () => {
    vi.unstubAllGlobals();
    expect(() => download('x', 'x.self')).toThrow(FsUnsupportedError);
    await expect(openFile()).rejects.toBeInstanceOf(FsUnsupportedError);
  });

  it('hands downloads to a downloader when one is set, even without a document', async () => {
    vi.unstubAllGlobals();
    const got: [number[], string, string][] = [];
    setDownloader((data, name, mime) => got.push([Array.from(data), name, mime]));
    try {
      download('hé', 'n.self');
      download(new Uint8Array([7, 8]), 'w.zip', 'application/zip');
      expect(await saveFileAs('x', 'x.self')).toEqual({ name: 'x.self', handle: null });
    } finally {
      setDownloader(null);
    }
    expect(got).toEqual([
      [[104, 195, 169], 'n.self', 'text/plain;charset=utf-8'],
      [[7, 8], 'w.zip', 'application/zip'],
      [[120], 'x.self', 'text/plain;charset=utf-8'],
    ]);
    expect(() => download('x', 'x.self')).toThrow(FsUnsupportedError);
  });
});
