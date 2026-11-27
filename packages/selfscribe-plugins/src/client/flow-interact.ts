/**
 * `flow`: what a reader can do with a drawn diagram. Switches and push buttons in a circuit can
 * be flipped and pressed, and the current, the lamps and the motors follow at once. A diagram
 * with `set start=STATE` is a state machine: the reader clicks the events leaving the current
 * state and watches it move. With `move` lines it is driven over an ordinary drawing instead: the
 * events go from stop to stop, and a packet travels the boxes between along their links (the
 * path's dot, flow-path.ts). The diagram's own text is never rewritten: a redraw (or an export,
 * or print) shows it as written, unless `set keep=` keeps what was clicked in a data block of
 * the document (flow-keep.ts, which listens to the events these dispatch).
 */

import { h, s } from "./dom.js";
import { isPart, type FlowDiagram, type FlowLink, type FlowNode, type PartName, type Speed } from "./flow-parse.js";
import { PART_NAMES, isSwitch, liveWires, switchPaths, writtenOpen } from "./flow-circuit.js";
import { dropToken, travelOnce } from "./flow-path.js";

/**
 * A stop of a machine driven over the drawing, as the reader is told it: the box's words, after
 * the title of the group it is in when it has one ("INPUT filter"), since a detailed map often
 * has boxes of the same name in different groups.
 */
export function stopName(d: FlowDiagram, id: string): string {
  const n = d.nodes.find((x) => x.id === id);
  const own = (n?.text || id).replace(/\s*\n\s*/g, " ");
  const g = n?.parent ? d.groups.find((x) => x.id === n.parent) : undefined;
  const title = g?.text.replace(/\s*\n\s*/g, " ").trim();
  return title && !own.toLowerCase().includes(title.toLowerCase()) ? `${title} ${own}` : own;
}

/** What a screen reader hears for a part that is not a control: "Lamp 1, lamp, on". */
export function partAria(n: FlowNode & { shape: PartName }, lit: boolean): string {
  const name = PART_NAMES[n.shape];
  return [n.text, n.text.toLowerCase() === name.toLowerCase() ? "" : name, lit ? "on" : ""].filter(Boolean).join(", ");
}

/** Puts the paths of a part's symbol into `sym`: a switch or a button in the state given. */
export function fillSymbol(doc: Document, sym: Element, shape: PartName, closed: boolean): void {
  sym.replaceChildren(...switchPaths(shape, closed).map((p) => s(doc, "path", { class: p.cls ? `selfp-fl-sym is-${p.cls}` : "selfp-fl-sym", d: p.d })));
}

const nodeEl = (svg: Element, id: string) => svg.querySelector<SVGGElement>(`.selfp-fl-node[data-id="${id}"]`);
const lightable = (shape: string) => shape === "lamp" || shape === "led" || shape === "motor";

// ------------------------------------------------------------------ switches

/** The words a switch or button says about itself, for its label and its tooltip. */
export function switchLabel(n: FlowNode, closed: boolean): string {
  if (n.shape === "button") return `${n.text || "Push button"}: ${closed ? "pressed" : "not pressed"}. Hold it down to close it.`;
  return `${n.text || "Switch"}: ${closed ? "closed" : "open"}. Click to ${closed ? "open" : "close"}.`;
}

/**
 * Makes the switches and push buttons of `svg` work. A switch flips on a click, Enter or Space;
 * a button is closed while the pointer, Enter or Space holds it down. Each change works out the
 * current again and updates the wires, the lamps, the LEDs and the motors. `closed` starts some
 * switches otherwise than written (kept in the document, flow-keep.ts). Each change says so
 * with a `selfp-fl-switch` event; a `selfp-fl-set` event moves a switch from elsewhere. Returns
 * the open set, which the caller may read (tests do).
 */
