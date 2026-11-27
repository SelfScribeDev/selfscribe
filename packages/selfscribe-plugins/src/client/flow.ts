/**
 * `flow` (v1.7): boxes and arrows from readable lines, laid out and routed without any
 * library. The parser, layout and router are ported from Flowcraft, the author's own diagram
 * editor (MIT); this module draws the result as SVG with colours from the theme:
 *
 *   node api "API" :service
 *   node db "Orders" :database
 *   link api -> db "SQL"
 *
 * Hovering or focusing a node lights it and its links; the arrow keys move between nodes.
 * `moving` links carry dots that travel along them (CSS only, still in print and with reduced
 * motion), `step` lines add a bar to show the diagram stage by stage (everything shows in an
 * export, in print, and to start with when motion is reduced), and circuit parts are drawn as
 * schematic symbols whose wires carry current only round a closed loop. Switches can be flipped
 * and a `set start=` diagram run as a state machine (flow-interact.ts); `set keep=` keeps what
 * was clicked in a data block of the document (flow-keep.ts). Where the host lets
 * plugins change the text, the diagram can also be edited by hand in place (flow-editor.ts),
 * each change a small edit to the block's text (flow-edit.ts); otherwise nothing is written back. Labels are text nodes, so nothing in the text becomes markup.
 */

import type { ClientPlugin, EditHost, HydrateContext } from "selfscribe/client";
import { attachKeep, keeperFor, slotsOf, startValues, type Slot } from "./flow-keep.js";
import { bodies, editorFor, hydrateEditable } from "./flow-editor.js";
import { showing, type FlowHost } from "./flow-showing.js";
import { editsFor, errorCard, h, lineLabel, prepare, s, sourceOf } from "./dom.js";
import { lanesOf, tieRecords, withLanes } from "./flow-records.js";
import { isPart, parseFlow, type FlowBlock, type FlowDiagram, type FlowNode, type ParseOptions, type PartName } from "./flow-parse.js";
import { LINE, SHAPE_DEFS, TABLE_HEAD, TABLE_ROW, layoutFlow, measure, tableRow, underText, wrap, type Box, type Layout } from "./flow-layout.js";
import { ARROW_DEFS, routeFlow, type LinkGeom } from "./flow-route.js";
import { PART_SIZE, labelSide, liveWires, turnTransform } from "./flow-circuit.js";
import { attachSwitches, fillSymbol, isMachine, machinePanel, partAria } from "./flow-interact.js";
import { applyState, boxesOf, glide, stateAtStep } from "./flow-state.js";
import { pathBar, showPath, stepIcon } from "./flow-path.js";

export { parseFlow } from "./flow-parse.js";
export { layoutFlow } from "./flow-layout.js";
export { routeFlow } from "./flow-route.js";
export { liveWires, loopLayout } from "./flow-circuit.js";

const r1 = (v: number) => Math.round(v * 10) / 10;

/** A theme colour name becomes a class; a #hex colour is set as the element's own. */
function tone(el: SVGElement, color: string | undefined): void {
  if (!color) return;
  if (color.startsWith("#")) el.setAttribute("style", `--selfp-fl:${color}`);
  else el.classList.add(`selfp-fl-${color}`);
  el.classList.add("is-tinted");
}

/** The theme colour a node takes from what it is, unless it names its own. */
const KIND_TONES: Record<string, string> = {
  start: "green", end: "green", stop: "green", terminal: "green", pill: "green",
  decision: "orange", choice: "orange", diamond: "orange",
  database: "teal", db: "teal", store: "teal", cylinder: "teal", table: "teal", entity: "teal",
  person: "purple", user: "purple", actor: "purple",
  cloud: "accent", service: "accent",
  note: "yellow",
};
const kindTone = (n: FlowNode): string | undefined => (n.kind && Object.hasOwn(KIND_TONES, n.kind) ? KIND_TONES[n.kind] : Object.hasOwn(KIND_TONES, n.shape) ? KIND_TONES[n.shape] : undefined);
/** Groups without a colour of their own take the next of these. */
const GROUP_TONES = ["accent", "teal", "purple", "green", "orange"];

/** Centred lines of text in `box` (or left-aligned, or right-aligned). */
function textLines(doc: Document, lines: string[], box: Box, cls: string, anchor: "start" | "middle" | "end" = "middle"): SVGElement {
  const x = anchor === "start" ? box.x : anchor === "end" ? box.x + box.w : box.x + box.w / 2;
  const y0 = box.y + (box.h - lines.length * LINE) / 2 + LINE / 2;
  const t = s(doc, "text", { class: cls, x: r1(x), "text-anchor": anchor, "dominant-baseline": "central" });
  lines.forEach((line, i) => t.appendChild(s(doc, "tspan", { x: r1(x), y: r1(y0 + i * LINE) }, line || " ")));
  return t;
}

/** Where a part's label goes: outside its box, on the side away from its wires. */
export function partLabel(n: FlowNode, b: Box, turn: number): (Box & { lines: string[]; anchor: "start" | "middle" | "end" }) | null {
  if (!n.text) return null;
  const lines = wrap(n.text, 120, 12);
  const w = Math.max(...lines.map((l) => measure(l, 12)));
  const h = lines.length * LINE;
  const side = labelSide(n.shape, turn);
  if (side === "n") return { x: b.x, y: b.y - h - 4, w: b.w, h, lines, anchor: "middle" };
  if (side === "s") return { x: b.x, y: b.y + b.h + 4, w: b.w, h, lines, anchor: "middle" };
  if (side === "e") return { x: b.x + b.w + 7, y: b.y + (b.h - h) / 2, w, h, lines, anchor: "start" };
  return { x: b.x - 7 - w, y: b.y + (b.h - h) / 2, w, h, lines, anchor: "end" };
}

