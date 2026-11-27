/**
 * Letting plugins clean up (v1.6): a host can say what to do with a drawn block the editor
 * throws away for good (`setBlockDisposer`), typically `dispose` from `selfscribe/client`, which
 * runs the clean-up functions plugins returned (timers, observers, a library's widget). Blocks
 * the preview or hybrid mode only park for a cheap remount are not released.
 */

/**
 * The attribute a host puts on plugin output that has changed the text it was drawn from (a
 * habit ticked, a vote cast). What it shows no longer matches its HTML, so it is never parked
 * for a remount: the same HTML coming back is drawn afresh.
 */
export const EDITED_MARK = 'data-self-edited';

/** Whether `el` is, or holds, plugin output that has changed its own text. */
export function wasEdited(el: Element): boolean {
  return el.hasAttribute(EDITED_MARK) || el.querySelector(`[${EDITED_MARK}]`) !== null;
}

let disposer:((el: Element) => void) | null = null;

/** Sets what happens to a block element that is thrown away; null for nothing. */
export function setBlockDisposer(fn: ((el: Element) => void) | null): void {
  disposer = fn;
}

/** Releases `node` (a drawn block, or anything holding plugin output). Never throws. */
export function releaseBlock(node: Node | null | undefined): void {
  if (!disposer || !node || node.nodeType !== 1) return;
  try {
    disposer(node as Element);
  } catch {
    // A plugin's clean-up must not break the editor.
  }
}
