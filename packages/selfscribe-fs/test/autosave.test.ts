import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosave } from '../src/index.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function recorder() {
  const writes: [string, string][] = [];
  const write = vi.fn(async (path: string, text: string) => {
    writes.push([path, text]);
  });
  return { writes, write };
}

describe('createAutosave', () => {
  it('debounces per path with the default 800 ms', async () => {
    const { writes, write } = recorder();
    const autosave = createAutosave({ write });
    autosave.schedule('a.self', '1');
    await vi.advanceTimersByTimeAsync(500);
    autosave.schedule('a.self', '2');
    await vi.advanceTimersByTimeAsync(500);
    expect(writes).toEqual([]);
    autosave.schedule('b.self', 'b');
    await vi.advanceTimersByTimeAsync(300);
    expect(writes).toEqual([['a.self', '2']]);
    await vi.advanceTimersByTimeAsync(500);
    expect(writes).toEqual([
      ['a.self', '2'],
      ['b.self', 'b'],
    ]);
    expect(autosave.pending()).toEqual([]);
  });

  it('honours a custom delay', async () => {
    const { writes, write } = recorder();
    const autosave = createAutosave({ write, delay: 100 });
    autosave.schedule('a.self', 'x');
    await vi.advanceTimersByTimeAsync(99);
    expect(writes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(writes).toEqual([['a.self', 'x']]);
  });

  it('flush writes everything pending at once', async () => {
    const { writes, write } = recorder();
    const autosave = createAutosave({ write });
    autosave.schedule('a.self', 'A');
    autosave.schedule('b.self', 'B');
    expect(autosave.pending()).toEqual(['a.self', 'b.self']);
    await autosave.flush();
    expect(writes).toEqual([
      ['a.self', 'A'],
      ['b.self', 'B'],
    ]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(writes).toHaveLength(2); // timers were cleared
  });

  it('flush(path) writes only that path', async () => {
    const { writes, write } = recorder();
    const autosave = createAutosave({ write });
    autosave.schedule('a.self', 'A');
    autosave.schedule('b.self', 'B');
    await autosave.flush('b.self');
    expect(writes).toEqual([['b.self', 'B']]);
    expect(autosave.pending()).toEqual(['a.self']);
  });

  it('serialises writes of one path and keeps the newest text', async () => {
    const order: string[] = [];
    let release: (() => void) | undefined;
    const write = vi.fn(async (_path: string, text: string) => {
      order.push(`start ${text}`);
      if (text === '1') await new Promise<void>((r) => (release = r));
      order.push(`end ${text}`);
    });
    const autosave = createAutosave({ write, delay: 10 });
    autosave.schedule('a.self', '1');
    await vi.advanceTimersByTimeAsync(10);
    autosave.schedule('a.self', '2');
    await vi.advanceTimersByTimeAsync(10);
    expect(order).toEqual(['start 1']); // 2 waits for 1
    release?.();
    await autosave.flush();
    expect(order).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
  });

  it('reports errors and retries the failed text on flush', async () => {
    const errors: [unknown, string][] = [];
    let fail = true;
    const saved: string[] = [];
    const autosave = createAutosave({
      delay: 10,
      write: async (_path, text) => {
        if (fail) throw new Error('disk full');
        saved.push(text);
      },
      onError: (error, path) => errors.push([error, path]),
      onSaved: (path) => saved.push(`saved ${path}`),
    });
    autosave.schedule('a.self', 'text');
    await vi.advanceTimersByTimeAsync(10);
    expect(errors).toHaveLength(1);
    expect((errors[0]![0] as Error).message).toBe('disk full');
    expect(errors[0]![1]).toBe('a.self');
    expect(autosave.pending()).toEqual(['a.self']);
    fail = false;
    await autosave.flush();
    expect(saved).toEqual(['text', 'saved a.self']);
    expect(autosave.pending()).toEqual([]);
  });

  it('cancel drops pending text', async () => {
    const { writes, write } = recorder();
    const autosave = createAutosave({ write });
    autosave.schedule('a.self', 'A');
    autosave.cancel('a.self');
    await vi.advanceTimersByTimeAsync(2000);
    await autosave.flush();
    expect(writes).toEqual([]);
  });

  it('a write that fails after a cancel does not bring its text back', async () => {
    const writes: string[] = [];
    let fail: (error: Error) => void = () => undefined;
    const write = vi.fn((_path: string, text: string) => {
      writes.push(text);
      return new Promise<void>((_resolve, reject) => {
        fail = reject;
      });
    });
    const autosave = createAutosave({ write, onError: () => undefined });
    autosave.schedule('a.self', 'A');
    await vi.advanceTimersByTimeAsync(800);
    expect(writes).toEqual(['A']);
    autosave.cancel('a.self');
    fail(new Error('gone'));
    await vi.advanceTimersByTimeAsync(0);
    expect(autosave.pending()).toEqual([]);
    await autosave.flush();
    expect(writes).toEqual(['A']);
  });

  it('dispose flushes and then ignores new changes', async () => {
    const { writes, write } = recorder();
    const autosave = createAutosave({ write });
    autosave.schedule('a.self', 'A');
    await autosave.dispose();
    expect(writes).toEqual([['a.self', 'A']]);
    autosave.schedule('a.self', 'B');
    await vi.advanceTimersByTimeAsync(2000);
    expect(writes).toEqual([['a.self', 'A']]);
    expect(autosave.pending()).toEqual([]);
  });
});
