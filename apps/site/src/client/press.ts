// A press that means "this one": a mouse or pen press acts at once, a finger only once it is a
// tap (its click), so a swipe that scrolls the page past a demo does not take it over.

/** Calls `fn` on a press of `target`; returns a function that stops listening. */
export function onPress(target: EventTarget, fn: (e: Event) => void): () => void {
  let touch = false;
  const down = (e: Event): void => {
    touch = (e as PointerEvent).pointerType === 'touch';
    if (!touch) fn(e);
  };
  const click = (e: Event): void => {
    if (!touch) return;
    touch = false;
    fn(e);
  };
  target.addEventListener('pointerdown', down);
  target.addEventListener('click', click);
  return () => {
    target.removeEventListener('pointerdown', down);
    target.removeEventListener('click', click);
  };
}
