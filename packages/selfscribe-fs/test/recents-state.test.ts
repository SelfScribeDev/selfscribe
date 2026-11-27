import { IDBFactory } from 'fake-indexeddb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addRecent,
  clearRecents,
  emptyState,
  FolderStore,
  listRecents,
  loadState,
  MemoryStore,
  removeRecent,
  requestAccess,
  saveState,
  STATE_PATH,
} from '../src/index.js';
import type { RecentsOptions } from '../src/index.js';
import { FakeDirectoryHandle, FakeFileHandle, installHandleClone, makeTree } from './fakes.js';

describe('recents', () => {
  let restore: () => void;
  let options: RecentsOptions;
  let now = 1000;

  beforeAll(() => {
    restore = installHandleClone();
  });
  afterAll(() => restore());
  beforeEach(() => {
    now = 1000;
    options = { indexedDB: new IDBFactory(), now: () => now++ };
  });

  it('persists entries across calls, newest first', async () => {
    const folder = new FakeDirectoryHandle('project');
    const file = new FakeFileHandle('notes.self');
    const wb = new FakeFileHandle('plan.zip');
    await addRecent(folder, 'folder', options);
    await addRecent(file, 'file', options);
    const added = await addRecent(wb, 'workbook', options);
    expect(added).toMatchObject({ name: 'plan.zip', kind: 'workbook' });
    const list = await listRecents(options);
    expect(list.map((e) => [e.name, e.kind])).toEqual([
      ['plan.zip', 'workbook'],
      ['notes.self', 'file'],
      ['project', 'folder'],
    ]);
    expect(list[2]!.handle).toBe(folder); // the handle survives (as in browsers)
  });

  it('works with the global indexedDB', async () => {
    const g = globalThis as { indexedDB?: IDBFactory };
    const previous = g.indexedDB;
    g.indexedDB = new IDBFactory();
    try {
      await addRecent(new FakeFileHandle('g.self'), 'file');
      expect((await listRecents()).map((e) => e.name)).toEqual(['g.self']);
    } finally {
      g.indexedDB = previous;
    }
  });

  it('moves a reopened handle to the top without duplicating it', async () => {
    const a = new FakeFileHandle('a.self');
    const b = new FakeFileHandle('b.self');
    const first = await addRecent(a, 'file', options);
    await addRecent(b, 'file', options);
    const again = await addRecent(a, 'file', options);
    expect(again.id).toBe(first.id);
    expect((await listRecents(options)).map((e) => e.name)).toEqual(['a.self', 'b.self']);
    // A different file with the same name is a different entry (isSameEntry).
    await addRecent(new FakeFileHandle('a.self'), 'file', options);
    expect(await listRecents(options)).toHaveLength(3);
  });

  it('keeps at most `limit` entries', async () => {
    for (let i = 0; i < 5; i++) await addRecent(new FakeFileHandle(`${i}.self`), 'file', { ...options, limit: 3 });
    expect((await listRecents(options)).map((e) => e.name)).toEqual(['4.self', '3.self', '2.self']);
  });

  it('removes and clears entries', async () => {
    const a = await addRecent(new FakeFileHandle('a.self'), 'file', options);
    await addRecent(new FakeFileHandle('b.self'), 'file', options);
    await removeRecent(a.id, options);
    expect((await listRecents(options)).map((e) => e.name)).toEqual(['b.self']);
    await clearRecents(options);
    expect(await listRecents(options)).toEqual([]);
  });

  it('requestAccess queries, then requests permission', async () => {
    const folder = makeTree('project', { 'a.self': 'A' });
    await addRecent(folder, 'folder', options);
    const [entry] = await listRecents(options);

    folder.permission = 'granted';
    expect(await requestAccess(entry!)).toBe(true);
    expect(folder.requests).toBe(0);

    folder.permission = 'prompt';
    folder.requestAnswer = 'granted';
    expect(await requestAccess(entry!, 'read')).toBe(true);
    expect(folder.requests).toBe(1);
    expect(await new FolderStore(entry!.handle as FakeDirectoryHandle).read('a.self')).toBe('A');

    folder.permission = 'prompt';
    folder.requestAnswer = 'denied';
    expect(await requestAccess(entry!)).toBe(false);
    expect(folder.requests).toBe(2);
  });

  it('rejects without IndexedDB', async () => {
    const g = globalThis as { indexedDB?: IDBFactory };
    const previous = g.indexedDB;
    delete g.indexedDB;
    try {
      await expect(listRecents()).rejects.toThrow(/IndexedDB/);
    } finally {
      if (previous) g.indexedDB = previous;
    }
  });
});

describe('.selfscribe/state.json', () => {
  it('round-trips tabs and folds', async () => {
    const root = new FakeDirectoryHandle('project');
    const store = new FolderStore(root);
    const state = { tabs: ['a.self', 'notes/b.self'], active: 'notes/b.self', folds: { 'a.self': [12, 3], 'notes/b.self': [1] } };
    await saveState(store, state);
    expect(root.file(STATE_PATH)).toBeDefined();
    expect(await loadState(store)).toEqual({ tabs: ['a.self', 'notes/b.self'], active: 'notes/b.self', folds: { 'a.self': [3, 12], 'notes/b.self': [1] } });
    expect(JSON.parse((await store.read(STATE_PATH))!)).toMatchObject({ version: 1 });
  });

  it('gives the empty state for a missing or broken file', async () => {
    const store = new MemoryStore();
    expect(await loadState(store)).toEqual(emptyState());
    await store.write(STATE_PATH, '{ not json');
    expect(await loadState(store)).toEqual(emptyState());
    await store.write(STATE_PATH, '[1, 2]');
    expect(await loadState(store)).toEqual(emptyState());
  });

  it('keeps only tabs and folds, never rules or other keys', async () => {
    const store = new MemoryStore();
    await saveState(store, {
      tabs: ['a.self', 'a.self', '../outside.self', 42 as unknown as string],
      active: 'gone.self',
      folds: { 'a.self': [0, -1, 2.5, 4, 4], '../x.self': [1] },
      rules: 'line # _ -> h1',
    } as never);
    const saved = JSON.parse((await store.read(STATE_PATH))!) as Record<string, unknown>;
    expect(Object.keys(saved).sort()).toEqual(['active', 'folds', 'tabs', 'version']);
    expect(await loadState(store)).toEqual({ tabs: ['a.self'], active: null, folds: { 'a.self': [4] } });
  });
});
