import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { IdbStore } from '../src/idb.js';

describe('IdbStore', () => {
  it('persists text files across connections', async () => {
    const indexedDB = new IDBFactory();
    let t = 1000;
    const a = await IdbStore.open({ indexedDB, now: () => t });
    await a.write('rulebooks/notes.self', '~~~ selfscribe\nuse markdown\n~~~\n');
    await a.write('preferences.self', '~~~ selfscribe\nset theme nord\n~~~\n');
    expect(await a.list()).toEqual(['preferences.self', 'rulebooks/notes.self']);
    expect(await a.stat('preferences.self')).toEqual({ modified: 1000, size: 34 });
    a.close();
    t = 2000;
    const b = await IdbStore.open({ indexedDB, now: () => t });
    expect(await b.read('rulebooks/notes.self')).toBe('~~~ selfscribe\nuse markdown\n~~~\n');
    expect(await b.rename('rulebooks/notes.self', 'rulebooks/journal.self')).toBe(true);
    expect(await b.read('rulebooks/notes.self')).toBeNull();
    expect(await b.list()).toEqual(['preferences.self', 'rulebooks/journal.self']);
    await b.remove('preferences.self');
    expect(await b.read('preferences.self')).toBeNull();
    expect(await b.rename('missing.self', 'x.self')).toBe(false);
  });

  it('refuses unsafe paths like every store', async () => {
    const s = await IdbStore.open({ indexedDB: new IDBFactory() });
    await expect(s.write('../x.self', 'x')).rejects.toThrow();
    expect(await s.read('../x.self')).toBeNull();
  });
});
