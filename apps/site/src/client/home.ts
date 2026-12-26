// Entry for the front page: what every page does (docs.ts), plus the hero: short tours (the
// app's, from `selfscribe/tutorials`) picked from the cards under the window, a document you can
// edit in place with the page following, and the engine's speed. When the reader leaves the page
// alone for a moment with the hero in view, the first tour plays by itself.

import './docs.ts';
import { onPress } from './press.ts';

type Live = typeof import('./hero-live.ts');
type Tour = typeof import('./hero-tour.ts');
let live: Promise<Live> | null = null;
const loadLive = (): Promise<Live> => (live ??= import('./hero-live.ts'));
let tours: Promise<import('./hero-tour.ts').Tours | null> | null = null;

const demo = document.querySelector<HTMLElement>('[data-tours]');
const cards = Array.from(document.querySelectorAll<HTMLButtonElement>('.tour-card'));
const panels = Array.from(document.querySelectorAll<HTMLElement>('.demo-panel'));
const timing = document.querySelector<HTMLElement>('[data-demo-timing]');
const label = document.querySelector<HTMLElement>('[data-tour-label]');
const play = document.querySelector<HTMLButtonElement>('[data-tour-play]');
let touched = false;
/**
 * Opened from disk, the engine cannot start (engine.ts): the pages stay as they were drawn, and
 * the cards only switch between them. The tours and the editing need the site from a web server.
 */
const fromDisk = location.protocol === 'file:';

function current(): HTMLElement | undefined {
  return panels.find((p) => !p.hidden);
}

/** Draws the plugins of a panel's page (a table, a chart), if it has any. */
function draw(panel: HTMLElement | undefined): void {
  if (!panel?.querySelector('.demo-out .preview-host')?.shadowRoot?.querySelector('[data-self-plugin]')) return;
  void import('./hero-draw.ts').then((m) => m.drawPanel(panel));
}

function select(id: string, focus = false): void {
  for (const t of cards) {
    const on = t.dataset['demo'] === id;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  }
  for (const p of panels) p.hidden = p.dataset['demo'] !== id;
  const panel = current();
  const title = document.querySelector<HTMLElement>('[data-tour-title]');
  const promise = document.querySelector<HTMLElement>('[data-tour-promise]');
  if (title && panel?.dataset['title']) title.textContent = panel.dataset['title'];
  if (promise && panel?.dataset['promise']) promise.textContent = panel.dataset['promise'];
  draw(panel);
}

function loadTours(): Promise<import('./hero-tour.ts').Tours | null> {
  tours ??= import('./hero-tour.ts').then((m: Tour) =>
    demo
      ? m.startTours(demo, select, () => {
          touched = true;
        })
      : null,
  );
  return tours;
}

draw(current());

// The demos under the hero, each started when the page nears it (slide.ts, shot.ts, fontbox.ts).
function near(el: Element | null, then: (el: HTMLElement) => void): void {
  if (!(el instanceof HTMLElement)) return;
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      then(el);
    },
    { rootMargin: '600px' },
  );
  seen.observe(el);
}
near(document.querySelector('[data-slide]'), (el) => void import('./slide.ts').then((m) => m.startSlide(el)));
near(document.querySelector('[data-shot]'), (el) => void import('./shot.ts').then((m) => m.startShot(el)));

