// The tutorial player: a small sequencer that plays a tutorial's steps into a text surface (a
// textarea in the app, CodeMirror on the site) while the host draws the page. It knows nothing
// of the DOM: the host gives it a `Surface` and draws the captions from the player's state.
// Every step's text is a pure function of the tutorial (`textAt`), so jumping, going back and
// handing over only ever set the text a step would have, never replay the typing.

/** A box on the screen, in the host's coordinates. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * When the page may be drawn while an edit is typed: after every key (the default), after each
 * finished line (`'line'`, for rules and diagrams that mean nothing half written), or once the
 * edit is in (`'end'`).
 */
export type Draw = 'key' | 'line' | 'end';

/** What a step does to the text. `after` and `find` are looked up in the text as it is then. */
export type TutorialAction =
  /** Types `text` at the end of the first line that starts with `after` (leading spaces ignored). */
  | { type: 'type'; after: string; text: string; draw?: Draw }
  /** Replaces the first `find` with `with`: selected a moment, then typed over. */
  | { type: 'replace'; find: string; with: string; draw?: Draw }
  /** Selects the first `find`, to show it. */
  | { type: 'select'; find: string }
  | { type: 'wait'; ms: number };

export interface TutorialStep {
  /** One or two short sentences. */
  caption: string;
  /** What happens to the text while the caption shows, in order. */
  do?: TutorialAction | readonly TutorialAction[];
  /**
   * An element of the drawn page to point at (a CSS selector, looked up after drawing); the
   * caption moves there once the step's text is in, and the element pulses. Without it, the
   * caption points at the line being edited.
   */
  page?: string;
  /** How long the caption stays once the step's text is in, in ms (default: by its length). */
  pause?: number;
}

export interface Tutorial {
  id: string;
  /** Where it sits in the range, one word ("Everyday" … "Boss"), shown on its card. */
  level?: string;
  title: string;
  /** What you get from it, in one line. */
  promise: string;
  /** A Lucide icon name; each host draws its own. */
  icon: string;
  /** The document it starts from. */
  start: string;
  steps: readonly TutorialStep[];
}

/** The part of the host the player drives. Positions are offsets into `text()`. */
export interface Surface {
  text(): string;
  replace(from: number, to: number, insert: string): void;
  /** Shows a selection (optional: a host without one skips it). */
  select?(from: number, to: number): void;
  /** Where offset `pos` is on the screen, or null when it is not drawn. */
  anchorRect(pos: number): Rect | null;
  /** Where the page's first `selector` is, or null until it is drawn. */
  pageRect(selector: string): Rect | null;
}

export type Phase = 'ready' | 'playing' | 'paused' | 'done' | 'handed';

export type Target = { kind: 'source'; pos: number } | { kind: 'page'; selector: string };

export interface PlayerState {
  tutorial: Tutorial;
  /** The step playing (steps.length once done). */
  step: number;
  phase: Phase;
  /** The caption to show, '' for none. */
  caption: string;
  /** What the caption points at; null for no arrow. */
  target: Target | null;
  /** Changes whenever a new caption shows, so a host can animate it in. */
  seq: number;
  /** A page element to pulse now (with `seq`), or null. */
  pulse: string | null;
  /** Where the typing is, while it types; null otherwise. */
  caret: number | null;
  /** The text is part way through an edit the page should not be drawn from yet. */
  hold: boolean;
}

export interface PlayerOptions {
  surface: Surface;
  onChange?: (state: PlayerState) => void;
  /** Text appears whole and nothing flies (prefers-reduced-motion). */
  reducedMotion?: boolean | (() => boolean);
  /** For tests: a clock that does not wait. */
  sleep?: (ms: number) => Promise<void>;
  /** Longer or shorter pauses: 2 is twice as slow. */
  pace?: number;
}

/** What the last caption says once the reader takes over. */
export const HANDED_CAPTION = "It's yours now. Keep typing: the page follows.";
/** What it says when a tutorial has played to the end. */
export const DONE_CAPTION = 'Your turn. Click the text and change anything.';