/** A circuit part: its schematic symbol, turned to lie along its wires, and its label beside it. */
function drawPart(doc: Document, n: FlowNode & { shape: PartName }, b: Box, turn: number, lit: boolean): SVGElement {
  const g = s(doc, "g", {
    class: `selfp-fl-node selfp-fl-part selfp-fl-${n.shape}${lit ? " is-lit" : ""}`,
    transform: `translate(${b.x} ${b.y})`,
    "data-id": n.id,
    "data-cx": r1(b.x + b.w / 2),
    "data-cy": r1(b.y + b.h / 2),
    tabindex: -1,
    role: "img",
    "aria-label": partAria(n, lit),
  });
  tone(g, n.color);
  // A switch is a few thin lines: a click between them went through to the background. An
  // unseen box over the whole part takes the pointer (`pointer-events: bounding-box` is not
  // in every browser).
  if (n.shape === "switch" || n.shape === "switch-closed" || n.shape === "button") {
    g.appendChild(s(doc, "rect", { class: "selfp-fl-hit", x: -5, y: -5, width: r1(b.w + 10), height: r1(b.h + 10), rx: 6, fill: "transparent" }));
  }
  const turned = turn === 90 || turn === 270;
  const local = { x: 0, y: 0, w: b.w, h: b.h };
  const [W, H] = turned ? [b.h, b.w] : [b.w, b.h];
  const frame = s(doc, "g", { transform: turnTransform(turn, local) });
  const [sw, sh] = PART_SIZE[n.shape];
  const ox = (W - sw) / 2;
  const oy = (H - sh) / 2;
  // A part wider than its symbol (to fit its label) carries the wire up to the symbol.
  if (ox > 0.5) frame.appendChild(s(doc, "path", { class: "selfp-fl-sym", d: `M0,${r1(H / 2)}H${r1(ox)}M${r1(ox + sw)},${r1(H / 2)}H${r1(W)}` }));
  const sym = s(doc, "g", { class: "selfp-fl-symbol", transform: ox || oy ? `translate(${r1(ox)} ${r1(oy)})` : undefined });
  fillSymbol(doc, sym, n.shape, n.shape === "switch-closed");
  frame.appendChild(sym);
  g.appendChild(frame);
  // The motor's letter stays upright however the symbol is turned.
  if (n.shape === "motor") g.appendChild(s(doc, "text", { class: "selfp-fl-sym-text", x: r1(b.w / 2), y: r1(b.h / 2), "text-anchor": "middle", "dominant-baseline": "central" }, "M"));
  const lb = partLabel(n, local, turn);
  if (lb) g.appendChild(textLines(doc, lb.lines, lb, "selfp-fl-label is-small", lb.anchor));
  return g;
}

/** Where the text of a box goes when it is under it (a shape or an icon of the writer's own). */
export function belowLabel(n: FlowNode, b: Box): (Box & { lines: string[] }) | null {
  if (!n.text) return null;
  const { lines, w, h } = underText(n, b.w);
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h + 4, w, h, lines };
}

function drawNode(doc: Document, n: FlowNode, b: Box, plain: boolean): SVGElement {
  const shape = SHAPE_DEFS[n.shape];
  const g = s(doc, "g", {
    class: `selfp-fl-node selfp-fl-${n.shape}`,
    transform: `translate(${b.x} ${b.y})`,
    "data-id": n.id,
    "data-cx": r1(b.x + b.w / 2),
    "data-cy": r1(b.y + b.h / 2),
    tabindex: -1,
    role: "img",
    "aria-label": n.shape === "table" ? [n.text, ...n.rows].join(", ") : n.text,
  });
  tone(g, n.color ?? (plain ? undefined : kindTone(n)));
  // What moves (`motion=`) is the drawing, not its text: the drawing goes in a group of its own.
  const own = n.draw !== undefined || n.icon !== undefined;
  const body = own || n.motion ? (g.appendChild(s(doc, "g", { class: "selfp-fl-drawn" })) as SVGElement) : g;
  if (n.motion) g.classList.add("is-moving", `is-motion-${n.motion}`);
  if (n.draw !== undefined) {
    // A shape of the writer's own: its path, written in a box 100 by 100, stretched to this box.
    g.classList.add("is-own");
    const frame = s(doc, "svg", { class: "selfp-fl-own", x: 0, y: 0, width: b.w, height: b.h, viewBox: "0 0 100 100", preserveAspectRatio: "none", overflow: "visible" });
    frame.appendChild(s(doc, "path", { class: "selfp-fl-body", d: n.draw, "vector-effect": "non-scaling-stroke" }));
    body.appendChild(frame);
  } else if (n.icon === undefined || n.kind !== undefined && n.shape !== "rect") {
    if (shape.path(b.w, b.h)) body.appendChild(s(doc, "path", { class: shape.hollow ? "selfp-fl-body is-hollow" : "selfp-fl-body", d: shape.path(b.w, b.h) }));
    if (shape.extra) body.appendChild(s(doc, "path", { class: "selfp-fl-detail", d: shape.extra(b.w, b.h) }));
  }
  if (n.icon !== undefined) {
    g.classList.add("is-icon");
    body.appendChild(s(doc, "text", { class: "selfp-fl-icon", x: r1(b.w / 2), y: r1(b.h / 2), "text-anchor": "middle", "dominant-baseline": "central", "font-size": r1(Math.min(b.w, b.h) * 0.72) }, n.icon));
  }
  if (n.labelBelow) {
    const lb = belowLabel(n, { x: 0, y: 0, w: b.w, h: b.h });
    if (lb) g.appendChild(textLines(doc, lb.lines, lb, "selfp-fl-label is-small"));
    return g;
  }
  if (n.shape === "table") {
    g.appendChild(s(doc, "path", { class: "selfp-fl-head", d: `M0,${TABLE_HEAD}V6a6,6 0 0 1 6,-6H${b.w - 6}a6,6 0 0 1 6,6V${TABLE_HEAD}Z` }));
    g.appendChild(textLines(doc, [n.text], { x: 0, y: 0, w: b.w, h: TABLE_HEAD }, "selfp-fl-label is-bold"));
    n.rows.map(tableRow).forEach((row, i) => {
      const y = TABLE_HEAD + i * TABLE_ROW;
      if (i) g.appendChild(s(doc, "path", { class: "selfp-fl-rule", d: `M8,${y}H${b.w - 8}` }));
      g.appendChild(textLines(doc, [row.name], { x: 10, y, w: b.w - 20, h: TABLE_ROW }, "selfp-fl-label", "start"));
      if (row.type) g.appendChild(textLines(doc, [row.type], { x: 10, y, w: b.w - 20, h: TABLE_ROW }, "selfp-fl-label is-muted", "end"));
    });
  } else {
    const tb = shape.text(b.w, b.h);
    g.appendChild(textLines(doc, wrap(n.text, Math.max(40, tb.w)), tb, "selfp-fl-label"));
  }
  return g;
}