export function attachSwitches(doc: Document, svg: SVGElement, d: FlowDiagram, closed?: ReadonlyMap<string, boolean>): Set<string> {
  const open = writtenOpen(d);
  const controls = d.nodes.filter((n) => isSwitch(n.shape));
  for (const [id, c] of closed ?? []) {
    if (!controls.some((n) => n.id === id && n.shape !== "button")) continue;
    if (c) open.delete(id);
    else open.add(id);
  }
  if (!controls.length) return open;
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const show = (n: FlowNode): void => {
    const el = nodeEl(svg, n.id);
    if (!el) return;
    const closed = !open.has(n.id);
    const sym = el.querySelector(".selfp-fl-symbol");
    if (sym) fillSymbol(doc, sym, n.shape as PartName, closed);
    el.classList.toggle("is-closed", closed);
    el.setAttribute(n.shape === "button" ? "aria-pressed" : "aria-checked", String(closed));
    el.setAttribute("aria-label", switchLabel(n, closed));
    let title = el.querySelector(":scope > title");
    if (!title) {
      title = s(doc, "title");
      el.insertBefore(title, el.firstChild);
    }
    title.textContent = switchLabel(n, closed);
  };
  const update = (): void => {
    const live = liveWires(d, open);
    for (const n of controls) show(n);
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-link.is-wire"))) {
      if (!el.querySelector(".selfp-fl-run")) continue;
      const on = live === null || live.has(el.getAttribute("data-link") ?? "");
      el.classList.toggle("is-moving", on);
      el.classList.toggle("is-stopped", !on);
    }
    for (const n of d.nodes) {
      if (!lightable(n.shape)) continue;
      const el = nodeEl(svg, n.id);
      const lit = live !== null && d.links.some((L) => live.has(L.id) && (L.from === n.id || L.to === n.id));
      el?.classList.toggle("is-lit", lit);
      el?.setAttribute("aria-label", partAria(n as FlowNode & { shape: PartName }, lit));
    }
  };
  const decorate = (): void => {
    for (const n of controls) {
      const el = nodeEl(svg, n.id);
      if (!el) continue;
      el.classList.add("is-control");
      el.setAttribute("role", n.shape === "button" ? "button" : "switch");
      el.setAttribute("tabindex", "0");
    }
  };
  decorate();
  update();
  // Drawn again in another state: the new boxes become switches again, as the reader left them.
  svg.addEventListener("selfp-fl-redrawn", () => {
    decorate();
    update();
  });

  const controlOf = (t: EventTarget | null): FlowNode | null => {
    const el = (t as Element | null)?.closest?.(".selfp-fl-part.is-control");
    return el ? (byId.get(el.getAttribute("data-id") ?? "") ?? null) : null;
  };
  const set = (n: FlowNode, closed: boolean): void => {
    if (closed === !open.has(n.id)) return;
    if (closed) open.delete(n.id);
    else open.add(n.id);
    update();
    svg.dispatchEvent(new (doc.defaultView?.CustomEvent ?? CustomEvent)("selfp-fl-switch", { detail: { id: n.id, closed } }));
  };
  // Moved from elsewhere (another showing of the diagram, or the document's data).
  svg.addEventListener("selfp-fl-set", (e) => {
    const { kind, id, value } = (e as CustomEvent<{ kind: string; id: string; value: string }>).detail;
    const n = kind === "switch" ? byId.get(id) : undefined;
    if (n && n.shape !== "button") set(n, value === "closed");
  });
  svg.addEventListener("click", (e) => {
    const n = controlOf(e.target);
    if (n && n.shape !== "button") set(n, open.has(n.id));
  });
  svg.addEventListener("pointerdown", (e) => {
    const n = controlOf(e.target);
    if (n?.shape === "button") set(n, true);
  });
  const release = (): void => {
    for (const n of controls) if (n.shape === "button") set(n, false);
  };
  svg.addEventListener("pointerup", release);
  svg.addEventListener("pointerleave", release);
  svg.addEventListener("pointercancel", release);
  svg.addEventListener("focusout", release);
  svg.addEventListener("keydown", (e) => {
    const k = e as KeyboardEvent;
    const n = controlOf(k.target);
    if (!n || (k.key !== "Enter" && k.key !== " ")) return;
    k.preventDefault();
    if (n.shape === "button") set(n, true);
    else if (!k.repeat) set(n, open.has(n.id));
  });
  svg.addEventListener("keyup", (e) => {
    const n = controlOf(e.target);
    if (n?.shape === "button" && ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ")) set(n, false);
  });
  return open;
}

// ------------------------------------------------------------------ state machines

export interface Move {
  /** The link it leaves by (the first of a move line's hops); null where none joins them. */
  link: FlowLink | null;
  from: string;
  to: string;
  /** The event: the link's text, or "Go to …" for a link without one. */
  label: string;
  /** A move line's boxes, from stop to stop, which the packet travels (flow-path.ts). */
  via?: readonly string[];
  speed?: Speed;
}

/**
 * The moves out of `state`, one per event. `->` and `=>` go one way, `<-` the other, and `<->`
 * and `--` either way. When several links leave with the same event, the first one written wins.
 * A diagram with `move` lines is driven by those instead: the moves whose first box is `state`.
 */
