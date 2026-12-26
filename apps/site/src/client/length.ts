// A slider for how long a page is (`selfscribe/length`): on the front page (src/build/wonder.ts)
// and in the reader's bar. At rest it stands on a step, so no word is left half gone.

import { cutOut, foldIn, LENGTH_CSS, LENGTH_NAMES, setLength, stepsAt, unfoldIn } from 'selfscribe/length';

export interface Shortenable {
  /** The page is as it should be: the slider can work on it. */
  ready(): void;
  /** Another page is on its way. */
  wait(): void;
}

/** `box` holds the slider and its two labels, `host` the page, `root` what is on it. */
export function shortenable(box: HTMLElement, host: HTMLElement, root: HTMLElement): Shortenable {
  const slider = box.querySelector('input');
  const name = box.querySelector('[data-length-name]');
  const count = box.querySelector('[data-length-count]');
  if (!slider || !name || !count) return { ready: () => undefined, wait: () => undefined };
  const style = document.createElement('style');
  style.textContent = LENGTH_CSS;
  host.before(style);

  let left: readonly number[] = [];
  let at = 0;
  let moving = 0;
  /** Where it is going: keys pressed quickly count from there, not from halfway. */
  let aim = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const set = (to: number): void => {
    at = to;
    setLength(host, to);
    if (slider.valueAsNumber !== Math.round(to)) slider.value = String(Math.round(to));
    const step = stepsAt(to);
    name.textContent = LENGTH_NAMES[step] ?? '';
    count.textContent = `${(left[step] ?? 0).toLocaleString()} of ${(left[0] ?? 0).toLocaleString()} words`;
    slider.setAttribute('aria-valuetext', `${name.textContent}, ${count.textContent}`);
  };
  const glide = (to: number): void => {
    const mine = ++moving;
    aim = to;
    if (calm.matches) {
      set(to);
      return;
    }
    const from = at;
    const start = performance.now();
    const step = (now: number): void => {
      if (mine !== moving) return;
      const t = Math.max(0, Math.min(1, (now - start) / 180));
      set(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const nearest = (n: number): number => Math.round(n / 20) * 20;

  slider.addEventListener('input', () => {
    moving++;
    aim = slider.valueAsNumber;
    set(aim);
  });
  slider.addEventListener('change', () => glide(nearest(at)));
  slider.addEventListener('keydown', (e) => {
    const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 20 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -20 : 0;
    if (!by) return;
    e.preventDefault();
    glide(Math.max(0, Math.min(100, nearest(aim) + by)));
  });
  // The short words that stand for long ones are drawn, not typed: a copy has them too.
  host.addEventListener('copy', (e) => {
    const inside = host.getRootNode() as unknown as { getSelection?: () => Selection | null };
    const sel = inside.getSelection?.() ?? getSelection();
    if (!stepsAt(at) || !sel || sel.isCollapsed || !sel.rangeCount || !e.clipboardData) return;
    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;
    const cut = cutOut(range, nearest(at));
    e.preventDefault();
    e.clipboardData.setData('text/html', cut.innerHTML);
    for (const el of Array.from(cut.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, tr, pre, br'))) el.after('\n');
    e.clipboardData.setData('text/plain', (cut.textContent ?? '').trim());
  });

  return {
    ready: () => {
      if (root.hasAttribute('data-self-folded')) return;
      left = foldIn(root).left;
      // A page with nothing to take away has no use for it.
      box.hidden = left[5] === left[0];
      set(at);
    },
    wait: () => {
      moving++;
      if (root.hasAttribute('data-self-folded')) unfoldIn(root);
      box.hidden = true;
    },
  };
}

/** The front page's own. */
export function startLength(figure: HTMLElement): void {
  const page = figure.querySelector('.preview-host')?.shadowRoot?.querySelector<HTMLElement>('.self-page');
  const root = page?.querySelector<HTMLElement>('.self-doc');
  const bar = figure.querySelector<HTMLElement>('.slide-bar');
  if (page && root && bar) shortenable(bar, page, root).ready();
}
