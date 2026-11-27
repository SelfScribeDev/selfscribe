import { describe, expect, it } from 'vitest';
import { canonicalPath, FolderStore, isWorkbookFolder, MemoryStore, requirePath } from '../src/index.js';
import type { DirectoryHandleLike, FileHandleLike } from '../src/index.js';
import { FakeDirectoryHandle, makeTree } from './fakes.js';

describe('canonicalPath', () => {
  it('normalises like the engine keys', () => {
    expect(canonicalPath('a/b.self')).toBe('a/b.self');
    expect(canonicalPath('/a//./b.self')).toBe('a/b.self');
    expect(canonicalPath('./x.self')).toBe('x.self');
  });

  it('refuses .., remote, empty and backslash keys', () => {
    expect(canonicalPath('../outside.self')).toBeNull();
    expect(canonicalPath('a/../../outside.self')).toBeNull();
    expect(canonicalPath('a/..')).toBeNull();
    expect(canonicalPath('https://example.com/a.self')).toBeNull();
    expect(canonicalPath('')).toBeNull();
    expect(canonicalPath('/')).toBeNull();
    expect(canonicalPath('a\\b.self')).toBeNull();
    expect(() => requirePath('../x')).toThrow(TypeError);
  });

  it('accepts real DOM handles structurally', () => {
    // Compile-time check: the DOM types are assignable to the structural ones.
    const dir: DirectoryHandleLike | null = null as unknown as FileSystemDirectoryHandle | null;
    const file: FileHandleLike | null = null as unknown as FileSystemFileHandle | null;
    expect(dir).toBeNull();
    expect(file).toBeNull();
  });
});

describe('FolderStore', () => {
  const tree = () =>
    makeTree('project', {
      'selfscribe.self': 'use markdown\n',
      'a.self': 'alpha',
      'notes/b.self': 'beta',
      'notes/deep/c.self': 'gamma',
      'node_modules/x/y.js': 'skip me',
    });

  it('lists recursively with / paths, sorted', async () => {
    const store = new FolderStore(tree());
    expect(await store.list()).toEqual(['a.self', 'node_modules/x/y.js', 'notes/b.self', 'notes/deep/c.self', 'selfscribe.self']);
    expect(store.name).toBe('project');
  });

  it('can skip directories', async () => {
    const store = new FolderStore(tree(), { skip: (name) => name === 'node_modules' });
    expect(await store.list()).not.toContain('node_modules/x/y.js');
  });

  it('reads files, nested and missing', async () => {
    const store = new FolderStore(tree());
    expect(await store.read('a.self')).toBe('alpha');
    expect(await store.read('notes/deep/c.self')).toBe('gamma');
    expect(await store.read('/notes/./b.self')).toBe('beta');
    expect(await store.read('missing.self')).toBeNull();
    expect(await store.read('nowhere/missing.self')).toBeNull();
    expect(await store.read('notes')).toBeNull(); // a directory
    expect(await store.read('../a.self')).toBeNull();
  });

  it('writes files, creating directories', async () => {
    const root = tree();
    const store = new FolderStore(root);
    await store.write('new/dir/d.self', 'delta');
    await store.write('a.self', 'ALPHA');
    expect(root.file('new/dir/d.self')?.text).toBe('delta');
    expect(await store.read('new/dir/d.self')).toBe('delta');
    expect(await store.read('a.self')).toBe('ALPHA');
    expect(await store.list()).toContain('new/dir/d.self');
    await expect(store.write('../escape.self', 'x')).rejects.toThrow(TypeError);
  });

  it('keeps bytes exactly, including a BOM and invalid UTF-8 as U+FFFD', async () => {
    const root = new FakeDirectoryHandle('r');
    const store = new FolderStore(root);
    await store.write('bom.self', '﻿hi');
    expect(Array.from(root.file('bom.self')?.bytes ?? [])).toEqual([0xef, 0xbb, 0xbf, 0x68, 0x69]);
    expect(await store.read('bom.self')).toBe('﻿hi');
    await store.writeBytes('bad.self', new Uint8Array([0x61, 0xff, 0x62]));
    expect(await store.read('bad.self')).toBe('a�b');
    expect(Array.from((await store.readBytes('bad.self')) ?? [])).toEqual([0x61, 0xff, 0x62]);
  });

  it('stats files', async () => {
    const root = tree();
    const store = new FolderStore(root);
    const before = await store.stat('notes/b.self');
    expect(before).toEqual({ modified: root.file('notes/b.self')?.modified, size: 4 });
    await store.write('notes/b.self', 'beta 2');
    const after = await store.stat('notes/b.self');
    expect(after?.size).toBe(6);
    expect(after!.modified).toBeGreaterThan(before!.modified);
    expect(await store.stat('missing.self')).toBeNull();
  });

  it('removes files and opens subfolders', async () => {
    const root = tree();
    const store = new FolderStore(root);
    expect(await store.remove('a.self')).toBe(true);
    expect(await store.remove('a.self')).toBe(false);
    const notes = await store.subfolder('notes');
    expect(await notes?.list()).toEqual(['b.self', 'deep/c.self']);
    expect(await store.subfolder('none')).toBeNull();
  });

  it('writes each file through one writable stream', async () => {
    const root = tree();
    const store = new FolderStore(root);
    await store.write('a.self', 'x');
    await store.write('a.self', 'y');
    expect(root.file('a.self')?.writables).toBe(2);
  });

  it('propagates permission errors', async () => {
    const root = tree();
    root.permission = 'prompt';
    const store = new FolderStore(root);
    await expect(store.write('fresh.self', 'x')).rejects.toMatchObject({ name: 'NotAllowedError' });
  });

  it('iterates with entries() when values() is missing', async () => {
    const root = tree();
    const handle = {
      kind: 'directory' as const,
      name: 'wrapped',
      getFileHandle: root.getFileHandle.bind(root),
      getDirectoryHandle: root.getDirectoryHandle.bind(root),
      async *entries() {
        for (const [name, child] of root.children) if (child.kind === 'file') yield [name, child] as [string, typeof child];
      },
    };
    expect(await new FolderStore(handle).list()).toEqual(['a.self', 'selfscribe.self']);
  });

  it('detects workbook folders', async () => {
    expect(await isWorkbookFolder(makeTree('wb', { 'workbook.self': '' }))).toBe(true);
    expect(await isWorkbookFolder(makeTree('p', { 'a.self': '' }))).toBe(false);
  });
});

describe('MemoryStore', () => {
  it('reads, writes, lists and stats', async () => {
    let now = 100;
    const changes: string[] = [];
    const store = new MemoryStore({ 'b.self': 'b', '/a/x.self': 'x', '../bad': 'no' }, { modified: 50, now: () => now, onChange: (p) => changes.push(p) });
    expect(await store.list()).toEqual(['a/x.self', 'b.self']);
    expect(await store.stat('b.self')).toEqual({ modified: 50, size: 1 });
    now = 200;
    await store.write('./c/d.self', 'dd');
    expect(await store.read('c/d.self')).toBe('dd');
    expect(await store.stat('c/d.self')).toEqual({ modified: 200, size: 2 });
    expect(changes).toEqual(['c/d.self']);
    expect(await store.remove('b.self')).toBe(true);
    expect(await store.read('b.self')).toBeNull();
    await expect(store.write('..', 'x')).rejects.toThrow(TypeError);
  });

  it('honours accept', async () => {
    const store = new MemoryStore({}, { accept: (p) => p === 'only.self' });
    await store.write('only.self', 'ok');
    await expect(store.write('other.self', 'no')).rejects.toThrow(/cannot hold/);
  });
});