export function movesFrom(d: FlowDiagram, state: string): Move[] {
  const nodes = new Map(d.nodes.map((n) => [n.id, n]));
  const out: Move[] = [];
  const seen = new Set<string>();
  if (d.moves?.length) {
    for (const m of d.moves) {
      const [from, next] = m.stops as [string, string];
      const to = m.stops[m.stops.length - 1] as string;
      if (from !== state) continue;
      const label = m.text || `Go to ${stopName(d, to)}`;
      if (seen.has(label)) continue;
      seen.add(label);
      const link = d.links.find((L) => L.from === from && L.to === next) ?? d.links.find((L) => L.from === next && L.to === from) ?? null;
      out.push({ link, from, to, label, via: m.stops, ...(m.speed ? { speed: m.speed } : {}) });
    }
    return out;
  }
  for (const L of d.links) {
    if (!nodes.has(L.from) || !nodes.has(L.to)) continue;
    const both = (L.start === "none") === (L.end === "none");
    const ways: [string, string][] = both ? [[L.from, L.to], [L.to, L.from]] : L.back || (L.start !== "none" && L.end === "none") ? [[L.to, L.from]] : [[L.from, L.to]];
    for (const [a, b] of ways) {
      if (a !== state) continue;
      const label = L.text.replace(/\s*\n\s*/g, " ") || `Go to ${nodes.get(b)?.text.replace(/\s*\n\s*/g, " ") || b}`;
      if (seen.has(label)) continue;
      seen.add(label);
      out.push({ link: L, from: a, to: b, label });
      if (L.from === L.to) break;
    }
  }
  return out;
}

/** How long the highlight takes to travel along a link. */
const FIRE_MS = 450;
/** How many states of the trail are shown. */
const TRAIL = 8;

/**
 * The panel under a state machine: where it is now, a button for each event that can happen
 * from there, Reset, and the trail of states so far. The current state is lit in the diagram,
 * and the links it can leave by are lit and can be clicked too. `at` resumes in another state
 * than the start (kept in the document, flow-keep.ts); a `selfp-fl-set` event moves it from
 * elsewhere, without the travelling highlight, which has played where the move was made.
 */