// Paced to be watched, not skimmed (owner, 28 Sept: "the animations run too fast").
const BEAT = 1000;
const SELECT_HOLD = 1000;
const PAGE_WAIT = 2400;

/** How long a caption stays by default: long enough to read, never a drag. */
export function readTime(caption: string): number {
  const words = caption.split(/\s+/).filter(Boolean).length;
  return Math.min(7000, Math.max(3000, 1200 + words * 330));
}

/** The delay before each typed character, from the length of what is typed. */
export function charDelay(text: string, ch: string, i: number): number {
  // Short edits at a typing pace; a whole set of rules faster, so no step drags.
  const base = Math.min(75, Math.max(text.length > 300 ? 9 : text.length > 160 ? 16 : 38, 3800 / Math.max(1, text.length)));
  // A little unevenness reads as typing; the same every time, so tests and replays agree.
  const jitter = ((ch.charCodeAt(0) * 7 + i * 13) % 11) - 5;
  const pause = ch === '\n' ? (text.length > 160 ? 160 : 260) : ch === ' ' ? base / 3 : 0;
  return Math.max(5, base + jitter * Math.min(1, base / 16) + pause);
}

export function actionsOf(step: TutorialStep): readonly TutorialAction[] {
  if (!step.do) return [];
  return Array.isArray(step.do) ? (step.do as readonly TutorialAction[]) : [step.do as TutorialAction];
}

/** The edit an action makes to `text`, or null when its place cannot be found. */
export function resolveAction(text: string, a: TutorialAction): { from: number; to: number; insert: string } | null {
  if (a.type === 'wait') return { from: 0, to: 0, insert: '' };
  if (a.type === 'type') {
    let start = 0;
    for (const line of text.split('\n')) {
      const end = start + line.length;
      if (line.trimStart().startsWith(a.after)) return { from: end, to: end, insert: a.text };
      start = end + 1;
    }
    return null;
  }
  const at = text.indexOf(a.find);
  if (at < 0) return null;
  if (a.type === 'select') return { from: at, to: at + a.find.length, insert: a.find };
  return { from: at, to: at + a.find.length, insert: a.with };
}

export function applyAction(text: string, a: TutorialAction): string {
  const r = resolveAction(text, a);
  if (!r || a.type === 'wait' || a.type === 'select') return text;
  return text.slice(0, r.from) + r.insert + text.slice(r.to);
}

/** The text once the first `n` steps have played (0: the start; steps.length: the end). */
export function textAt(t: Tutorial, n: number): string {
  let text = t.start;
  for (const step of t.steps.slice(0, Math.max(0, n))) for (const a of actionsOf(step)) text = applyAction(text, a);
  return text;
}

/** The smallest edit that turns `from` into `to`. */
export function diff(from: string, to: string): { from: number; to: number; insert: string } {
  let a = 0;
  const max = Math.min(from.length, to.length);
  while (a < max && from.charCodeAt(a) === to.charCodeAt(a)) a++;
  let b = 0;
  while (b < max - a && from.charCodeAt(from.length - 1 - b) === to.charCodeAt(to.length - 1 - b)) b++;
  return { from: a, to: from.length - b, insert: to.slice(a, to.length - b) };
}

/** Roughly how long a tutorial plays, in ms (for the picker). */
export function duration(t: Tutorial): number {
  let ms = 0;
  for (const step of t.steps) {
    ms += BEAT + (step.pause ?? readTime(step.caption));
    for (const a of actionsOf(step)) {
      if (a.type === 'wait') ms += a.ms;
      else if (a.type === 'select') ms += SELECT_HOLD;
      else {
        const text = a.type === 'type' ? a.text : a.with;
        ms += (a.type === 'replace' ? SELECT_HOLD : 0) + Array.from(text).reduce((s, ch, i) => s + charDelay(text, ch, i), 0);
      }
    }
  }
  return ms;
}

/** "20 s", rounded to five seconds. */
export function durationLabel(t: Tutorial): string {
  return `${Math.max(5, Math.round(duration(t) / 5000) * 5)} s`;
}