/**
 * The step at which each node, group and link first shows (0: from the start). A node shows
 * at the first step that names it or a group round it; a group with its first node; a link
 * once both its ends show, or later if a step names it.
 */
export function stepsOf(d: FlowDiagram): { nodes: Map<string, number>; groups: Map<string, number>; links: Map<string, number> } {
  const nodes = new Map<string, number>();
  const groups = new Map<string, number>();
  const links = new Map<string, number>();
  const named = new Map<string, number>();
  d.steps.forEach((st, i) => {
    for (const name of st.names) if (!named.has(name)) named.set(name, i + 1);
  });
  if (!d.steps.length) return { nodes, groups, links };
  const parentOf = (id: string | undefined) => d.groups.find((g) => g.id === id)?.parent;
  const firstNamed = (id: string, parent: string | undefined): number => {
    let k = named.get(id) ?? Infinity;
    for (let p = parent, guard = 0; p && guard < 50; p = parentOf(p), guard++) k = Math.min(k, named.get(p) ?? Infinity);
    return k;
  };
  for (const n of d.nodes) {
    const k = firstNamed(n.id, n.parent);
    nodes.set(n.id, k === Infinity ? 0 : k);
  }
  for (const g of d.groups) {
    // Everything inside, however deep.
    const inside = (id: string): boolean => {
      for (let p: string | undefined = id, guard = 0; p && guard < 50; p = parentOf(p), guard++) if (p === g.id) return true;
      return false;
    };
    const kids = d.nodes.filter((n) => n.parent && inside(n.parent)).map((n) => nodes.get(n.id) ?? 0);
    const own = named.get(g.id) ?? Infinity;
    const k = Math.min(own, ...(kids.length ? kids : [own === Infinity ? 0 : own]));
    groups.set(g.id, k === Infinity ? 0 : k);
  }
  const at = (id: string) => nodes.get(id) ?? groups.get(id) ?? 0;
  for (const L of d.links) links.set(L.id, Math.max(at(L.from), at(L.to), named.get(L.id) ?? 0));
  return { nodes, groups, links };
}

const stepAttr = (k: number | undefined) => (k ? k : undefined);

/** The diagram as an `<svg>`: groups, then links, then nodes, then link labels on top. */
export function renderFlow(doc: Document, d: FlowDiagram): SVGElement {
  return drawFlow(doc, d).svg;
}

/** The drawing with what it was drawn from: the boxes and the routes, for the editor. */
export interface Drawn {
  svg: SVGElement;
  lay: Layout;
  geoms: LinkGeom[];
  /** The picture's box in diagram units (its viewBox). */
  view: { x: number; y: number; w: number; h: number };
}

