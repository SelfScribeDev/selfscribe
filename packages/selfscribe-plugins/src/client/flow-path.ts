/**
 * Paths through a flow diagram (`path incoming "For this machine": door hall kitchen`).
 *
 * A path is a named way through the drawing, box by box. Shown, its boxes and the links between
 * them are lit in its colour, everything else is dimmed, and a packet travels along it: one dot
 * that goes from box to box, resting a moment on each, then starts again. A reader picks a path
 * with the buttons under the diagram, or a step shows one (`step "…" path=incoming`), and can walk
 * the one picked a hop at a time with the back and next buttons beside them.
 *
 * Nothing here changes the drawing: a path is classes on what is drawn and one dot on top, so it
 * works on a diagram in any state, and a diagram drawn again gets its path back. The same dot
 * carries a machine's packet from stop to stop (`move` lines, flow-interact.ts): `travelOnce`.
 */

import type { FlowDiagram, FlowLink, FlowPath, Speed } from "./flow-parse.js";
import { h, s } from "./dom.js";

/** One hop of a path: the link it runs along (null: none joins the two) and which way. */
export interface PathLeg {
  from: string;
  to: string;
  link: FlowLink | null;
  /** The link is written the other way round: the packet runs it from its end to its start. */
  back: boolean;
}

/** The hops of `p`, each with the link that joins its two boxes (a link the right way round first). */
export function legsOf(d: FlowDiagram, p: Pick<FlowPath, "stops">): PathLeg[] {
  const legs: PathLeg[] = [];
  for (let i = 0; i + 1 < p.stops.length; i++) {
    const [from, to] = [p.stops[i] as string, p.stops[i + 1] as string];
    const forward = d.links.find((L) => L.from === from && L.to === to);
    const other = forward ? undefined : d.links.find((L) => L.from === to && L.to === from);
    legs.push({ from, to, link: forward ?? other ?? null, back: !forward && !!other });
  }
  return legs;
}

/** Diagram units a second, by `speed=`. */
const PACE = { slow: 110, on: 190, fast: 330 } as const;
/** How long the packet rests on a box, and at the end before it starts again. */
const REST_MS = 260;
const END_MS = 900;

interface Showing {
  name: string;
  /** The stop the packet is held on, a hop at a time; null while it plays round. */
  at: number | null;
  stop: () => void;
}
const shown = new WeakMap<Element, Showing>();

const ON = "is-on-path";
const NOW = "is-path-now";
/** A machine's packet (`travelOnce`): not a path's, so showing a path leaves it be. */
const TOKEN = "is-token";

function clear(svg: SVGElement): void {
  shown.get(svg)?.stop();
  shown.delete(svg);
  svg.classList.remove("has-path");
  for (const c of Array.from(svg.classList)) if (c.startsWith("is-path-")) svg.classList.remove(c);
  svg.style.removeProperty("--fl-path");
  for (const el of Array.from(svg.querySelectorAll(`.${ON}, .${NOW}`))) el.classList.remove(ON, NOW);
  for (const el of Array.from(svg.querySelectorAll(`.selfp-fl-packet:not(.${TOKEN})`))) el.remove();
}

/** The path shown on `svg` now, or null. */
export function pathShown(svg: SVGElement): string | null {
  return shown.get(svg)?.name ?? null;
}

/** The stop a path is held on (0 is its first box), or null while it plays round or none is shown. */
export function pathHeldAt(svg: SVGElement): number | null {
  return shown.get(svg)?.at ?? null;
}

/** The drawn boxes, by id. */
function nodeEls(svg: SVGElement): Map<string, SVGGElement> {
  const out = new Map<string, SVGGElement>();
  for (const el of Array.from(svg.querySelectorAll<SVGGElement>(".selfp-fl-node"))) out.set(el.getAttribute("data-id") ?? "", el);
  return out;
}

/**
 * Shows path `name` on the drawing (null: none). `still` lights it without the packet going
 * round: a printed or exported copy, and readers who turned motion off. `at` holds the packet on
 * that stop instead of letting it go round (0 is the first box); `from`, the stop it was on, has
 * it travel the hop between them first (unless `still`).
 */
