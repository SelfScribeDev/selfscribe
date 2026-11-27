/** Debounced per-file autosave (06 §5). */

/** Options for {@link createAutosave}. */
export interface AutosaveOptions {
  /** Writes one file. Usually `store.write` or a `saveFile` wrapper. */
  write: (path: string, text: string) => Promise<void>;
  /** Quiet time after the last change before a file is written, in ms. Default 800. */
  delay?: number;
  /**
   * Called when a write fails. The text stays pending (no timer) and is written again by the
   * next {@link Autosave.schedule} for that path or the next {@link Autosave.flush}.
   */
  onError?: (error: unknown, path: string) => void;
  /** Called after a file was written. */
  onSaved?: (path: string, text: string) => void;
}

/** The object returned by {@link createAutosave}. */
export interface Autosave {
  /** Records the latest text of a file and (re)starts its timer. Ignored after `dispose()`. */
  schedule(path: string, text: string): void;
  /** Forgets the pending text of a file without writing it. */
  cancel(path: string): void;
  /** Writes pending files now (one path, or all), and waits for writes in progress. */
  flush(path?: string): Promise<void>;
  /** Paths with text not yet written (waiting, failed, or being written). */
  pending(): string[];
  /** Flushes everything, then stops: later `schedule` calls are ignored. */
  dispose(): Promise<void>;
}

interface Slot {
  /** Text waiting to be written, or `undefined` when none. */
  text: string | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** The write in progress for this path. Writes of one path never overlap. */
  running: Promise<void> | undefined;
  /** Counts `cancel()` calls, so a write that fails after a cancel does not bring its text back. */
  cancels: number;
}

/**
 * Creates a debounced autosaver. Each path has its own timer; a change restarts only that
 * path's timer. Writes to one path are serialised, and the newest text always wins.
 */
export function createAutosave(options: AutosaveOptions): Autosave {
  const delay = options.delay ?? 800;
  const slots = new Map<string, Slot>();
  let disposed = false;

  const slot = (path: string): Slot => {
    let s = slots.get(path);
    if (!s) {
      s = { text: undefined, timer: undefined, running: undefined, cancels: 0 };
      slots.set(path, s);
    }
    return s;
  };

  const clearTimer = (s: Slot): void => {
    if (s.timer !== undefined) clearTimeout(s.timer);
    s.timer = undefined;
  };

  /** Writes the slot's pending text, after any write already running. */
  const run = async (path: string): Promise<void> => {
    const s = slot(path);
    clearTimer(s);
    while (s.running) await s.running;
    const text = s.text;
    if (text === undefined) return;
    s.text = undefined;
    const cancels = s.cancels;
    const running = (async () => {
      try {
        await options.write(path, text);
        options.onSaved?.(path, text);
      } catch (error) {
        // Keep the failed text unless a newer one arrived meanwhile, or the file was cancelled.
        if (s.text === undefined && s.cancels === cancels) s.text = text;
        options.onError?.(error, path);
      }
    })();
    s.running = running;
    await running;
    if (s.running === running) s.running = undefined;
    if (s.text === undefined && s.timer === undefined && !s.running && slots.get(path) === s) slots.delete(path);
  };

  const flushOne = async (path: string): Promise<void> => {
    const s = slots.get(path);
    if (!s) return;
    if (s.text !== undefined) {
      await run(path);
    } else if (s.running) {
      await s.running;
    }
  };

  return {
    schedule(path: string, text: string): void {
      if (disposed) return;
      const s = slot(path);
      s.text = text;
      clearTimer(s);
      s.timer = setTimeout(() => {
        s.timer = undefined;
        void run(path);
      }, delay);
    },

    cancel(path: string): void {
      const s = slots.get(path);
      if (!s) return;
      clearTimer(s);
      s.text = undefined;
      s.cancels++;
      if (!s.running && slots.get(path) === s) slots.delete(path);
    },

    async flush(path?: string): Promise<void> {
      if (path !== undefined) return flushOne(path);
      await Promise.all([...slots.keys()].map(flushOne));
    },

    pending(): string[] {
      return [...slots.entries()]
        .filter(([, s]) => s.text !== undefined || s.running !== undefined)
        .map(([path]) => path)
        .sort();
    },

    async dispose(): Promise<void> {
      disposed = true;
      await Promise.all([...slots.keys()].map(flushOne));
    },
  };
}
