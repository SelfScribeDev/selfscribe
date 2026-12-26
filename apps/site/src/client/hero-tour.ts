// The front page's tours: the app's tours (`selfscribe/tutorials`), played into the hero's
// CodeMirror panels, with the same captions that fly to the line being typed or the part of the
// page it made. A click or a key in the text, or Escape, hands the document over.

import type { EditorView } from '@codemirror/view';
import { TUTORIALS, TutorialPlayer, placeCaption, type PlayerState, type Rect, type Surface, type Tutorial } from 'selfscribe/tutorials';
import { tourIcon } from '../shared/tour-icons.ts';
import { holdPage, makeLive } from './hero-live.ts';
import { onPress } from './press.ts';

export interface Tours {
  /** Plays tour `id` from its start (showing its panel). */
  play(id: string): void;
  /** The reader took the text: stop and leave it to them. */
  handOver(): void;
  /** Whether a tour is playing or paused. */
  running(): boolean;
}

const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const drawn = (r: DOMRect | undefined): r is DOMRect => r !== undefined && (r.width > 0 || r.height > 0);
const within = (r: Rect, o: DOMRect): Rect => ({ left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/**
 * Sets up the tours in `fig` (the hero's window). `select(id)` shows a panel and marks its card;
 * `touched()` tells the page the reader has taken over.
 */
export function startTours(fig: HTMLElement, select: (id: string) => void, touched: () => void): Tours {
  const panels = Array.from(fig.querySelectorAll<HTMLElement>('.demo-panel'));
  const cards = Array.from(document.querySelectorAll<HTMLElement>('.tour-card'));
  const play = fig.querySelector<HTMLButtonElement>('[data-tour-play]');
  const label = fig.querySelector<HTMLElement>('[data-tour-label]');
  const steps = fig.querySelector<HTMLElement>('[data-tour-steps]');
  const actions = fig.querySelector<HTMLElement>('[data-tour-actions]');
  const timing = fig.querySelector<HTMLElement>('[data-demo-timing]');

  // What floats over the window: the caption, the caret, the glow, and the words read out.
  const cap = el('div', 'tour-cap', { 'aria-hidden': 'true', 'data-side': 'none' });
  const caret = el('span', 'tour-caret', { 'aria-hidden': 'true' });
  caret.hidden = true;
  const live = el('div', 'visually-hidden', { 'aria-live': 'polite' });
  fig.append(caret, cap, live);

  const players = new Map<string, { player: TutorialPlayer; view: EditorView; panel: HTMLElement }>();
  let active: { player: TutorialPlayer; view: EditorView; panel: HTMLElement } | null = null;
  let last: PlayerState | null = null;
  let frame = 0;
  /** The caption whose pulse has been drawn. */
  let pulsed = -1;

  const pageRoot = (panel: HTMLElement): ShadowRoot | null => panel.querySelector<HTMLElement>('.demo-out .preview-host')?.shadowRoot ?? null;

  /** Where the page shows ink (its text, boxes and pictures), in `f`'s coordinates. */
  function ink(panel: HTMLElement, f: DOMRect): Rect[] {
    const root = pageRoot(panel);
    const out = panel.querySelector<HTMLElement>('.demo-out')?.getBoundingClientRect();
    if (!root || !out) return [];
    const rects: Rect[] = [];
    const add = (r: DOMRect): void => {
      const top = Math.max(r.top, out.top);
      const bottom = Math.min(r.bottom, out.bottom);
      if (r.width > 0 && bottom > top) rects.push({ left: r.left - f.left, top: top - f.top, width: r.width, height: bottom - top });
    };
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n && rects.length < 400; n = walk.nextNode()) {
      if (!n.textContent?.trim()) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) add(r);
    }
    for (const e of root.querySelectorAll('input, img, svg, canvas, progress, meter')) add(e.getBoundingClientRect());
    return rects;
  }

  /** How much of `rects` a box at `a` would hide. */
  const covered = (a: Rect, rects: readonly Rect[]): number =>
    rects.reduce((sum, r) => sum + Math.max(0, Math.min(a.left + a.width, r.left + r.width) - Math.max(a.left, r.left)) * Math.max(0, Math.min(a.top + a.height, r.top + r.height) - Math.max(a.top, r.top)), 0);

  function ensure(id: string): typeof active {
    const had = players.get(id);
    if (had) return had;
    const t = TUTORIALS.find((x) => x.id === id);
    const panel = panels.find((p) => p.dataset['demo'] === id);
    const view = panel ? makeLive(panel) : null;
    if (!t || !panel || !view) return null;
    const surface: Surface = {
      text: () => view.state.doc.toString(),
      replace: (from, to, insert) => {
        view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.tour' });
        follow(view, from + insert.length);
      },
      select: (from, to) => view.dispatch({ selection: { anchor: from, head: to } }),
      anchorRect: (pos) => {
        const c = view.coordsAtPos(pos);
        return c ? { left: c.left, top: c.top, width: c.right - c.left, height: c.bottom - c.top } : null;
      },
      pageRect: (selector) => {
        const r = pageRoot(panel)?.querySelector(selector)?.getBoundingClientRect();
        return drawn(r) ? r : null;
      },
    };
    const entry = { panel, view, player: new TutorialPlayer(t, { surface, reducedMotion: reduced, onChange: (s) => entry.player === active?.player && render(s) }) };
    // Typing or clicking in the text hands it over.
    const take = (e: Event): void => {
      if (e instanceof KeyboardEvent && (e.key === 'Tab' || e.key === 'Escape' || e.key === 'Shift' || e.ctrlKey || e.metaKey || e.altKey)) return;
      if (entry.player === active?.player) hand();
    };
    // A tap or a click, not a swipe that scrolls the page (press.ts).
    onPress(view.contentDOM, take);
    view.contentDOM.addEventListener('keydown', take);
    // The reader's own edits can add or take away `set theme` too.
    view.contentDOM.addEventListener('input', () => entry.player === active?.player && theme(view));
    view.scrollDOM.addEventListener('scroll', schedule, { passive: true });
    panel.querySelector('.demo-out')?.addEventListener('scroll', schedule, { passive: true });
    const out = panel.querySelector('.demo-out');
    if (out) onPress(out, () => running() && hand());
    players.set(id, entry);
    return entry;
  }

  /** Keeps the line being typed in view, inside the editor only (never the whole page). */
  function follow(view: EditorView, pos: number): void {
    const c = view.coordsAtPos(pos);
    const box = view.scrollDOM.getBoundingClientRect();
    if (!c) return;
    if (c.bottom > box.bottom - 16 || c.top < box.top + 8) view.scrollDOM.scrollTop += c.top - box.top - box.height / 2;
  }

  function running(): boolean {
    const p = active?.player.state.phase;
    return p === 'playing' || p === 'paused';
  }

  function hand(): void {
    touched();
    active?.player.handOver();
  }

  /**
   * `set theme NAME` in the rules dresses the app for a document; here, where there is no app,
   * it dresses the demo window (the one theme the tours use, cyber-dark).
   */
  function theme(view: EditorView): void {
    const text = view.state.doc.toString();
    const rules = text.slice(0, text.indexOf('\n~~~') + 1);
    const name = /^set theme ([\w-]+)\s*$/m.exec(rules)?.[1];
    if (name === 'cyber-dark') fig.dataset['demoTheme'] = name;
    else delete fig.dataset['demoTheme'];
  }

  function schedule(): void {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  }

  function render(s: PlayerState): void {
    const t = s.tutorial;
    const playing = s.phase === 'playing' || s.phase === 'paused';
    const fresh = s.seq !== last?.seq;
    fig.dataset['phase'] = s.phase;
    if (active) {
      holdPage(active.panel, s.hold);
      if (!s.hold) theme(active.view);
    }
    // The caption, drawn again (and flown in) when a new one shows.
    const show = s.caption !== '' && s.phase !== 'ready';
    cap.classList.toggle('tour-cap-on', show);
    cap.setAttribute('aria-hidden', String(!show));
    if (fresh || s.phase !== last?.phase) {
      const inner = el('div', 'tour-cap-in');
      if (playing) inner.append(Object.assign(el('span', 'tour-cap-count'), { textContent: `${s.step + 1} of ${t.steps.length}` }));
      inner.append(Object.assign(el('p', 'tour-cap-text'), { textContent: s.caption }));
      if (s.phase === 'done') {
        const next = TUTORIALS[(TUTORIALS.indexOf(t) + 1) % TUTORIALS.length] as Tutorial;
        const row = el('span', 'tour-cap-actions');
        const b = el('button', 'tour-cap-btn', { type: 'button' });
        b.innerHTML = `Next: ${next.title.replace(/[<&]/g, '')} ${tourIcon('arrow', 13)}`;
        b.addEventListener('click', () => api.play(next.id));
        row.append(b);
        inner.append(row);
      }
      cap.replaceChildren(inner);
      if (s.caption && fresh) {
        live.textContent = '';
        setTimeout(() => (live.textContent = s.caption), 120);
      }
    }
    // The controls under the window.
    if (play) {
      play.hidden = false;
      play.innerHTML = tourIcon(s.phase === 'playing' ? 'pause' : 'play', 14);
      play.setAttribute('aria-label', s.phase === 'playing' ? 'Pause the tour' : s.phase === 'paused' ? 'Go on with the tour' : `Watch the tour: ${t.title}`);
    }
    if (label) {
      label.hidden = playing;
      label.textContent = s.phase === 'done' || (s.phase === 'handed' && s.caption) ? 'Watch again' : 'Watch the tour';
    }
    if (steps) {
      steps.hidden = !playing;
      if (playing && (steps.childElementCount !== t.steps.length || fresh)) {
        steps.replaceChildren(
          ...t.steps.map((st, i) => {
            const b = el('button', `tour-step${i === s.step ? ' tour-step-on' : i < s.step ? ' tour-step-done' : ''}`, { type: 'button', 'aria-label': `Step ${i + 1}: ${st.caption}` });
            if (i === s.step) b.setAttribute('aria-current', 'step');
            b.addEventListener('click', () => active?.player.goTo(i));
            return b;
          }),
        );
      }
    }
    if (timing) timing.hidden = playing;
    if (actions && (s.phase !== last?.phase || !actions.hasChildNodes())) {
      if (playing) {
        const skip = el('button', 'tour-link', { type: 'button' });
        skip.textContent = 'Skip';
        skip.addEventListener('click', () => active?.player.finish());
        const mine = el('button', 'tour-link tour-link-strong', { type: 'button' });
        mine.innerHTML = `Try it yourself ${tourIcon('arrow', 13)}`;
        mine.addEventListener('click', () => {
          hand();
          active?.view.focus();
        });
        actions.replaceChildren(skip, mine);
      } else actions.replaceChildren();
    }
    for (const c of cards) {
      const on = c.dataset['demo'] === t.id;
      c.classList.toggle('tour-card-playing', on && playing);
      const bar = c.querySelector<HTMLElement>('.tour-card-bar');
      if (bar) bar.style.transform = on && (playing || s.phase === 'done') ? `scaleX(${s.phase === 'done' ? 1 : (s.step + 0.5) / t.steps.length})` : 'scaleX(0)';
    }
    last = s;
    schedule();
  }

  function layout(): void {
    const s = last;
    if (!s || !active) return;
    const f = fig.getBoundingClientRect();
    const panes = active.panel.getBoundingClientRect();
    const view = active.view;
    // The caret while it types.
    const c = s.caret !== null && s.phase === 'playing' ? view.coordsAtPos(s.caret) : null;
    caret.hidden = !c;
    if (c) {
      caret.style.transform = `translate(${c.left - f.left}px, ${c.top - f.top}px)`;
      caret.style.height = `${c.bottom - c.top}px`;
    }
    // The caption, beside what it points at.
    let anchor: Rect | null = null;
    let x: number | undefined;
    const target = s.target;
    if (target?.kind === 'source') {
      const line = view.state.doc.lineAt(Math.min(target.pos, view.state.doc.length));
      const a = view.coordsAtPos(line.from);
      const b = view.coordsAtPos(line.to);
      if (a && b) anchor = within({ left: a.left, top: a.top, width: Math.max(8, b.right - a.left), height: a.bottom - a.top }, f);
    } else if (target?.kind === 'page') {
      const out = active.panel.querySelector<HTMLElement>('.demo-out');
      const pageEl = pageRoot(active.panel)?.querySelector(target.selector);
      let r = pageEl?.getBoundingClientRect();
      if (out && pageEl && drawn(r)) {
        const o = out.getBoundingClientRect();
        if (r.top < o.top + 8 || r.top > o.bottom - 60) {
          out.scrollTop += r.top - o.top - 40;
          r = pageEl.getBoundingClientRect();
        }
        anchor = within({ left: r.left, top: Math.max(r.top, o.top), width: r.width, height: Math.max(8, Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top)) }, f);
        x = anchor.left + Math.min(anchor.width / 2, 56);
      }
    }
    // The glow on what the step made, once, when it is in view.
    if (s.pulse && pulsed !== s.seq) {
      const r = pageRoot(active.panel)?.querySelector(s.pulse)?.getBoundingClientRect();
      const o = active.panel.querySelector('.demo-out')?.getBoundingClientRect();
      if (drawn(r) && o && r.top >= o.top - 4 && r.top < o.bottom - 20) {
        pulsed = s.seq;
        const p = el('span', 'tour-pulse', { 'aria-hidden': 'true' });
        p.style.transform = `translate(${r.left - f.left - 4}px, ${r.top - f.top - 4}px)`;
        p.style.width = `${r.width + 8}px`;
        p.style.height = `${Math.min(r.bottom, o.bottom) - r.top + 8}px`;
        p.append(el('i', ''));
        fig.append(p);
        setTimeout(() => p.remove(), 1600);
      }
    }
    const b = within(panes, f);
    const size = { width: cap.offsetWidth, height: cap.offsetHeight };
    if (anchor) {
      let p = placeCaption(anchor, size, b, x, target?.kind === 'source' ? 'above' : 'below');
      // On the page, the caption must not hide what it talks about ("tick one off" over the
      // very boxes): of below or above, at the anchor's start or its end, the one over least ink.
      if (target?.kind === 'page') {
        const rects = ink(active.panel, f);
        let best = covered({ left: p.left, top: p.top, ...size }, rects);
        const end = anchor.left + anchor.width - Math.min(anchor.width / 2, 56);
        for (const [px, side] of [[end, 'below'], [x, 'above'], [end, 'above']] as const) {
          if (best === 0) break;
          const q = placeCaption(anchor, size, b, px, side);
          const o = covered({ left: q.left, top: q.top, ...size }, rects);
          if (o < best - 1) {
            best = o;
            p = q;
          }
        }
      }
      cap.style.transform = `translate(${p.left}px, ${p.top}px)`;
      cap.dataset['side'] = p.side;
      cap.style.setProperty('--arrow', `${p.arrow}px`);
    } else {
      cap.style.transform = `translate(${b.left + b.width - size.width - 14}px, ${b.top + b.height - size.height - 14}px)`;
      cap.dataset['side'] = 'none';
    }
  }

  addEventListener('resize', schedule, { passive: true });
  fig.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && running()) {
      e.preventDefault();
      hand();
    }
  });
  play?.addEventListener('click', () => {
    if (!active) {
      const on = panels.find((p) => !p.hidden)?.dataset['demo'] ?? TUTORIALS[0]?.id ?? '';
      api.play(on);
      return;
    }
    if (running()) active.player.toggle();
    else api.play(active.player.state.tutorial.id);
  });

  const api: Tours = {
    play(id) {
      select(id);
      const next = ensure(id);
      if (!next) return;
      if (active && active !== next) active.player.stop();
      active = next;
      delete fig.dataset['demoTheme'];
      const t = next.player.state.tutorial;
      next.player.load(t, 'start');
      next.player.play();
      for (const c of cards) c.querySelector<HTMLElement>('.tour-card-bar')?.style.setProperty('transform', 'scaleX(0)');
      const p = fig.querySelector<HTMLElement>('[data-tour-title]');
      if (p) p.textContent = t.title;
      const q = fig.querySelector<HTMLElement>('[data-tour-promise]');
      if (q) q.textContent = t.promise;
    },
    handOver: hand,
    running,
  };
  return api;
}
