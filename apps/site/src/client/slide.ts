// The front page's slider from a text to its page (src/build/wonder.ts draws both). The words are
// measured where they stand in each, and `selfscribe/morph` moves them. Nothing here needs the
// engine, so it works on a page opened from disk too.

import { Morph, wordsOf } from 'selfscribe/morph';

const PLAY_MS = 2600;

export function startSlide(figure: HTMLElement): void {
  const box = figure.querySelector<HTMLElement>('.slide-stage');
  const text = figure.querySelector<HTMLElement>('.slide-text');
  const pageBox = figure.querySelector<HTMLElement>('.slide-page');
  const root = pageBox?.querySelector('.preview-host')?.shadowRoot;
  const page = root?.querySelector<HTMLElement>('.self-doc');
  const bar = figure.querySelector<HTMLElement>('.slide-bar');
  const slider = bar?.querySelector('input');
  const button = bar?.querySelector('button');
  if (!box || !text || !pageBox || !root || !page || !bar || !slider || !button) return;

  // The page without its words, for the way: its boxes and lines fade in under them.
  const bare = document.createElement('style');
  bare.textContent = '.self-doc.is-bare, .self-doc.is-bare * { color: transparent !important; text-decoration-color: transparent !important; } .self-doc.is-bare input { opacity: 0; }';
  root.append(bare);
  const stage = document.createElement('div');
  stage.className = 'slide-words';
  stage.setAttribute('aria-hidden', 'true');
  box.append(stage);

  let morph: Morph | null = null;
  let playing = false;

  const show = (t: number): void => {
    // At either end the real thing is there, to select and to read.
    text.style.opacity = t <= 0 ? '1' : '0';
    stage.style.visibility = t > 0 && t < 1 ? 'visible' : 'hidden';
    page.classList.toggle('is-bare', t < 1);
    pageBox.style.opacity = String(Math.max(0, Math.min(1, t * 1.8 - 0.8)));
    pageBox.style.pointerEvents = t >= 1 ? 'auto' : 'none';
    slider.value = String(Math.round(t * 1000));
    slider.setAttribute('aria-valuetext', `${Math.round(t * 100)}% page`);
  };
  const label = (): void => {
    button.textContent = playing ? 'Pause' : (morph?.at ?? 0) >= 1 ? 'Back' : 'Play';
  };
  /** Measures the words again: at the start, and when the page's width or colours change. */
  const measure = (): void => {
    const at = morph?.at ?? 0;
    morph?.destroy();
    playing = false;
    page.classList.remove('is-bare');
    const origin = box.getBoundingClientRect();
    morph = new Morph(stage, wordsOf(text, origin, () => 0), wordsOf(page, origin, () => 0, { grounds: true }));
    morph.set(at);
    show(at);
    label();
  };

  bar.hidden = false;
  measure();
  void document.fonts.ready.then(measure);
  let width = box.clientWidth;
  new ResizeObserver(() => {
    if (box.clientWidth === width) return;
    width = box.clientWidth;
    measure();
  }).observe(box);
  const recolour = (): void => void requestAnimationFrame(measure);
  new MutationObserver(recolour).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolour);

  slider.addEventListener('input', () => {
    morph?.stop();
    morph?.set(Number(slider.value) / 1000);
    show(morph?.at ?? 0);
    label();
  });
  button.addEventListener('click', () => {
    if (!morph) return;
    if (playing) {
      morph.stop();
      return;
    }
    const to = morph.at >= 1 ? 0 : 1;
    playing = true;
    label();
    void morph.play(to, PLAY_MS * Math.abs(to - morph.at), show).then(() => {
      playing = false;
      label();
    });
  });
}