const fontBox = document.querySelector<HTMLElement>('[data-fontbox]');
const boxRules = fontBox?.querySelector<HTMLTextAreaElement>('.fontbox-rules');
const boxText = fontBox?.querySelector<HTMLTextAreaElement>('.fontbox-text');
const boxNote = fontBox?.querySelector<HTMLElement>('[data-fontbox-note]');
const boxSave = fontBox?.querySelector<HTMLButtonElement>('[data-fontbox-save]');
if (fontBox && boxRules && boxText && boxNote && boxSave) {
  const family = fontBox.dataset['family'] ?? 'Rules';
  if (fromDisk) {
    // The engine that makes a new font needs a web server; the box keeps the font it came with.
    boxRules.readOnly = true;
  } else {
    let wait = 0;
    boxRules.addEventListener('input', () => {
      clearTimeout(wait);
      wait = window.setTimeout(() => void import('./fontbox.ts').then((m) => m.refont(boxRules.value, boxText, family, boxNote)), 180);
    });
    boxSave.hidden = false;
    boxSave.addEventListener('click', async () => {
      const m = await import('./fontbox.ts');
      const font = await m.makeFont(boxRules.value, boxText.value, family);
      if ('problem' in font) {
        boxNote.textContent = font.problem;
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([font.bytes.slice().buffer as ArrayBuffer], { type: 'font/ttf' }));
      a.download = `${family}.ttf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    });
  }
}

// A card plays its tour (from disk, shows its page); the arrow keys move between cards.
for (const t of cards) {
  t.addEventListener('click', () => {
    touched = true;
    const id = t.dataset['demo'] ?? '';
    select(id);
    if (!fromDisk) void loadTours().then((x) => x?.play(id));
  });
  t.addEventListener('keydown', (e) => {
    const i = cards.indexOf(t);
    const next = e.key === 'ArrowRight' ? cards[(i + 1) % cards.length] : e.key === 'ArrowLeft' ? cards[(i - 1 + cards.length) % cards.length] : null;
    if (!next) return;
    e.preventDefault();
    touched = true;
    // A tour playing in the panel being left stops: its steps belong to that panel.
    if (tours) void tours.then((x) => x?.running() && x.handOver());
    select(next.dataset['demo'] ?? '', true);
  });
}

if (play && !fromDisk) {
  // With scripts, the tour can be started by hand from the start.
  play.hidden = false;
  if (label) label.textContent = 'Watch the tour';
  // The first click loads the tours; from then on they handle the button themselves. When a
  // card loaded them already, their own listener has this click too: starting the tour here as
  // well made theirs see it running and pause it.
  const first = (): void => {
    touched = true;
    play.removeEventListener('click', first);
    if (tours) return;
    void loadTours().then((t) => {
      if (t && !t.running()) t.play(current()?.dataset['demo'] ?? '');
    });
  };
  play.addEventListener('click', first);
}

async function edit(panel: HTMLElement, focus: boolean): Promise<void> {
  const m = await loadLive();
  // A tour playing here stops first: the text is the reader's now.
  if (tours) (await tours)?.handOver();
  const view = m.makeLive(panel);
  if (view && focus) view.focus();
}

// A click (or Enter) on the text makes it editable where it was clicked.
for (const p of panels) {
  const src = p.querySelector<HTMLElement>('.demo-src');
  if (!src || fromDisk) continue;
  src.tabIndex = 0;
  src.setAttribute('role', 'button');
  src.setAttribute('aria-label', 'Edit this text');
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      go();
    }
  };
  // Once it is an editor, keys belong to the editor (Space and Enter included).
  let unpress = (): void => undefined;
  const go = (): void => {
    touched = true;
    src.removeEventListener('keydown', onKey);
    unpress();
    src.removeAttribute('role');
    src.removeAttribute('aria-label');
    src.removeAttribute('tabindex');
    void edit(p, true);
  };
  // A tap or a click, not a swipe that scrolls past the demo (press.ts).
  unpress = onPress(src, go);
  src.addEventListener('keydown', onKey);
  // A tour makes the text an editor itself: the click-to-edit is no longer needed.
  new MutationObserver((_, obs) => {
    if (!src.classList.contains('is-live')) return;
    obs.disconnect();
    src.removeEventListener('keydown', onKey);
    unpress();
    src.removeAttribute('role');
    src.removeAttribute('aria-label');
    src.removeAttribute('tabindex');
  }).observe(src, { attributes: true, attributeFilter: ['class'] });
}

// When the page has been left alone a moment: the engine's speed, shown under the demo.
type Idle = (cb: () => void, o?: { timeout: number }) => number;
const idle: Idle = (globalThis as { requestIdleCallback?: Idle }).requestIdleCallback ?? ((cb) => setTimeout(cb, 200) as unknown as number);
function showTiming(): void {
  idle(async () => {
    const m = await loadLive();
    const panel = current();
    const source = panel?.querySelector<HTMLElement>('.demo-src')?.dataset['source'];
    if (source && timing) {
      const ms = await m.timeEngine(source);
      timing.textContent = `Drawn in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms, in your browser`;
    }
    // A tour plays only when asked (a card or its play button): nothing starts by itself.
  });
}
if (!fromDisk) setTimeout(showTiming, 2200);
