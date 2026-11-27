// Draws one block (a TikZ picture, a flow diagram, a chart…) into an element of any page: the
// same client plugin the Selfscribe app runs, handed a block made from the text.

import type { ClientPlugin, EditHost, HydrateContext } from 'selfscribe/client';
import { applyChanges, utf8Length } from './source.js';

export interface MountOptions {
  /**
   * Lets the reader change the block by hand where its plugin can (a flow diagram's editor).
   * Changes arrive in `onChange` and as a `change` event on the element.
   */
  editable?: boolean;
  /**
   * The text is a whole file, not a block of a page: a flow diagram then opens in its full
   * editor, filling the element. Needs `editable`, and an element with a height.
   */
  whole?: boolean;
  /** Called with the new text after each change made by hand. */
  onChange?: (text: string) => void;
}

/** A block drawn in a page. */
export interface Mounted {
  /** The text as it is now (after changes made by hand). */
  readonly text: string;
  /** Draws another text in its place. */
  update(text: string): void;
  /** Stops timers and listeners and empties the element. */
  destroy(): void;
}

const warned = new Set<string>();

/** A fence no block text is likely to hold: the text sits between two of these in the "document" a plugin edits. */
const FENCE = '~~~~~~~~';

/**
 * Draws `text` with `plugin` inside `target`, replacing what was there. Returns at once; a
 * plugin that loads a library draws when it has arrived.
 */
export function mountBlock(plugin: ClientPlugin, target: Element, text: string, options: MountOptions = {}): Mounted {
  const doc = target.ownerDocument;
  let now = text;
  let cleanup: (() => void) | null = null;
  let live = true;
  let turn = 0;

  // What a plugin that edits sees as the document: the block alone, in a fence (a file's text as it is).
  const file = (): string => (options.whole ? now : `${FENCE}${plugin.name}\n${now}\n${FENCE}\n`);
  const fromFile = (next: string): string | null => {
    if (options.whole) return next;
    const head = `${FENCE}${plugin.name}\n`;
    const tail = `\n${FENCE}\n`;
    if (!next.startsWith(head) || !next.endsWith(tail) || next.length < head.length + tail.length) return null;
    return next.slice(head.length, next.length - tail.length);
  };

  const edits: EditHost = {
    read: async (_el, name) => (name === null ? file() : null),
    propose: async (_el, request) => {
      if (!live || request.file !== null) return false;
      const whole = file();
      const span: readonly [number, number] = [Math.max(0, request.within[0]), Math.min(utf8Length(whole), request.within[1])];
      const changed = applyChanges(whole, span, request.changes);
      const next = changed === null ? null : fromFile(changed);
      if (next === null) return false;
      now = next;
      // The plugin's editor wrote this text and is waiting for the block that holds it.
      queueMicrotask(() => live && draw());
      options.onChange?.(next);
      target.dispatchEvent(new CustomEvent('change', { detail: { text: next }, bubbles: true }));
      return true;
    },
  };

  const ctx: HydrateContext = {
    name: plugin.name,
    root: target,
    warnOnce(key, ...data) {
      if (warned.has(key)) return;
      warned.add(key);
      console.warn(...data);
    },
    ...(options.editable ? { edits } : {}),
  };

  function draw(): void {
    const mine = ++turn;
    const old = cleanup;
    cleanup = null;
    old?.();
    const block = doc.createElement('pre');
    block.setAttribute('data-self-plugin', plugin.name);
    block.textContent = now;
    if (options.whole) target.setAttribute('data-self-flow-file', '');
    target.replaceChildren(block);
    const keep = (result: void | (() => void)): void => {
      if (typeof result !== 'function') return;
      if (live && mine === turn) cleanup = result;
      else result();
    };
    try {
      const result = plugin.hydrate(block, ctx);
      if (result instanceof Promise) result.then(keep, (e: unknown) => console.warn(`selfscribe: could not draw this ${plugin.name} block`, e));
      else keep(result);
    } catch (e) {
      // The text stays on the page, as written.
      console.warn(`selfscribe: could not draw this ${plugin.name} block`, e);
    }
  }

  // The full editor is a tool with the page behind it: the wheel over it works a list inside
  // it that has somewhere to go, and otherwise does not scroll the page away from under it.
  const holdWheel = (e: Event): void => {
    const w = e as WheelEvent;
    for (let el = w.target as Element | null; el && el !== target; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 1) continue;
      const flow = doc.defaultView?.getComputedStyle(el).overflowY;
      if (flow !== 'auto' && flow !== 'scroll') continue;
      const room = w.deltaY < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      if (room) return;
    }
    w.preventDefault();
  };
  if (options.whole) target.addEventListener('wheel', holdWheel, { passive: false });

  draw();
  return {
    get text() {
      return now;
    },
    update(next) {
      if (!live) return;
      now = next;
      draw();
    },
    destroy() {
      if (!live) return;
      live = false;
      target.removeEventListener('wheel', holdWheel);
      cleanup?.();
      cleanup = null;
      target.replaceChildren();
    },
  };
}