export function machinePanel(doc: Document, svg: SVGElement, d: FlowDiagram, reduced: boolean, at?: string): HTMLElement {
  const start = d.start ?? d.nodes[0]?.id ?? "";
  // Driven over the drawing (`move` lines), a stop is named with its group: "INPUT filter".
  const nameOf = (id: string) => (d.moves?.length ? stopName(d, id) : (d.nodes.find((n) => n.id === id)?.text || id).replace(/\s*\n\s*/g, " "));
  let cur = at ?? start;
  let trail = [cur];
  // Taken up part way: the trail does not know how it got here.
  let resumed = cur !== start;
  /** Stops the move under way (a timer, or the packet travelling); undefined when none is. */
  let busy: (() => void) | undefined;
  const now = h(doc, "strong", { class: "selfp-fl-m-state" });
  const status = h(doc, "div", { class: "selfp-fl-m-now", "aria-live": "polite", "aria-atomic": "true" }, h(doc, "span", { class: "selfp-fl-m-key" }, "Now"), " ", now);
  const events = h(doc, "div", { class: "selfp-fl-m-events", role: "group", "aria-label": "What can happen next" });
  const reset = h(doc, "button", { type: "button", class: "selfp-fl-m-reset", title: "Go back to the start" }, "Reset") as HTMLButtonElement;
  const path = h(doc, "div", { class: "selfp-fl-m-trail" });
  const panel = h(doc, "div", { class: "selfp-fl-machine", role: "group", "aria-label": "State machine" }, h(doc, "div", { class: "selfp-fl-m-head" }, status, reset), events, path);
  svg.classList.add("is-machine");

  const linkEls = (id: string) => Array.from(svg.querySelectorAll(`.selfp-fl-link[data-link="${id}"], .selfp-fl-link-label[data-link="${id}"]`));
  let moves: Move[] = [];
  const draw = (): void => {
    // Says where it is, so a state of the same name can be shown.
    svg.dispatchEvent(new (svg.ownerDocument.defaultView?.CustomEvent ?? CustomEvent)("selfp-fl-machine", { detail: cur }));
    moves = movesFrom(d, cur);
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-node"))) el.classList.toggle("is-current", el.getAttribute("data-id") === cur);
    for (const el of Array.from(svg.querySelectorAll(".is-option"))) el.classList.remove("is-option");
    for (const m of moves) for (const el of m.link ? linkEls(m.link.id) : []) el.classList.add("is-option");
    now.textContent = nameOf(cur);
    const hadFocus = panel.contains(doc.activeElement);
    events.replaceChildren(
      ...(moves.length
        ? moves.map((m) => {
            const b = h(doc, "button", { type: "button", class: "selfp-fl-m-event", title: `${m.label}: go to ${nameOf(m.to)}` }, m.label) as HTMLButtonElement;
            b.addEventListener("click", () => fire(m));
            return b;
          })
        : [h(doc, "span", { class: "selfp-fl-m-end" }, "No way on from here.")]),
    );
    reset.disabled = trail.length === 1 && cur === start;
    const shown = trail.slice(-TRAIL).map(nameOf);
    path.textContent = (trail.length > TRAIL || resumed ? "… → " : "") + shown.join(" → ");
    if (hadFocus && !panel.contains(doc.activeElement)) (events.querySelector("button") ?? (reset.disabled ? null : reset))?.focus();
  };
  const settle = (m: Move): void => {
    busy = undefined;
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-fire"))) el.remove();
    for (const el of Array.from(svg.querySelectorAll(".is-firing"))) el.classList.remove("is-firing");
    panel.classList.remove("is-busy");
    cur = m.to;
    trail.push(m.to);
    draw();
  };
  function fire(m: Move): void {
    if (busy !== undefined) return;
    // Over the drawing (`move` lines): the packet travels the boxes, lighting each it rests on.
    if (m.via) {
      svg.dispatchEvent(new (doc.defaultView?.CustomEvent ?? CustomEvent)("selfp-fl-move", { detail: { from: m.from, to: m.to } }));
      if (reduced) {
        dropToken(svg);
        return settle(m);
      }
      const lightOn = (id: string): void => {
        if (!id) return;
        for (const el of Array.from(svg.querySelectorAll(".selfp-fl-node"))) el.classList.toggle("is-current", el.getAttribute("data-id") === id);
      };
      const stop = travelOnce(doc, svg, d, m.via, { ...(m.speed ? { speed: m.speed } : {}), rest: lightOn, done: () => settle(m) });
      if (!stop) return settle(m);
      for (const el of Array.from(svg.querySelectorAll(".is-option"))) el.classList.remove("is-option");
      panel.classList.add("is-busy");
      for (const b of Array.from(events.querySelectorAll("button"))) (b as HTMLButtonElement).disabled = true;
      busy = stop;
      return;
    }
    const line = m.link ? svg.querySelector(`.selfp-fl-link[data-link="${m.link.id}"]`) : null;
    if (reduced || !line || !m.link) return settle(m);
    // A copy of the line draws itself from the state left to the one reached.
    const d0 = line.querySelector(".selfp-fl-line")?.getAttribute("d") ?? "";
    line.classList.add("is-firing");
    line.appendChild(s(doc, "path", { class: m.from === m.link.from ? "selfp-fl-fire" : "selfp-fl-fire is-back", d: d0, pathLength: 1, "aria-hidden": "true" }));
    panel.classList.add("is-busy");
    for (const b of Array.from(events.querySelectorAll("button"))) (b as HTMLButtonElement).disabled = true;
    const timer = setTimeout(() => settle(m), FIRE_MS);
    busy = () => clearTimeout(timer);
  }
  const halt = (): void => {
    busy?.();
    busy = undefined;
    dropToken(svg);
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-fire"))) el.remove();
    for (const el of Array.from(svg.querySelectorAll(".is-firing"))) el.classList.remove("is-firing");
    panel.classList.remove("is-busy");
  };
  reset.addEventListener("click", () => {
    halt();
    cur = start;
    trail = [start];
    resumed = false;
    draw();
  });
  // Moved from elsewhere: straight there.
  svg.addEventListener("selfp-fl-set", (e) => {
    const { kind, value } = (e as CustomEvent<{ kind: string; value: string }>).detail;
    if (kind !== "state" || value === cur || !d.nodes.some((n) => n.id === value)) return;
    halt();
    cur = value;
    if (value === start) {
      trail = [start];
      resumed = false;
    } else trail.push(value);
    draw();
  });
  // The lit links in the diagram can be clicked as well as the buttons.
  svg.addEventListener("click", (e) => {
    const el = (e.target as Element | null)?.closest?.(".is-option");
    const m = el && moves.find((x) => x.link?.id === el.getAttribute("data-link"));
    if (m) fire(m);
  });
  // Drawn again in another state: the current state and its ways on are lit again.
  svg.addEventListener("selfp-fl-redrawn", () => draw());
  draw();
  return panel;
}

/** True when `d` should be run as a state machine: it says where to start. */
export const isMachine = (d: FlowDiagram) => d.start !== undefined && d.nodes.some((n) => n.id === d.start && !isPart(n.shape));