/** The start of the line `pos` is on. */
function lineStart(text: string, pos: number): number {
  return text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
}

const realSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class TutorialPlayer {
  private readonly surface: Surface;
  private readonly onChange: (s: PlayerState) => void;
  private readonly reduced: () => boolean;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly pace: number;
  private s: PlayerState;
  /** Bumped to cancel whatever is running. */
  private gen = 0;
  private paused = false;
  private resume: (() => void) | null = null;

  constructor(tutorial: Tutorial, opts: PlayerOptions) {
    this.surface = opts.surface;
    this.onChange = opts.onChange ?? (() => undefined);
    const rm = opts.reducedMotion;
    this.reduced = typeof rm === 'function' ? rm : () => rm === true;
    this.sleep = opts.sleep ?? realSleep;
    this.pace = opts.pace ?? 1;
    this.s = { tutorial, step: tutorial.steps.length, phase: 'ready', caption: '', target: null, seq: 0, pulse: null, caret: null, hold: false };
  }

  get state(): PlayerState {
    return this.s;
  }

  /** Shows `tutorial` at rest: its finished text (`at: 'end'`) or its start. Nothing plays. */
  load(tutorial: Tutorial, at: 'start' | 'end' = 'end'): void {
    this.cancel();
    this.setText(at === 'end' ? textAt(tutorial, tutorial.steps.length) : tutorial.start);
    this.set({ tutorial, step: at === 'end' ? tutorial.steps.length : 0, phase: 'ready', caption: '', target: null, pulse: null, caret: null, hold: false });
  }

  /** Plays from the start, or goes on after a pause. */
  play(): void {
    if (this.s.phase === 'paused') {
      this.paused = false;
      this.set({ phase: 'playing' });
      this.wake();
      return;
    }
    if (this.s.phase === 'playing') return;
    this.goTo(0);
  }

  pause(): void {
    if (this.s.phase !== 'playing') return;
    this.paused = true;
    this.set({ phase: 'paused', caret: null, hold: false });
  }

  toggle(): void {
    if (this.s.phase === 'playing') this.pause();
    else this.play();
  }

  restart(): void {
    this.goTo(0);
  }

  next(): void {
    const n = this.s.tutorial.steps.length;
    if (this.s.step >= n - 1) this.finish();
    else this.goTo(this.s.step + 1);
  }

  prev(): void {
    this.goTo(Math.max(0, Math.min(this.s.step, this.s.tutorial.steps.length) - 1));
  }

  /** Jumps to step `k`: the text as it was before it, then the step plays (or waits, if paused). */
  goTo(k: number): void {
    const t = this.s.tutorial;
    const step = Math.max(0, Math.min(k, t.steps.length - 1));
    this.cancel();
    this.setText(textAt(t, step));
    if (this.s.phase !== 'paused') this.set({ phase: 'playing' });
    else this.paused = true;
    void this.run(step, this.gen);
  }

  /** Straight to the end: the finished text, nothing more to play. */
  finish(): void {
    const t = this.s.tutorial;
    this.cancel();
    this.setText(textAt(t, t.steps.length));
    this.set({ step: t.steps.length, phase: 'done', caption: DONE_CAPTION, target: null, seq: this.s.seq + 1, pulse: null, caret: null, hold: false });
  }

  /**
   * The reader is typing or clicking in the text: stop at once and let them have it. The step
   * showing is finished first (the caption said what it does), so the text is never left in the
   * middle of a word.
   */
  handOver(): void {
    const { phase, tutorial, step } = this.s;
    if (phase === 'handed') return;
    const running = phase === 'playing' || phase === 'paused';
    this.cancel();
    if (running && step < tutorial.steps.length) this.setText(textAt(tutorial, step + 1));
    this.set({ phase: 'handed', caption: running || phase === 'done' ? HANDED_CAPTION : '', target: null, seq: this.s.seq + 1, pulse: null, caret: null, hold: false });
  }

  /** Stops for good (the host is going away). */
  stop(): void {
    this.cancel();
  }

  // ------------------------------------------------------------------ internals

  private set(patch: Partial<PlayerState>): void {
    this.s = { ...this.s, ...patch };
    this.onChange(this.s);
  }

  private cancel(): void {
    this.gen++;
    this.paused = false;
    this.wake();
  }

  private wake(): void {
    const r = this.resume;
    this.resume = null;
    r?.();
  }

  private setText(to: string): void {
    const d = diff(this.surface.text(), to);
    if (d.from !== d.to || d.insert) this.surface.replace(d.from, d.to, d.insert);
  }

  /** Waits while paused; false once cancelled. */
  private async gate(gen: number): Promise<boolean> {
    while (this.paused && gen === this.gen) await new Promise<void>((r) => (this.resume = r));
    return gen === this.gen;
  }

  /** Waits `ms` of playing time (a pause stops the clock); false once cancelled. */
  private async wait(ms: number, gen: number): Promise<boolean> {
    let left = ms * this.pace;
    while (left > 0) {
      if (!(await this.gate(gen))) return false;
      const slice = Math.min(120, left);
      await this.sleep(slice);
      if (gen !== this.gen) return false;
      if (!this.paused) left -= slice;
    }
    return this.gate(gen);
  }

  /** Waits for a page element to be drawn (the page draws a moment after the text). */
  private async element(selector: string, gen: number): Promise<boolean> {
    for (let waited = 0; waited < PAGE_WAIT; waited += 80) {
      if (gen !== this.gen) return false;
      if (this.surface.pageRect(selector)) return true;
      await this.sleep(80);
    }
    return gen === this.gen && this.surface.pageRect(selector) !== null;
  }

  private async run(from: number, gen: number): Promise<void> {
    const t = this.s.tutorial;
    for (let i = from; i < t.steps.length; i++) {
      if (!(await this.playStep(i, gen))) return;
    }
    if (gen !== this.gen) return;
    this.set({ step: t.steps.length, phase: 'done', caption: DONE_CAPTION, target: null, seq: this.s.seq + 1, pulse: null, caret: null, hold: false });
  }

  private async playStep(i: number, gen: number): Promise<boolean> {
    const step = this.s.tutorial.steps[i];
    if (!step) return true;
    const acts = actionsOf(step);
    const first = acts.find((a) => a.type !== 'wait');
    const text = this.surface.text();
    const at = first ? resolveAction(text, first) : null;
    // A step that only looks at the page waits for it, so its arrow has somewhere to point.
    let target: Target | null = at ? { kind: 'source', pos: lineStart(text, at.from) } : null;
    if (!first && step.page && (await this.element(step.page, gen))) target = { kind: 'page', selector: step.page };
    if (gen !== this.gen) return false;
    this.set({ step: i, caption: step.caption, target, seq: this.s.seq + 1, pulse: target?.kind === 'page' ? step.page ?? null : null, caret: null, hold: false });
    if (!(await this.wait(this.reduced() ? 200 : BEAT, gen))) return false;
    for (const a of acts) if (!(await this.perform(a, gen))) return false;
    this.set({ caret: null, hold: false });
    if (first && step.page) {
      if (!(await this.element(step.page, gen))) {
        if (gen !== this.gen) return false;
      } else this.set({ target: { kind: 'page', selector: step.page }, pulse: step.page, seq: this.s.seq + 1 });
    }
    return this.wait(step.pause ?? readTime(step.caption), gen);
  }

  private async perform(a: TutorialAction, gen: number): Promise<boolean> {
    if (a.type === 'wait') return this.wait(a.ms, gen);
    const text = this.surface.text();
    const r = resolveAction(text, a);
    if (!r) return true; // a script that lost its place skips the action rather than stalling
    this.follow(text, r.from);
    if (a.type === 'select') {
      this.surface.select?.(r.from, r.to);
      return this.wait(SELECT_HOLD, gen);
    }
    if (this.reduced()) {
      this.surface.replace(r.from, r.to, r.insert);
      return this.gate(gen);
    }
    const draw = a.draw ?? 'key';
    let at = r.from;
    if (a.type === 'replace') {
      this.surface.select?.(r.from, r.to);
      if (!(await this.wait(SELECT_HOLD, gen))) return false;
      if (draw !== 'key') this.set({ hold: true });
      this.surface.replace(r.from, r.to, '');
    }
    const chars = Array.from(r.insert);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i] ?? '';
      if (!(await this.gate(gen))) return false;
      // A line is finished when the next one starts: the page may be drawn from it then.
      const hold = draw === 'end' || (draw === 'line' && ch !== '\n');
      if (hold !== this.s.hold) this.set({ hold });
      this.surface.replace(at, at, ch);
      at += ch.length;
      this.set({ caret: at, hold });
      if (ch === '\n') this.follow(this.surface.text(), at);
      // Nothing redraws while an edit drawn at its end is typed: it goes by a little faster.
      await this.sleep(charDelay(r.insert, ch, i) * this.pace * (draw === 'end' ? 0.75 : 1));
      if (gen !== this.gen) return false;
    }
    if (this.s.hold) this.set({ hold: false });
    return true;
  }

  /** Moves the arrow to the line being edited, when the typing reaches a new one. */
  private follow(text: string, pos: number): void {
    const line = lineStart(text, pos);
    const t = this.s.target;
    if (t?.kind === 'source' && t.pos === line) return;
    if (t?.kind === 'page') return;
    this.set({ target: { kind: 'source', pos: line } });
  }
}

