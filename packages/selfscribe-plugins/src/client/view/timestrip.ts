/**
 * The time strip under a map of dated records (D220): every record a small bar on a line of
 * days, and a window you drag out, move, stretch, step or play. The map shows what the window
 * meets; the timeline of the same records shades the same days.
 */

import { civilFromDays, daysFromCivil, isoDate } from "./model.js";
import { rangeText } from "./plan.js";

export interface StripItem {
  index: number;
  a: number;
  b: number;
  color: string;
  label: string;
}

export interface StripOptions {
  items: StripItem[];
  lo: number;
  hi: number;
  today: number;
  window: [number, number] | null;
  onWindow(w: [number, number] | null): void;
  onPick(index: number): void;
  /** "5 of 9 records" for a window. */
  count(w: [number, number] | null): string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Attrs = Record<string, string | number | undefined>;
function el(doc: Document, tag: string, attrs: Attrs = {}, ...kids: (Node | string)[]): HTMLElement {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}

const SVG = "http://www.w3.org/2000/svg";
function glyph(doc: Document, paths: string[]): SVGElement {
  const svg = doc.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: "14", height: "14", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  for (const d of paths) {
    const p = doc.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}
const PLAY = ["M6 4v16l13-8Z"];
const PAUSE = ["M7 4h3v16H7Z", "M14 4h3v16h-3Z"];
const PREV = ["m15 18-6-6 6-6"];
const NEXT = ["m9 18 6-6-6-6"];

/** Lanes so that bars of a lane do not overlap (first fit, by start). */
export function lanesOf(items: readonly { a: number; b: number }[]): number[] {
  const order = items.map((x, i) => i).sort((i, j) => items[i]!.a - items[j]!.a);
  const ends: number[] = [];
  const out: number[] = new Array(items.length).fill(0);
  for (const i of order) {
    let lane = ends.findIndex((e) => e < items[i]!.a);
    if (lane < 0) {
      lane = ends.length;
      ends.push(0);
    }
    ends[lane] = items[i]!.b;
    out[i] = lane;
  }
  return out;
}

export function timeStrip(doc: Document, o: StripOptions): { el: HTMLElement; stop(): void } {
  const span = o.hi - o.lo + 1;
  const pct = (day: number) => `${(((day - o.lo) / span) * 100).toFixed(3)}%`;
  let win = o.window;
  let timer = 0;

  const read = el(doc, "span", { class: "v-ts-read", "aria-live": "polite" });
  const playBtn = el(doc, "button", { type: "button", class: "v-ts-btn", "aria-label": "Play", title: "Play: the window moves a day at a time" }, glyph(doc, PLAY));
  const prev = el(doc, "button", { type: "button", class: "v-ts-btn", "aria-label": "Earlier", title: "Earlier" }, glyph(doc, PREV));
  const next = el(doc, "button", { type: "button", class: "v-ts-btn", "aria-label": "Later", title: "Later" }, glyph(doc, NEXT));
  const week = el(doc, "button", { type: "button", class: "v-ts-chip" }, "This week");
  const all = el(doc, "button", { type: "button", class: "v-ts-chip" }, "All dates");
  const head = el(doc, "div", { class: "v-ts-head" }, el(doc, "span", { class: "v-ts-label" }, "When"), read, el(doc, "span", { class: "v-ts-gap" }), prev, playBtn, next, week, all);

  const lanes = lanesOf(o.items);
  const laneCount = Math.max(1, ...lanes.map((l) => l + 1));
  const track = el(doc, "div", { class: "v-ts-track", role: "slider", tabindex: 0, "aria-label": "Time window: drag to choose days, arrow keys move it" });
  track.style.setProperty("--v-ts-lanes", String(Math.min(laneCount, 8)));
  const axis = el(doc, "div", { class: "v-ts-axis", "aria-hidden": "true" });
  let [y, m] = civilFromDays(o.lo);
  for (let guard = 0; guard < 240; guard++) {
    const first = Math.max(o.lo, daysFromCivil(y, m, 1));
    if (first > o.hi) break;
    axis.append(el(doc, "span", { class: "v-ts-month", style: `left:${pct(first)}` }, `${MONTHS[m - 1]}${m === 1 || first === o.lo ? ` ${y}` : ""}`));
    m += span > 700 ? 3 : 1;
    while (m > 12) {
      m -= 12;
      y++;
    }
  }
  const bars = el(doc, "div", { class: "v-ts-bars" });
  o.items.forEach((it, i) => {
    const lane = Math.min(lanes[i]!, 7);
    const b = el(doc, "span", {
      class: "v-ts-bar",
      style: `left:${pct(it.a)};width:max(3px,${(((it.b - it.a + 1) / span) * 100).toFixed(3)}%);top:calc(${lane} * var(--v-ts-lane));--f:${it.color}`,
      title: `${it.label}: ${it.a === it.b ? isoDate(civilFromDays(it.a)) : `${isoDate(civilFromDays(it.a))} to ${isoDate(civilFromDays(it.b))}`}`,
      "data-index": it.index,
    });
    bars.append(b);
  });
  const today = o.today >= o.lo && o.today <= o.hi ? el(doc, "span", { class: "v-ts-today", style: `left:${pct(o.today + 0.5)}`, title: "Today" }) : null;
  const shade = el(doc, "div", { class: "v-ts-window" }, el(doc, "span", { class: "v-ts-grip is-a" }), el(doc, "span", { class: "v-ts-grip is-b" }));
  track.append(axis, bars, shade);
  if (today) track.append(today);
  const root = el(doc, "div", { class: "v-ts" }, head, track);

  const paint = () => {
    shade.hidden = !win;
    track.classList.toggle("has-window", !!win);
    if (win) {
      shade.style.left = pct(win[0]);
      shade.style.width = `${(((win[1] - win[0] + 1) / span) * 100).toFixed(3)}%`;
      track.setAttribute("aria-valuetext", rangeText(civilFromDays(win[0]), civilFromDays(win[1])));
    } else track.setAttribute("aria-valuetext", "all dates");
    for (const b of bars.children) {
      const it = o.items.find((x) => x.index === Number(b.getAttribute("data-index")))!;
      b.classList.toggle("is-out", !!win && !(it.a <= win[1] && it.b >= win[0]));
    }
    read.textContent = `${win ? rangeText(civilFromDays(win[0]), civilFromDays(win[1])) : "All dates"} · ${o.count(win)}`;
    all.setAttribute("aria-pressed", String(!win));
  };
  const set = (w: [number, number] | null, tell = true) => {
    if (w) {
      const len = w[1] - w[0];
      let a = Math.round(w[0]);
      if (a < o.lo) a = o.lo;
      if (a + len > o.hi) a = Math.max(o.lo, o.hi - len);
      w = [a, Math.min(o.hi, a + Math.max(0, Math.round(len)))];
    }
    win = w;
    paint();
    if (tell) o.onWindow(win);
  };

  const dayAt = (clientX: number) => {
    const r = track.getBoundingClientRect();
    return o.lo + Math.floor(((clientX - r.left) / Math.max(1, r.width)) * span);
  };
  track.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const target = e.target as Element;
    const bar = target.closest(".v-ts-bar");
    const grip = target.closest(".v-ts-grip");
    const inWin = target.closest(".v-ts-window");
    const d0 = dayAt(e.clientX);
    const start = win;
    let moved = false;
    track.setPointerCapture(e.pointerId);
    e.preventDefault();
    stop();
    const move = (ev: PointerEvent) => {
      const d = dayAt(ev.clientX);
      if (!moved && Math.abs(ev.clientX - e.clientX) < 3) return;
      moved = true;
      if (grip && start) {
        if (grip.classList.contains("is-a")) set([Math.min(d, start[1]), start[1]]);
        else set([start[0], Math.max(d, start[0])]);
      } else if (inWin && start) set([start[0] + d - d0, start[1] + d - d0]);
      else set([Math.min(d0, d), Math.max(d0, d)]);
    };
    const up = () => {
      track.removeEventListener("pointermove", move);
      track.removeEventListener("pointerup", up);
      track.removeEventListener("pointercancel", up);
      if (moved) return;
      if (bar) o.onPick(Number(bar.getAttribute("data-index")));
      // A click on the days picks that one day; on the window, takes the window away.
      else if (inWin) set(null);
      else set([d0, d0]);
    };
    track.addEventListener("pointermove", move);
    track.addEventListener("pointerup", up);
    track.addEventListener("pointercancel", up);
  });
  track.addEventListener("keydown", (e) => {
    const len = win ? win[1] - win[0] : 6;
    const base = win ?? [o.lo, o.lo + len];
    const step = e.shiftKey ? len + 1 : 1;
    if (e.key === "ArrowRight") set([base[0] + step, base[1] + step]);
    else if (e.key === "ArrowLeft") set([base[0] - step, base[1] - step]);
    else if (e.key === "Escape") set(null);
    else return;
    e.preventDefault();
  });
  const shift = (dir: number) => {
    const w = win ?? [o.lo, Math.min(o.hi, o.lo + 6)];
    const len = w[1] - w[0] + 1;
    set([w[0] + dir * len, w[1] + dir * len]);
  };
  prev.addEventListener("click", () => shift(-1));
  next.addEventListener("click", () => shift(1));
  week.addEventListener("click", () => {
    // Monday to Sunday of this week (days since 1970-01-01 fall on a Thursday).
    const monday = o.today - ((((o.today + 3) % 7) + 7) % 7);
    set([monday, monday + 6]);
  });
  all.addEventListener("click", () => set(null));
  function stop(): void {
    if (timer) clearInterval(timer);
    timer = 0;
    playBtn.replaceChildren(glyph(doc, PLAY));
    playBtn.setAttribute("aria-label", "Play");
  }
  playBtn.addEventListener("click", () => {
    if (timer) return stop();
    let w = win ?? [o.lo, Math.min(o.hi, o.lo + 6)];
    if (w[1] >= o.hi) w = [o.lo, o.lo + (w[1] - w[0])];
    set(w);
    playBtn.replaceChildren(glyph(doc, PAUSE));
    playBtn.setAttribute("aria-label", "Pause");
    timer = setInterval(() => {
      if (!root.isConnected || !win || win[1] >= o.hi) return stop();
      set([win[0] + 1, win[1] + 1]);
    }, 160) as unknown as number;
  });
  paint();
  return { el: root, stop };
}