export function showPath(doc: Document, svg: SVGElement, d: FlowDiagram, name: string | null, still: boolean, at: number | null = null, from?: number): void {
  clear(svg);
  const p = name ? d.paths.find((x) => x.name === name) : undefined;
  if (!p) return;
  const legs = legsOf(d, p);
  svg.classList.add("has-path");
  if (p.color?.startsWith("#")) svg.style.setProperty("--fl-path", p.color);
  else svg.classList.add(`is-path-${p.color ?? "accent"}`);

  const byId = (cls: string, attr: string, id: string): SVGGElement[] => Array.from(svg.querySelectorAll<SVGGElement>(`.${cls}`)).filter((el) => el.getAttribute(attr) === id);
  const stops = new Set(p.stops);
  const nodeEl = new Map<string, SVGGElement>();
  for (const [id, el] of nodeEls(svg)) {
    if (!stops.has(id)) continue;
    el.classList.add(ON);
    nodeEl.set(id, el);
  }
  // A group is lit when the path passes a box inside it, however deep.
  const groupOf = new Map(d.groups.map((g) => [g.id, g.parent]));
  const lit = new Set<string>();
  for (const n of d.nodes) {
    if (!stops.has(n.id)) continue;
    for (let g = n.parent, guard = 0; g && guard < 50; g = groupOf.get(g), guard++) lit.add(g);
  }
  for (const el of Array.from(svg.querySelectorAll(".selfp-fl-group"))) if (lit.has(el.getAttribute("data-id") ?? "")) el.classList.add(ON);
  for (const leg of legs) {
    if (!leg.link) continue;
    for (const el of byId("selfp-fl-link", "data-link", leg.link.id)) el.classList.add(ON);
    for (const el of byId("selfp-fl-link-label", "data-link", leg.link.id)) el.classList.add(ON);
  }
  let stop = (): void => undefined;
  const held = at === null ? null : Math.max(0, Math.min(p.stops.length - 1, at));
  if (held !== null) stop = hold(doc, svg, p, legs, nodeEl, held, still ? undefined : from);
  else if (!still) stop = travel(doc, svg, p, legs, nodeEl) ?? stop;
  shown.set(svg, { name: p.name, at: held, stop });
}

/** A point along one hop, `t` from 0 to 1. */
type Track = (t: number) => { x: number; y: number };
interface Run {
  leg: PathLeg;
  len: number;
  at: Track;
}

/** Each hop's line as drawn, to run the packet along; a hop no link joins goes straight across. */
function tracksOf(svg: SVGElement, legs: readonly PathLeg[], nodeEl: ReadonlyMap<string, SVGGElement>): Run[] {
  const centre = (id: string): { x: number; y: number } | null => {
    const el = nodeEl.get(id);
    return el ? { x: Number(el.getAttribute("data-cx")), y: Number(el.getAttribute("data-cy")) } : null;
  };
  const tracks: Run[] = [];
  for (const leg of legs) {
    const line = leg.link ? (Array.from(svg.querySelectorAll<SVGGElement>(".selfp-fl-link")).find((el) => el.getAttribute("data-link") === leg.link?.id)?.querySelector(".selfp-fl-line") as SVGPathElement | null) : null;
    let len = 0;
    try {
      len = line && typeof line.getTotalLength === "function" ? line.getTotalLength() : 0;
    } catch {
      len = 0;
    }
    if (line && len > 0) {
      const back = leg.back;
      tracks.push({ leg, len, at: (t) => line.getPointAtLength((back ? 1 - t : t) * len) });
      continue;
    }
    // No link joins them (the text says so in a problem), or the page cannot measure the line:
    // the packet goes straight across.
    const [a, b] = [centre(leg.from), centre(leg.to)];
    if (!a || !b) continue;
    tracks.push({ leg, len: Math.hypot(b.x - a.x, b.y - a.y), at: (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }) });
  }
  return tracks;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
function packet(doc: Document, svg: SVGElement, token = false): SVGElement {
  const dot = s(doc, "circle", { class: token ? `selfp-fl-packet ${TOKEN}` : "selfp-fl-packet", r: 6, "aria-hidden": "true" });
  svg.appendChild(dot);
  return dot;
}
function placeDot(dot: SVGElement, pt: { x: number; y: number }): void {
  dot.setAttribute("cx", String(r1(pt.x)));
  dot.setAttribute("cy", String(r1(pt.y)));
}

/**
 * Runs `dot` once along `tracks`, a rest on each box between, calling `rest` with the box it
 * rests on ("" while it moves) and `done` once it has arrived, by the clock: a page that draws no
 * frames still arrives on time. Returns how to stop it, which leaves the dot where it is.
 */