/** Where a caption goes: beside its anchor, inside `bounds`, with an arrow at `arrow` px along its edge. */
export interface Placement {
  left: number;
  top: number;
  /**
   * The caption's side the arrow is on: 'top' when the caption sits below its anchor, 'right'
   * when it sits to the anchor's left. `arrow` runs along that side.
   */
  side: 'top' | 'bottom' | 'left' | 'right';
  arrow: number;
}

/**
 * Places a caption of `size` for an anchor, all in the same coordinates: on the side `prefer`
 * says when there is room (below by default), else the other. An anchor too tall for either
 * (a diagram) gets the caption beside it, pointing in from the left or the right. The caption
 * stays inside `bounds`, with a margin. `x` is where along the anchor the arrow points
 * (default: its left edge plus a little, the start of a line).
 */
export function placeCaption(anchor: Rect, size: { width: number; height: number }, bounds: Rect, x?: number, prefer: 'below' | 'above' = 'below', gap = 12): Placement {
  const m = 8;
  const clampTop = (y: number): number => Math.max(bounds.top + m, Math.min(y, bounds.top + bounds.height - m - size.height));
  const clampLeft = (v: number): number => Math.max(bounds.left + m, Math.min(v, bounds.left + bounds.width - m - size.width));
  const below = anchor.top + anchor.height + gap;
  const above = anchor.top - gap - size.height;
  const roomBelow = bounds.top + bounds.height - m - below >= size.height;
  const roomAbove = above >= bounds.top + m;
  if (!roomBelow && !roomAbove) {
    const py = anchor.top + Math.min(anchor.height / 2, 56);
    const toLeft = anchor.left - gap - size.width;
    const toRight = anchor.left + anchor.width + gap;
    const side = toLeft >= bounds.left + m ? 'right' : toRight + size.width <= bounds.left + bounds.width - m ? 'left' : null;
    if (side) {
      const top = clampTop(py - size.height / 2);
      return { left: side === 'right' ? toLeft : toRight, top, side, arrow: Math.max(14, Math.min(size.height - 14, py - top)) };
    }
  }
  const px = x ?? anchor.left + Math.min(28, anchor.width / 2);
  const side: Placement['side'] = prefer === 'above' ? (roomAbove || !roomBelow ? 'bottom' : 'top') : roomBelow || !roomAbove ? 'top' : 'bottom';
  const top = clampTop(side === 'top' ? below : above);
  const left = clampLeft(px - 30);
  const arrow = Math.max(14, Math.min(size.width - 14, px - left));
  return { left, top, side, arrow };
}