export function drawFlow(doc: Document, d: FlowDiagram): Drawn {
  const lay = layoutFlow(d);
  const geoms = routeFlow(d, lay);
  const steps = stepsOf(d);
  const live = liveWires(d);
  // Links may swing round outside the boxes, so the picture's edges take them in too.
  let [x0, y0, x1, y1] = [0, 0, lay.width, lay.height];
  for (const gm of geoms) {
    for (const p of gm.poly) [x0, y0, x1, y1] = [Math.min(x0, p.x - 12), Math.min(y0, p.y - 12), Math.max(x1, p.x + 12), Math.max(y1, p.y + 12)];
    const b = gm.label;
    if (b) [x0, y0, x1, y1] = [Math.min(x0, b.x - 4), Math.min(y0, b.y - 4), Math.max(x1, b.x + b.w + 4), Math.max(y1, b.y + b.h + 4)];
  }
  // A part's label sits outside its box.
  for (const n of d.nodes) {
    const b = lay.nodes.get(n.id);
    const lb = b && isPart(n.shape) ? partLabel(n, b, lay.turn.get(n.id) ?? 0) : b && n.labelBelow ? belowLabel(n, b) : null;
    if (lb) [x0, y0, x1, y1] = [Math.min(x0, lb.x - 4), Math.min(y0, lb.y - 4), Math.max(x1, lb.x + lb.w + 4), Math.max(y1, lb.y + lb.h + 4)];
  }
  const [w, hh] = [Math.ceil(x1 - x0), Math.ceil(y1 - y0)];
  const svg = s(doc, "svg", {
    class: d.colors === "plain" ? "selfp-fl-svg is-plain" : "selfp-fl-svg",
    viewBox: `${Math.floor(x0)} ${Math.floor(y0)} ${w} ${hh}`,
    width: w,
    height: hh,
    role: "group",
    "aria-label": d.title || "Flow diagram",
  });
  const groups = s(doc, "g", { class: "selfp-fl-groups" });
  const depth = (id: string | undefined): number => (id ? 1 + depth(d.groups.find((g) => g.id === id)?.parent) : 0);
  const order = new Map(d.groups.map((g, i) => [g.id, i]));
  for (const g of [...d.groups].sort((a, b) => depth(a.id) - depth(b.id))) {
    const b = lay.groups.get(g.id);
    if (!b) continue;
    const el = s(doc, "g", { class: g.lane ? "selfp-fl-group is-lane" : "selfp-fl-group", "data-id": g.id, "data-step": stepAttr(steps.groups.get(g.id)) });
    tone(el, g.color ?? (d.colors === "plain" ? undefined : GROUP_TONES[(order.get(g.id) ?? 0) % GROUP_TONES.length]));
    el.appendChild(s(doc, "rect", { class: "selfp-fl-gbox", x: b.x, y: b.y, width: b.w, height: b.h, rx: g.lane ? 0 : 10 }));
    if (g.text) el.appendChild(s(doc, "text", { class: "selfp-fl-glabel", x: b.x + 12, y: b.y + 20 }, g.text));
    groups.appendChild(el);
  }
  const links = s(doc, "g", { class: "selfp-fl-links" });
  const labels = s(doc, "g", { class: "selfp-fl-labels" });
  for (const gm of geoms) {
    const L = gm.link;
    const step = stepAttr(steps.links.get(L.id));
    const speed = L.moving ?? d.moving;
    const moving = speed !== undefined && speed !== "off";
    // On a wire the dots are current: they stop where no loop through a battery is closed.
    const stopped = moving && L.wire && live !== null && !live.has(L.id);
    const cls = [`selfp-fl-link is-${L.dash}`, L.heavy && "is-heavy", L.wire && "is-wire", moving && !stopped && "is-moving", stopped && "is-stopped", moving && speed !== "on" && `is-${speed}`, moving && L.back && "is-back"];
    const el = s(doc, "g", { class: cls.filter(Boolean).join(" "), "data-link": L.id, "data-from": L.from, "data-to": L.to, "data-step": step });
    tone(el, L.color);
    el.appendChild(s(doc, "path", { class: "selfp-fl-line", d: gm.d }));
    // The moving dots are a second path over the line, so the line itself reads the same
    // whether or not they move (in print, with reduced motion, or in an export). A wire with
    // no current keeps its dots hidden, ready for when a switch closes the loop.
    if (moving) el.appendChild(s(doc, "path", { class: "selfp-fl-run", d: gm.d, "aria-hidden": "true" }));
    const heads = [
      [L.start, gm.start, gm.dirS],
      [L.end, gm.end, gm.dirE],
    ] as const;
    for (const [kind, at, dir] of heads) {
      const rot = r1((Math.atan2(dir.y, dir.x) * 180) / Math.PI);
      for (const p of ARROW_DEFS[kind].parts(gm.size)) el.appendChild(s(doc, "path", { class: `selfp-fl-arrow is-${p.mode}`, d: p.d, transform: `translate(${r1(at.x)} ${r1(at.y)}) rotate(${rot})` }));
    }
    links.appendChild(el);
    if (gm.label) {
      const lb = s(doc, "g", { class: "selfp-fl-link-label", "data-link": L.id, "data-from": L.from, "data-to": L.to, "data-step": step });
      tone(lb, L.color);
      lb.appendChild(s(doc, "rect", { x: r1(gm.label.x), y: r1(gm.label.y), width: r1(gm.label.w), height: r1(gm.label.h), rx: 6 }));
      lb.appendChild(textLines(doc, gm.label.lines, gm.label, "selfp-fl-label is-small"));
      // Words cut short: the whole of them on hover, and for a screen reader.
      if (gm.label.full) {
        const full = gm.label.full.replace(/\s*\n\s*/g, " ");
        lb.insertBefore(s(doc, "title", {}, full), lb.firstChild);
        lb.setAttribute("aria-label", full);
        el.insertBefore(s(doc, "title", {}, full), el.firstChild);
      }
      labels.appendChild(lb);
    }
  }
  const nodes = s(doc, "g", { class: "selfp-fl-nodes" });
  for (const n of d.nodes) {
    const b = lay.nodes.get(n.id);
    if (!b) continue;
    // A lamp or an LED is lit when current runs through one of its wires.
    const lit = live !== null && (n.shape === "lamp" || n.shape === "led" || n.shape === "motor") && d.links.some((L) => live.has(L.id) && (L.from === n.id || L.to === n.id));
    const el = isPart(n.shape) ? drawPart(doc, n as FlowNode & { shape: PartName }, b, lay.turn.get(n.id) ?? 0, lit) : drawNode(doc, n, b, d.colors === "plain");
    const k = stepAttr(steps.nodes.get(n.id));
    if (k) el.setAttribute("data-step", String(k));
    if (n.id === d.start) el.classList.add("is-start");
    nodes.appendChild(el);
  }
  svg.append(groups, links, nodes, labels);
  return { svg, lay, geoms, view: { x: Math.floor(x0), y: Math.floor(y0), w, h: hh } };
}