function runOnce(doc: Document, dot: SVGElement, tracks: readonly Run[], pace: number, rest: (id: string) => void, done: () => void): () => void {
  const view = doc.defaultView;
  const spans = tracks.map((tr) => ({ tr, run: (tr.len / pace) * 1000 }));
  const total = spans.reduce((n, x) => n + x.run, 0) + REST_MS * Math.max(0, spans.length - 1);
  const first = tracks[0] as Run;
  const last = tracks[tracks.length - 1] as Run;
  placeDot(dot, first.at(0));
  let stopped = false;
  let t0: number | null = null;
  const frame = (now: number): void => {
    if (stopped || !dot.isConnected) return;
    t0 ??= now;
    let t = now - t0;
    if (t >= total) return;
    for (const [i, { tr, run }] of spans.entries()) {
      if (t < run) {
        rest("");
        placeDot(dot, tr.at(run > 0 ? t / run : 1));
        break;
      }
      t -= run;
      if (t < REST_MS && i < spans.length - 1) {
        rest(tr.leg.to);
        placeDot(dot, tr.at(1));
        break;
      }
      t -= REST_MS;
    }
    view?.requestAnimationFrame(frame);
  };
  if (typeof view?.requestAnimationFrame === "function") view.requestAnimationFrame(frame);
  const timer = setTimeout(() => {
    if (stopped) return;
    stopped = true;
    placeDot(dot, last.at(1));
    rest(last.leg.to);
    done();
  }, total);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** The packet held on stop `at` of a path, after travelling the hop from `from` when it is next to it. */
function hold(doc: Document, svg: SVGElement, p: FlowPath, legs: readonly PathLeg[], nodeEl: ReadonlyMap<string, SVGGElement>, at: number, from: number | undefined): () => void {
  const tracks = tracksOf(svg, legs, nodeEl);
  const id = p.stops[at] as string;
  const mark = (on: string): void => {
    for (const [k, el] of nodeEl) el.classList.toggle(NOW, k === on);
  };
  mark(id);
  // A path whose hops cannot be drawn (no box drawn) lights its stop and draws no dot.
  if (tracks.length !== legs.length || !tracks.length) return () => mark("");
  const dot = packet(doc, svg);
  const restAt = (k: number) => (k === 0 ? (tracks[0] as Run).at(0) : (tracks[k - 1] as Run).at(1));
  placeDot(dot, restAt(at));
  const reduced = typeof doc.defaultView?.requestAnimationFrame !== "function";
  if (from === undefined || Math.abs(from - at) !== 1 || reduced) return () => dot.remove();
  // One hop, forward along its track or back along the one it came by.
  const tr = (from < at ? tracks[from] : tracks[at]) as Run;
  const hop: Run = from < at ? tr : { leg: { ...tr.leg, from: tr.leg.to, to: tr.leg.from }, len: tr.len, at: (t) => tr.at(1 - t) };
  // The stop it goes to is lit at once, as the words under the diagram name it.
  const stop = runOnce(doc, dot, [hop], PACE[p.speed ?? "on"], () => undefined, () => undefined);
  return () => {
    stop();
    dot.remove();
  };
}

/** The packet going round: a dot run along the hops by the clock. Returns how to stop it; null where it cannot be drawn. */
function travel(doc: Document, svg: SVGElement, p: FlowPath, legs: readonly PathLeg[], nodeEl: ReadonlyMap<string, SVGGElement>): (() => void) | null {
  const view = doc.defaultView;
  if (!view || typeof view.requestAnimationFrame !== "function") return null;
  const tracks = tracksOf(svg, legs, nodeEl);
  if (!tracks.length) return null;
  const pace = PACE[p.speed ?? "on"];
  // The plan: a rest on the first box, then for each hop the run and a rest on the box it reaches.
  const spans = tracks.map((tr) => ({ tr, run: (tr.len / pace) * 1000 }));
  const total = REST_MS + spans.reduce((n, x) => n + x.run + REST_MS, 0) + END_MS;
  const dot = packet(doc, svg);
  let on: SVGGElement | null = null;
  const rest = (id: string): void => {
    const el = nodeEl.get(id) ?? null;
    if (el === on) return;
    on?.classList.remove(NOW);
    el?.classList.add(NOW);
    on = el;
  };
  let stopped = false;
  let t0: number | null = null;
  const frame = (now: number): void => {
    // A diagram drawn again leaves this dot behind: it stops with the drawing.
    if (stopped || !dot.isConnected) return;
    t0 ??= now;
    let t = (now - t0) % total;
    const first = tracks[0] as Run;
    if (t < REST_MS) {
      rest(first.leg.from);
      placeDot(dot, first.at(0));
    } else {
      t -= REST_MS;
      let done = false;
      for (const { tr, run } of spans) {
        if (t < run) {
          rest("");
          placeDot(dot, tr.at(run > 0 ? t / run : 1));
          done = true;
          break;
        }
        t -= run;
        if (t < REST_MS) {
          rest(tr.leg.to);
          placeDot(dot, tr.at(1));
          done = true;
          break;
        }
        t -= REST_MS;
      }
      // The end: it stays on the last box until the round starts again.
      if (!done) {
        const last = tracks[tracks.length - 1] as Run;
        rest(last.leg.to);
        placeDot(dot, last.at(1));
      }
    }
    view.requestAnimationFrame(frame);
  };
  view.requestAnimationFrame(frame);
  return () => {
    stopped = true;
    on?.classList.remove(NOW);
    dot.remove();
  };
}

/**
 * A machine's packet (`move` lines): one dot that travels `stops` once, along their links, and
 * stays on the last. `rest` is told each box it rests on as it goes ("" while it moves), and
 * `done` when it has arrived. Returns how to stop it (the dot goes); null where nothing can be
 * drawn moving (no frames, or no boxes drawn), and the caller moves at once.
 */
export function travelOnce(doc: Document, svg: SVGElement, d: FlowDiagram, stops: readonly string[], o: { speed?: Speed; rest?: (id: string) => void; done: () => void }): (() => void) | null {
  dropToken(svg);
  if (typeof doc.defaultView?.requestAnimationFrame !== "function") return null;
  const legs = legsOf(d, { stops: [...stops] });
  const tracks = tracksOf(svg, legs, nodeEls(svg));
  if (!tracks.length || tracks.length !== legs.length) return null;
  const dot = packet(doc, svg, true);
  const stop = runOnce(doc, dot, tracks, PACE[o.speed ?? "on"], o.rest ?? (() => undefined), o.done);
  return () => {
    stop();
    dot.remove();
  };
}

/** Takes a machine's packet off the drawing. */
export function dropToken(svg: SVGElement): void {
  for (const el of Array.from(svg.querySelectorAll(`.selfp-fl-packet.${TOKEN}`))) el.remove();
}

/** Small stroked icons for the step buttons (24-unit box). */
const STEP_ICONS: Record<string, string> = {
  prev: "M15 18l-6-6 6-6",
  next: "M9 18l6-6-6-6",
  play: "M7 4.5v15l12-7.5z",
  pause: "M8 5v14M16 5v14",
};
export function stepIcon(doc: Document, name: string): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-icon", viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" });
  svg.appendChild(s(doc, "path", { d: STEP_ICONS[name] ?? "", class: name === "play" ? "is-fill" : undefined }));
  return svg;
}

