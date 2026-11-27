import { describe, expect, it, vi } from 'vitest';
import { createResolver, FolderStore, MemoryStore } from '../src/index.js';
import type { FileStore } from '../src/index.js';
import { makeTree } from './fakes.js';

describe('createResolver', () => {
  it('answers synchronously after prefetch', async () => {
    const store = new FolderStore(makeTree('p', { 'theme.self': 'THEME', 'sub/a.self': 'A' }));
    const { resolver, prefetch } = createResolver(store);
    expect(resolver('theme.self')).toBeNull(); // not cached yet
    await prefetch(['theme.self', 'sub/a.self', 'missing.self']);
    expect(resolver('theme.self')).toBe('THEME');
    expect(resolver('sub/a.self')).toBe('A');
    expect(resolver('/sub/./a.self')).toBe('A'); // canonical keys
    expect(resolver('missing.self')).toBeNull();
  });

  it('refuses keys with .. without touching the store', async () => {
    const read = vi.fn(async (_path: string) => 'secret');
    const store: FileStore = { read, write: async () => {}, list: async () => [], stat: async () => null };
    const r = createResolver(store);
    await r.prefetch(['../outside.self', 'a/../../outside.self', 'https://example.com/x.self']);
    expect(read).not.toHaveBeenCalled();
    expect(r.resolver('../outside.self')).toBeNull();
    expect(r.resolver('a/../../outside.self')).toBeNull();
    expect(r.misses()).toEqual([]);
  });

  it('invalidates one key or everything', async () => {
    const store = new MemoryStore({ 'a.self': 'v1', 'b.self': 'b1' });
    const r = createResolver(store);
    await r.prefetch(['a.self', 'b.self']);
    await store.write('a.self', 'v2');
    await store.write('b.self', 'b2');
    expect(r.resolver('a.self')).toBe('v1'); // still cached
    r.invalidate('a.self');
    expect(r.has('a.self')).toBe(false);
    expect(r.resolver('a.self')).toBeNull();
    await r.prefetch(['a.self', 'b.self']);
    expect(r.resolver('a.self')).toBe('v2');
    expect(r.resolver('b.self')).toBe('b1');
    r.invalidate();
    await r.prefetch(['b.self']);
    expect(r.resolver('b.self')).toBe('b2');
  });

  it('reports misses for the next prefetch round', async () => {
    const store = new MemoryStore({ 'x.self': 'X' });
    const r = createResolver(store);
    expect(r.resolver('x.self')).toBeNull();
    expect(r.resolver('./x.self')).toBeNull();
    expect(r.resolver('nope.self')).toBeNull();
    const misses = r.misses();
    expect(misses).toEqual(['x.self', 'nope.self']);
    expect(r.misses()).toEqual([]);
    await r.prefetch(misses);
    expect(r.resolver('x.self')).toBe('X');
    expect(r.resolver('nope.self')).toBeNull();
    expect(r.misses()).toEqual([]); // known missing is not a miss
  });

  it('does not cache a read that finishes after an invalidate', async () => {
    let release!: (text: string) => void;
    const store: FileStore = {
      read: () => new Promise<string>((resolve) => (release = resolve)),
      write: async () => {},
      list: async () => [],
      stat: async () => null,
    };
    const r = createResolver(store);
    const pending = r.prefetch(['a.self']);
    r.invalidate('a.self');
    release('stale');
    await pending;
    expect(r.has('a.self')).toBe(false);
  });

  it('shares one read between concurrent prefetches and treats read errors as missing', async () => {
    const read = vi.fn(async (path: string) => {
      if (path === 'bad.self') throw new Error('denied');
      return 'text';
    });
    const r = createResolver({ read, write: async () => {}, list: async () => [], stat: async () => null });
    await Promise.all([r.prefetch(['a.self']), r.prefetch(['a.self']), r.prefetch(['bad.self'])]);
    expect(read).toHaveBeenCalledTimes(2);
    expect(r.resolver('a.self')).toBe('text');
    expect(r.resolver('bad.self')).toBeNull();
  });
});