function reducedMotion(doc: Document): boolean {
  try {
    return !!doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** How long each step stays when the steps play. */
const STEP_MS = 2600;

/**
 * The bar under a diagram with steps: previous, play or pause, next, the step of how many, its
 * caption, and a dot per step. Shows step `start` (the last one when motion is reduced). The
 * arrow keys, Home and End move between steps while any part of the bar has focus.
 */
export function stepper(doc: Document, svg: SVGElement, d: FlowDiagram, start: number): HTMLElement {
  const total = d.steps.length;
  let at = Math.max(1, Math.min(total, start));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const btn = (cls: string, label: string, icon: string) => {
    const b = h(doc, "button", { type: "button", class: `selfp-fl-step-btn ${cls}`, "aria-label": label, title: label });
    b.appendChild(stepIcon(doc, icon));
    return b as HTMLButtonElement;
  };
  const prev = btn("is-prev", "Previous step", "prev");
  const play = btn("is-play", "Play the steps", "play");
  const next = btn("is-next", "Next step", "next");
  const count = h(doc, "span", { class: "selfp-fl-step-count" });
  const caption = h(doc, "span", { class: "selfp-fl-step-caption" });
  const text = h(doc, "div", { class: "selfp-fl-step-text", "aria-live": "polite", "aria-atomic": "true" }, count, caption);
  const pips = h(doc, "div", { class: "selfp-fl-step-pips" });
  const pipEls = d.steps.map((st, i) => {
    const p = h(doc, "button", { type: "button", class: "selfp-fl-step-pip", tabindex: -1, "aria-label": `Step ${i + 1}${st.text ? `: ${st.text}` : ""}` }) as HTMLButtonElement;
    p.addEventListener("click", () => {
      stop();
      go(i + 1);
    });
    pips.appendChild(p);
    return p;
  });
  const bar = h(doc, "div", { class: "selfp-fl-steps", role: "group", "aria-label": "Steps" }, h(doc, "div", { class: "selfp-fl-step-buttons" }, prev, play, next), text, pips);

  const go = (k: number): void => {
    const was = at;
    at = Math.max(1, Math.min(total, k));
    // Says which step it is, so a step's state can be shown (only when it changes).
    if (at !== was || !svg.classList.contains("is-stepping")) svg.dispatchEvent(new (doc.defaultView?.CustomEvent ?? CustomEvent)("selfp-fl-step", { detail: at }));
    svg.classList.add("is-stepping");
    for (const el of Array.from(svg.querySelectorAll("[data-step]"))) {
      const n = Number(el.getAttribute("data-step"));
      el.classList.toggle("is-later", n > at);
      el.classList.toggle("is-now", n === at);
    }
    count.textContent = `Step ${at} of ${total}`;
    caption.textContent = d.steps[at - 1]?.text ?? "";
    prev.disabled = at <= 1;
    next.disabled = at >= total;
    // A button that has just switched off would drop the focus, and the arrow keys with it.
    if ((prev.disabled && doc.activeElement === prev) || (next.disabled && doc.activeElement === next)) play.focus();
    pipEls.forEach((p, i) => {
      p.classList.toggle("is-on", i + 1 === at);
      p.classList.toggle("is-done", i + 1 < at);
      if (i + 1 === at) p.setAttribute("aria-current", "step");
      else p.removeAttribute("aria-current");
    });
  };
  const playing = (on: boolean): void => {
    play.replaceChildren(stepIcon(doc, on ? "pause" : "play"));
    play.setAttribute("aria-label", on ? "Pause" : "Play the steps");
    play.setAttribute("title", on ? "Pause" : "Play the steps");
    play.setAttribute("aria-pressed", String(on));
    bar.classList.toggle("is-playing", on);
  };
  function stop(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    playing(false);
  }
  const tick = (): void => {
    // A diagram drawn again (the text changed) leaves this bar behind: stop quietly.
    if (!bar.isConnected || at >= total) return stop();
    go(at + 1);
    if (at >= total) return stop();
    timer = setTimeout(tick, STEP_MS);
  };
  play.addEventListener("click", () => {
    if (timer !== undefined) return stop();
    if (at >= total) go(1);
    playing(true);
    timer = setTimeout(tick, STEP_MS);
  });
  prev.addEventListener("click", () => {
    stop();
    go(at - 1);
  });
  next.addEventListener("click", () => {
    stop();
    go(at + 1);
  });
  bar.addEventListener("keydown", (e) => {
    const k = (e as KeyboardEvent).key;
    const to = k === "ArrowLeft" || k === "ArrowUp" ? at - 1 : k === "ArrowRight" || k === "ArrowDown" ? at + 1 : k === "Home" ? 1 : k === "End" ? total : null;
    if (to === null) return;
    e.preventDefault();
    stop();
    go(to);
  });
  playing(false);
  // Drawn again in another state: the step's classes go back on the new boxes.
  svg.addEventListener("selfp-fl-redrawn", () => go(at));
  // Moved from elsewhere (another showing, or the document's data, flow-keep.ts).
  svg.addEventListener("selfp-fl-set", (e) => {
    const { kind, value } = (e as CustomEvent<{ kind: string; value: string }>).detail;
    if (kind !== "step" || Number(value) === at) return;
    stop();
    go(Number(value));
  });
  go(at);
  return bar;
}

export function createFlowClient(host: FlowHost = {}): ClientPlugin {
  return {
    name: "flow",
    hydrate(element, ctx?: HydrateContext) {
      const doc = prepare(element, "flow");
      // A block drawn once has lost its text to the drawing: the first reading is kept.
      const src = bodies.get(element) ?? sourceOf(element);
      bodies.set(element, src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      const still = !!element.closest("[data-self-static]");
      const d = parseFlow(src).diagram;
      // No editing by hand on a block written in a notation of the document's own (D255).
      const edits = editsFor(element, ctx);
      // A block that shows (a view of) another diagram has nothing of its own to edit.
      if (d.source) return showing(doc, element, src, host, ctx?.root ?? doc, still, edits);
      let libNow: ParseOptions = {};
      const paint = (lib: ParseOptions): void => {
        libNow = lib;
        // Where the host can change the text, the diagram can be edited by hand (flow-editor.ts).
        if (ctx && edits && !still) hydrateEditable(doc, element, src, ctx, lib);
        else drawReading(doc, element, src, still, { lib });
      };
      // A diagram that keeps what is clicked reads its data block once first, so it is drawn
      // as it was left rather than as written and then changed. A diagram file has no document.
      const keeps = d.keep && ctx?.edits && !still && !element.closest("[data-self-flow-file]") ? keeperFor(ctx.edits, d.keep, element) : null;
      const draw = (lib: ParseOptions): void | Promise<void> => {
        const first = keeps?.ready(element);
        return first ? first.then(() => paint(lib)) : paint(lib);
      };
      // Steps that stand for records show their state once drawn (`set data=`, D224). Where the
      // diagram can be edited, steps are added for records and follow their new titles through
      // its editor, one undo step each; lanes by a column of the records draw it again (D251).
      const editable = !!edits && !still;
      const tie = d.data
        ? () =>
            tieRecords(doc, element, d, {
              interactive: !still,
              editable,
              ...(editable
                ? {
                    text: () => editorFor(element)?.text ?? src,
                    write: (next: string, label: string) => editorFor(element)?.commitWhole(next, label) ?? Promise.resolve(false),
                  }
                : {}),
              redraw: () => {
                const ed = editorFor(element);
                if (ed) {
                  // Open in the editor, the diagram is shown as written; the lanes come back when it closes.
                  if (!ed.editing) ed.show();
                } else drawReading(doc, element, src, still, { lib: libNow });
              },
            })
        : null;
      // Blocks from other files are read first; the diagram draws once they are in.
      const drawn = d.imports.length ? loadLibrary(element, d.imports, host).then(draw) : draw({});
      if (!tie) return drawn;
      return drawn instanceof Promise ? drawn.then(tie) : tie();
    },
  };
}

/** The blocks of the files `imports` names, read through the host (one level: their own imports are not followed). */
export async function loadLibrary(element: Element, imports: readonly { file: string; path?: string }[], host: FlowHost): Promise<ParseOptions> {
  const library = new Map<string, FlowBlock>();
  const missing = new Set<string>();
  for (const im of imports) {
    // `path` is where to read it from, when that differs from what the line says (a showing of a file elsewhere).
    const got = host.readFile ? await host.readFile(element, im.path ?? im.file).catch(() => null) : null;
    if (!got) {
      missing.add(im.file);
      continue;
    }
    for (const b of parseFlow(got.text).diagram.blocks) if (!library.has(b.name)) library.set(b.name, { ...b, file: im.file });
  }
  return { library, missing };
}

export interface ReadingOptions {
  /** The step to begin at (a view's `step=`). */
  step?: number;
  /** Blocks from imported files. */
  lib?: ParseOptions;
  /**
   * The view to open on in place of the diagram's own `set open=`; null for none (a block that
   * shows one view of another diagram crops the drawing itself).
   */
  open?: string | null;
  /**
   * The host that may change the document, and the block's element: a diagram with `set keep=`
   * keeps what is clicked in that element's document.
   */
  keep?: { edits: EditHost; at: Element };
}

/**
 * The diagram as a reader sees it, drawn into `element`: the picture with its steps bar, its
 * switches and its machine panel (none of them when `still`, for an export or print), and a
 * problem card under it. Returns the figure, or null when there is nothing to draw. A diagram
 * with `set hidden=on` is only a source for views: nothing is drawn.
 */
export function drawReading(doc: Document, element: Element, src: string, still: boolean, o: ReadingOptions = {}): HTMLElement | null {
  const read = parseFlow(src, o.lib);
  // A copy: the drawing adds what only it can see (boxes placed too close).
  const errors = [...read.errors];
  // Steps put in lanes by a column of their records (`set data=tasks lane=status`, D251): the
  // lanes are drawn from the records as they are now, never written into the text.
  const diagram = withLanes(read.diagram, lanesOf(element));
  if (diagram.hidden) {
    element.replaceChildren();
    return null;
  }
  const problem = (): HTMLElement | null => {
    const bad = errors[0];
    if (!bad) return null;
    const more = errors.length > 1 ? ` There ${errors.length === 2 ? "is 1 more problem" : `are ${errors.length - 1} more problems`} after it.` : "";
    return errorCard(doc, "Flow diagram", `${lineLabel(element, bad.line)}: ${bad.message}.${more}`, src, bad.line);
  };
  if (diagram.nodes.length === 0) {
    element.replaceChildren(problem() ?? errorCard(doc, "Flow diagram", 'Write one node per line, like node api "API", and join them with link api -> db.', src));
    return null;
  }
  // A mistake on one line leaves the rest drawn, with the problem shown under it.
  // The state to show: the machine's, if a state has its name; else the step's; else `set state=`.
  const writtenStep = still ? diagram.steps.length : (o.step ?? (reducedMotion(doc) ? diagram.steps.length : 1));
  // What the reader clicked last time, kept in the document (`set keep=`): drawn that way at once.
  const keeping = !still && o.keep && diagram.keep ? o.keep : null;
  const machine = isMachine(diagram) && !still;
  const slots = keeping && diagram.keep ? slotsOf(diagram, { machine, step: writtenStep }) : [];
  const keeper = keeping && diagram.keep ? keeperFor(keeping.edits, diagram.keep, keeping.at) : null;
  const kept = keeper ? startValues(slots, keeper.values) : new Map<string, string>();
  const keptOf = (kind: Slot["kind"]) => {
    const sl = slots.find((x) => x.kind === kind);
    return sl ? kept.get(sl.key) : undefined;
  };
  const firstStep = Number(keptOf("step") ?? writtenStep);
  const machineAt = keptOf("state") ?? diagram.start;
  const closed = new Map(slots.filter((x) => x.kind === "switch").map((x) => [x.id, kept.get(x.key) === "closed"]));
  let stepState = stateAtStep(diagram, firstStep);
  let machineState = machine && diagram.states.some((s) => s.name === machineAt) ? (machineAt ?? null) : null;
  let active = machineState ?? stepState;
  const first = drawFlow(doc, applyState(diagram, active));
  const svg = first.svg;
  // Boxes placed by hand too close for a link to find its way between them: it is drawn
  // straight across, and said here, rather than left as a loop round the outside.
  for (const gm of first.geoms) {
    if (!gm.cramped) continue;
    const { from, to } = gm.link;
    const gap = Math.round(gm.cramped.gap);
    errors.push({
      line: gm.link.line,
      message: gap < 0 ? `"${from}" and "${to}" overlap, so the link between them has no room: move one of them` : `"${from}" and "${to}" are only ${gap} apart, too close for the link between them to find its way: it is drawn straight across; put them at least 40 apart`,
    });
  }
  errors.sort((a, b) => a.line - b.line);
  // `set open=front`: the page shows that view's window. The editor still has all of it.
  // The reader may ask for all of it (the button under the picture), and go back.
  const openName = o.open === undefined ? diagram.open : o.open;
  const opens = openName ? diagram.views.find((x) => x.name === openName) : undefined;
  let whole = false;
  let all = { viewBox: "", width: "", height: "" };
  const openWindow = (): void => {
    const v = opens;
    if (!v) return;
    all = { viewBox: svg.getAttribute("viewBox") ?? "", width: svg.getAttribute("width") ?? "", height: svg.getAttribute("height") ?? "" };
    if (whole) return void svg.classList.remove("is-window");
    // A view is written in the text's units; the drawing is moved so nothing is left of 0.
    const shown = applyState(diagram, active);
    const pinned = shown.nodes.find((n) => n.x !== undefined && n.y !== undefined);
    const b = pinned ? layoutFlow(shown).nodes.get(pinned.id) : undefined;
    const off = pinned && b ? { x: b.x - (pinned.x ?? 0), y: b.y - (pinned.y ?? 0) } : { x: 0, y: 0 };
    svg.setAttribute("viewBox", `${v.x + off.x} ${v.y + off.y} ${v.w} ${v.h}`);
    svg.setAttribute("width", String(v.w));
    svg.setAttribute("height", String(v.h));
    svg.classList.add("is-window");
  };
  openWindow();
  if (diagram.states.length && !still) {
    // Moving to another state draws it again in place: the boxes glide, everything else follows.
    const redraw = (): void => {
      const next = machineState ?? stepState;
      if (next === active) return;
      active = next;
      const before = boxesOf(svg);
      const fresh = renderFlow(doc, applyState(diagram, active));
      for (const a of ["viewBox", "width", "height"]) svg.setAttribute(a, fresh.getAttribute(a) ?? "");
      svg.replaceChildren(...Array.from(fresh.childNodes));
      openWindow();
      glide(svg, before, reducedMotion(doc));
      svg.dispatchEvent(new (doc.defaultView?.CustomEvent ?? CustomEvent)("selfp-fl-redrawn"));
    };
    svg.addEventListener("selfp-fl-step", (e) => {
      stepState = stateAtStep(diagram, Number((e as CustomEvent).detail));
      redraw();
    });
    svg.addEventListener("selfp-fl-machine", (e) => {
      const now = String((e as CustomEvent).detail);
      machineState = diagram.states.some((s) => s.name === now) ? now : null;
      redraw();
    });
  }
  const canvas = h(doc, "div", { class: "selfp-canvas selfp-fl-canvas" }, svg);
  const figure = h(doc, "figure", { class: "selfp-figure selfp-fl" }, canvas);
  if (opens && !still) {
    const name = opens.title || opens.name;
    const more = h(doc, "button", { type: "button", class: "selfp-fl-whole", "data-testid": "flow-show-all", "aria-pressed": "false" }, "Show all of it") as HTMLButtonElement;
    more.addEventListener("click", () => {
      whole = !whole;
      more.setAttribute("aria-pressed", String(whole));
      more.textContent = whole ? `Back to “${name}”` : "Show all of it";
      if (whole) {
        for (const [a, v] of Object.entries(all)) svg.setAttribute(a, v);
        svg.classList.remove("is-window");
      } else openWindow();
    });
    figure.appendChild(more);
  }
  // Paths (flow-path.ts): the one a step asks for, else the one picked under the diagram, else
  // `set path=`. A copy for print or export shows `set path=` lit, with no packet.
  if (diagram.paths.length) {
    const reduced = reducedMotion(doc);
    const stepped = diagram.steps.some((st) => st.path);
    let picked: string | null = diagram.path ?? null;
    // The stop the reader holds the packet on, walking the path a hop at a time (null: it goes round).
    let held: number | null = null;
    let stepPath: string | null = stepped ? (diagram.steps[firstStep - 1]?.path ?? null) : null;
    const showNow = (from?: number): void => showPath(doc, svg, diagram, stepped ? stepPath : picked, still || reduced, stepped ? null : held, from);
    showNow();
    if (!still) {
      // A move to another state draws the boxes again: the path goes back on them.
      svg.addEventListener("selfp-fl-redrawn", () => showNow());
      if (stepped) {
        svg.addEventListener("selfp-fl-step", (e) => {
          stepPath = diagram.steps[Number((e as CustomEvent).detail) - 1]?.path ?? null;
          showNow();
        });
      } else {
        const bar = pathBar(doc, diagram, picked, (name, at, from) => {
          picked = name;
          held = at;
          showNow(from);
        });
        // A machine's packet set off over the drawing (`move` lines): the path makes way for it.
        svg.addEventListener("selfp-fl-move", () => {
          if (picked === null) return;
          picked = null;
          held = null;
          showNow();
          bar.dispatchEvent(new (doc.defaultView?.CustomEvent ?? CustomEvent)("selfp-fl-pick", { detail: null }));
        });
        figure.appendChild(bar);
      }
    }
  }
  // An export or a print draws the whole diagram: steps are for reading on screen.
  if (diagram.steps.length && !still) figure.appendChild(stepper(doc, svg, diagram, firstStep));
  // Switches to flip and a machine to run, on screen only: a copy shows them as written.
  if (!still) {
    attachSwitches(doc, svg, diagram, closed);
    if (machine) figure.appendChild(machinePanel(doc, svg, diagram, reducedMotion(doc), machineAt));
  }
  element.replaceChildren(figure);
  const card = problem();
  if (card) element.appendChild(card);
  if (keeper) attachKeep(doc, svg, figure, diagram, keeper, slots, kept);

  // Looked up each time: a move to another state draws new boxes.
  const nodes = () => Array.from(svg.querySelectorAll<SVGGElement>(".selfp-fl-node"));
  const nodeEls = nodes();
  (nodeEls.find((el) => !el.classList.contains("is-later")) ?? nodeEls[0])?.setAttribute("tabindex", "0");
  const nodeOf = (t: EventTarget | null) => ((t as Element | null)?.closest?.(".selfp-fl-node") as SVGGElement | null) ?? null;
  // Light one node, its links and the nodes at their other ends; dim the rest.
  const light = (id: string | null): void => {
    svg.classList.toggle("has-hot", id !== null);
    const near = new Set<string>(id ? [id] : []);
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-link, .selfp-fl-link-label"))) {
      const on = id !== null && (el.getAttribute("data-from") === id || el.getAttribute("data-to") === id);
      el.classList.toggle("is-hot", on);
      if (on) near.add(el.getAttribute("data-from") ?? "").add(el.getAttribute("data-to") ?? "");
    }
    for (const el of nodes()) el.classList.toggle("is-hot", near.has(el.getAttribute("data-id") ?? ""));
  };
  svg.addEventListener("pointerover", (e) => light(nodeOf(e.target)?.getAttribute("data-id") ?? null));
  svg.addEventListener("pointerleave", () => light(nodeOf(doc.activeElement)?.getAttribute("data-id") ?? null));
  svg.addEventListener("focusin", (e) => light(nodeOf(e.target)?.getAttribute("data-id") ?? null));
  svg.addEventListener("focusout", () => light(null));
  svg.addEventListener("keydown", (e) => {
    const k = e as KeyboardEvent;
    const from = nodeOf(k.target);
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[k.key];
    if (!from || !dir) return;
    const c = (el: SVGGElement) => ({ x: Number(el.getAttribute("data-cx")), y: Number(el.getAttribute("data-cy")) });
    const a = c(from);
    let best: SVGGElement | null = null;
    let score = Infinity;
    for (const el of nodes()) {
      if (el === from || el.classList.contains("is-later")) continue;
      const p = c(el);
      const ahead = (p.x - a.x) * (dir[0] ?? 0) + (p.y - a.y) * (dir[1] ?? 0);
      if (ahead <= 1) continue;
      const side = Math.abs((p.x - a.x) * (dir[1] ?? 0) - (p.y - a.y) * (dir[0] ?? 0));
      if (ahead + side * 2 < score) {
        score = ahead + side * 2;
        best = el;
      }
    }
    k.preventDefault();
    if (!best) return;
    // A switch keeps its own place in the tab order.
    if (!from.classList.contains("is-control")) from.setAttribute("tabindex", "-1");
    best.setAttribute("tabindex", "0");
    best.focus();
  });
  return figure;
}