/**
 * The buttons under a diagram with paths: one a path, pressed while it is shown; pressing it
 * again shows the whole diagram. While one is shown, back, play and next walk it a hop at a
 * time (the arrow keys too), with the stop it is on and how many there are. Calls `pick` with
 * the path's name (or null) and the stop to hold the packet on (null: it goes round). A
 * `selfp-fl-pick` event on the bar (detail: a name or null) picks from elsewhere.
 */
export function pathBar(doc: Document, d: FlowDiagram, first: string | null, pick: (name: string | null, at: number | null, from?: number) => void): HTMLElement {
  const bar = h(doc, "div", { class: "selfp-fl-paths", role: "group", "aria-label": "Paths to follow" });
  bar.appendChild(h(doc, "span", { class: "selfp-fl-paths-label" }, "Follow"));
  let now = first;
  let at: number | null = null;
  const btn = (cls: string, label: string, icon: string): HTMLButtonElement => {
    const b = h(doc, "button", { type: "button", class: `selfp-fl-step-btn ${cls}`, "aria-label": label, title: label }) as HTMLButtonElement;
    b.appendChild(stepIcon(doc, icon));
    return b;
  };
  const back = btn("is-prev", "Back a hop", "prev");
  const play = btn("is-play", "Let it go round", "play");
  const next = btn("is-next", "Next hop", "next");
  const count = h(doc, "span", { class: "selfp-fl-step-count" });
  const caption = h(doc, "span", { class: "selfp-fl-step-caption" });
  const text = h(doc, "span", { class: "selfp-fl-step-text", "aria-live": "polite", "aria-atomic": "true" }, count, caption);
  // Laid out by hand: the walk sits on the bar's row, after the buttons, and wraps under them on a phone.
  const walk = h(doc, "div", { class: "selfp-fl-path-walk", role: "group", "aria-label": "Walk the path a hop at a time" }, back, play, next, text);
  walk.style.cssText = "align-items:center;gap:6px;flex:1 1 16em;min-width:0";
  text.style.cssText = "margin-left:4px";
  const nameOf = (id: string): string => {
    const n = d.nodes.find((x) => x.id === id);
    return (n?.text || id).replace(/\s*\n\s*/g, " ");
  };
  const paint = (): void => {
    const p = now ? d.paths.find((x) => x.name === now) : undefined;
    // Its own display, set here, would win over `hidden`: both follow whether a path is picked.
    walk.hidden = !p;
    walk.style.display = p ? "flex" : "none";
    if (!p) return;
    const last = p.stops.length - 1;
    back.disabled = at === null || at <= 0;
    next.disabled = at !== null && at >= last;
    const going = at === null;
    play.replaceChildren(stepIcon(doc, going ? "pause" : "play"));
    play.setAttribute("aria-label", going ? "Hold it at the start" : "Let it go round");
    play.setAttribute("title", going ? "Hold it at the start" : "Let it go round");
    play.setAttribute("aria-pressed", String(going));
    const k = at ?? 0;
    count.textContent = going ? `${p.stops.length} stops` : `Stop ${k + 1} of ${p.stops.length}`;
    caption.textContent = going ? "Going round" : nameOf(p.stops[k] as string);
    // A button that has just switched off would drop the focus, and the arrow keys with it.
    if ((back.disabled && doc.activeElement === back) || (next.disabled && doc.activeElement === next)) play.focus();
  };
  const buttons = d.paths.map((p) => {
    const b = h(doc, "button", { type: "button", class: `selfp-fl-path-btn${p.color && !p.color.startsWith("#") ? ` is-path-${p.color}` : ""}`, "data-path": p.name, "aria-pressed": String(p.name === first) }, h(doc, "span", { class: "selfp-fl-path-dot", "aria-hidden": "true" }), p.title || p.name) as HTMLButtonElement;
    if (p.color?.startsWith("#")) b.style.setProperty("--fl-path", p.color);
    b.addEventListener("click", () => choose(now === p.name ? null : p.name));
    bar.appendChild(b);
    return b;
  });
  function choose(name: string | null, tell = true): void {
    now = name;
    at = null;
    for (const x of buttons) x.setAttribute("aria-pressed", String(x.getAttribute("data-path") === now));
    paint();
    if (tell) pick(now, null);
  }
  const walkTo = (k: number): void => {
    const p = now ? d.paths.find((x) => x.name === now) : undefined;
    if (!p) return;
    const was = at;
    at = Math.max(0, Math.min(p.stops.length - 1, k));
    paint();
    pick(now, at, was ?? undefined);
  };
  back.addEventListener("click", () => walkTo((at ?? 1) - 1));
  // From going round, next starts at the first box.
  next.addEventListener("click", () => walkTo(at === null ? 0 : at + 1));
  play.addEventListener("click", () => {
    if (at === null) return walkTo(0);
    at = null;
    paint();
    pick(now, null);
  });
  walk.addEventListener("keydown", (e) => {
    const k = (e as KeyboardEvent).key;
    const p = now ? d.paths.find((x) => x.name === now) : undefined;
    if (!p) return;
    const to = k === "ArrowLeft" || k === "ArrowUp" ? (at ?? 1) - 1 : k === "ArrowRight" || k === "ArrowDown" ? (at === null ? 0 : at + 1) : k === "Home" ? 0 : k === "End" ? p.stops.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    walkTo(to);
  });
  bar.addEventListener("selfp-fl-pick", (e) => choose(((e as CustomEvent).detail as string | null) ?? null, false));
  bar.appendChild(walk);
  paint();
  return bar;
}
