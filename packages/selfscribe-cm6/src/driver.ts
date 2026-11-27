// The parse driver (06 §2): after an edit, waits `debounce` ms, sends the text to
// `config.parse`, and applies the result only if the text is still the one that was parsed.
// One parse is in flight at a time; edits made meanwhile schedule a single follow-up, so a
// slow worker never builds a queue. Stale results are dropped; until the next result the
// previous one's decorations are mapped through the edits (state.ts).

import type { StateEffect, Text } from '@codemirror/state';
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { foldEffect } from '@codemirror/language';
import { setDiagnostics } from '@codemirror/lint';
import type { WorkerResult } from 'selfscribe/worker';
import { lintDiagnostics } from './lint.js';
import { getMode } from './hybrid.js';
import { setResultEffect } from './state.js';

type EngineResult = WorkerResult;

export interface DriverConfig {
  parse: (source: string) => Promise<EngineResult>;
  debounce?: number;
  onResult?: (result: EngineResult, view: EditorView) => void;
}

/** Counters, for tests and diagnostics. */
export interface DriverStats {
  /** Parses started. */
  requested: number;
  /** Results applied. */
  applied: number;
  /** Results dropped because the text changed while parsing. */
  dropped: number;
  /** Parses that rejected. */
  failed: number;
}

/** A parse that never settles stops blocking new ones after this long. */
const STUCK_MS = 10_000;

export class ParseDriver {
  /** Increments with every document change; each request carries the one it saw. */
  version = 0;
  readonly stats: DriverStats = { requested: 0, applied: 0, dropped: 0, failed: 0 };
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Start time of the parse in flight, or null. */
  private inFlight: number | null = null;
  private again = false;
  private destroyed = false;
  private first = true;
  private readonly debounce: number;

  constructor(
    readonly view: EditorView,
    readonly config: DriverConfig,
  ) {
    this.debounce = Math.max(0, config.debounce ?? 30);
    drivers.set(view, this);
    this.schedule(0);
  }

  update(u: ViewUpdate): void {
    if (u.docChanged) {
      this.version++;
      this.schedule(this.debounce);
    }
  }

  /** Starts a parse after `ms`, replacing any pending timer. */
  schedule(ms: number): void {
    if (this.destroyed) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.run();
    }, ms);
  }

  private run(): void {
    if (this.destroyed) return;
    if (this.inFlight !== null && performance.now() - this.inFlight < STUCK_MS) {
      this.again = true;
      return;
    }
    const doc = this.view.state.doc;
    const version = this.version;
    const started = performance.now();
    this.inFlight = started;
    this.again = false;
    this.stats.requested++;
    let pending: Promise<EngineResult>;
    try {
      pending = this.config.parse(doc.toString());
    } catch (err) {
      pending = Promise.reject(err);
    }
    pending.then(
      (result) => this.settle(started, () => this.deliver(result, doc, version)),
      () => this.settle(started, () => this.stats.failed++),
    );
  }

  private settle(started: number, then: () => void): void {
    if (this.inFlight === started) this.inFlight = null;
    if (this.destroyed) return;
    then();
    if (this.again && this.inFlight === null) this.run();
  }

  private deliver(result: EngineResult, doc: Text, version: number): void {
    const state = this.view.state;
    if (state.doc !== doc || version !== this.version || !result || typeof result !== 'object') {
      this.stats.dropped++;
      return;
    }
    const effects: StateEffect<unknown>[] = [setResultEffect.of(result)];
    const extra = setDiagnostics(state, lintDiagnostics(result, doc.length, doc)).effects;
    if (extra) effects.push(...((Array.isArray(extra) ? extra : [extra]) as StateEffect<unknown>[]));
    if (this.first) {
      this.first = false;
      // D4: `set rules hide` folds the rules block by default in hybrid mode (06 §2).
      if (result.settings?.rules === 'hide' && getMode(state) === 'hybrid') {
        const rules = result.folds.find((f) => f.kind === 'rules');
        if (rules && rules.to > rules.from && rules.to <= doc.length) {
          effects.push(foldEffect.of({ from: rules.from, to: rules.to }));
        }
      }
    }
    this.view.dispatch({ effects });
    this.stats.applied++;
    try {
      this.config.onResult?.(result, this.view);
    } catch {
      // A failing callback must not break the editor.
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.timer !== null) clearTimeout(this.timer);
    drivers.delete(this.view);
  }
}

const drivers = new WeakMap<EditorView, ParseDriver>();

/** The parse driver of `view`, if the extension is installed. */
export function driverOf(view: EditorView): ParseDriver | undefined {
  return drivers.get(view);
}

/** The ViewPlugin running a driver with `config`. */
export function driverPlugin(config: DriverConfig) {
  return ViewPlugin.define((view) => new ParseDriver(view, config));
}
