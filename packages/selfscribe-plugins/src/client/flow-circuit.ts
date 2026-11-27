/**
 * `flow`: circuit parts. A node with a part's shape (`:battery`, `:lamp`, `:switch` …) is drawn
 * as its schematic symbol, lying on the wire, and the links between parts are wires:
 *
 *   node cell "9 V" :battery
 *   node sw :switch-closed
 *   node bulb "Lamp" :lamp
 *   cell -> sw -> bulb -> cell moving
 *
 * Each symbol is drawn lying flat, wire in on the left and out on the right, and turned a
 * quarter at a time to sit on an upright wire. A single closed loop of parts is placed round a
 * rectangle, the way a schematic is drawn by hand. Which wires carry current (a closed loop
 * through a battery, not broken by an open switch) is worked out here too. No DOM here.
 */

import type { FlowDiagram, FlowLink, FlowNode, PartName } from "./flow-parse.js";
import { isPart } from "./flow-parse.js";
import type { Box, Pt } from "./flow-layout.js";

const r1 = (v: number) => Math.round(v * 10) / 10;

/** A symbol's own width and height, lying flat, with its wire ends at the middle of each side. */
export const PART_SIZE: Record<PartName, [number, number]> = {
  battery: [48, 40],
  resistor: [64, 24],
  lamp: [48, 36],
  switch: [60, 28],
  "switch-closed": [60, 28],
  button: [60, 28],
  led: [56, 40],
  diode: [52, 28],
  capacitor: [44, 36],
  ground: [32, 30],
  junction: [10, 10],
  motor: [52, 40],
};
/** What a screen reader calls each part. */
export const PART_NAMES: Record<PartName, string> = {
  battery: "battery",
  resistor: "resistor",
  lamp: "lamp",
  switch: "open switch",
  "switch-closed": "closed switch",
  button: "push button",
  led: "LED",
  diode: "diode",
  capacitor: "capacitor",
  ground: "ground",
  junction: "junction",
  motor: "motor",
};

/** Parts that are never turned: a ground's wire always comes in from above, a junction is a dot. */
export const fixedPart = (shape: string) => shape === "ground" || shape === "junction";

export interface PartPath {
  d: string;
  /** `body` is filled with the page, `solid` with the line colour, `plate` and `thick` are heavier strokes, `glow` shows when lit. */
  cls?: "body" | "solid" | "plate" | "thick" | "glow";
}

const circle = (cx: number, cy: number, r: number) => `M${cx - r},${cy}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`;

/** The strokes of a symbol in its own box (`PART_SIZE`), lying flat. */
export function partPaths(shape: PartName): PartPath[] {
  switch (shape) {
    case "battery":
      // The long thin plate is the + side, where the current leaves: on the right.
      return [{ d: "M0,20H19M29,20H48" }, { d: "M19,12V28", cls: "thick" }, { d: "M29,5V35", cls: "plate" }, { d: "M34,8h7M37.5,4.5v7" }];
    case "resistor":
      return [{ d: "M0,12H14M50,12H64" }, { d: "M14,4H50V20H14Z", cls: "body" }];
    case "lamp":
      return [{ d: circle(24, 18, 19), cls: "glow" }, { d: "M0,18H10M38,18H48" }, { d: circle(24, 18, 14), cls: "body" }, { d: "M14.1,8.1L33.9,27.9M33.9,8.1L14.1,27.9" }];
    case "switch":
      return [{ d: "M0,14H13.5M46.5,14H60M18,13L41,2" }, { d: circle(16, 14, 2.5), cls: "body" }, { d: circle(44, 14, 2.5), cls: "body" }];
    case "switch-closed":
      return [{ d: "M0,14H13.5M46.5,14H60M18,14H41.5" }, { d: circle(16, 14, 2.5), cls: "body" }, { d: circle(44, 14, 2.5), cls: "body" }];
    case "button":
      // Push to make: the bar rests above the contacts and touches them while pressed.
      return [{ d: "M0,14H13.5M46.5,14H60M13,5H47M30,1V5" }, { d: circle(16, 14, 2.5), cls: "body" }, { d: circle(44, 14, 2.5), cls: "body" }];
    case "led":
      return [
        { d: circle(27, 20, 15), cls: "glow" },
        { d: "M0,20H18M36,20H56M36,10V30" },
        { d: "M18,10L36,20L18,30Z", cls: "body" },
        { d: "M23,8L29,2M26.5,2H29V4.5M29,11L35,5M32.5,5H35V7.5" },
      ];
    case "diode":
      return [{ d: "M0,14H18M36,14H52M36,4V24" }, { d: "M18,4L36,14L18,24Z", cls: "solid" }];
    case "capacitor":
      return [{ d: "M0,18H19M25,18H44" }, { d: "M19,6V30M25,6V30", cls: "plate" }];
    case "ground":
      return [{ d: "M16,0V14M4,14H28M9,20H23M13,26H19" }];
    case "junction":
      return [{ d: circle(5, 5, 4), cls: "solid" }];
    case "motor":
      return [{ d: "M0,20H12M40,20H52" }, { d: circle(26, 20, 14), cls: "body" }];
  }
}

/** Parts a reader can open and close: a switch flips, a push button is closed while held. */
export const isSwitch = (shape: string) => shape === "switch" || shape === "switch-closed" || shape === "button";

/** The symbol of a switch or a button in the state it is in now; other parts as written. */
export function switchPaths(shape: PartName, closed: boolean): PartPath[] {
  if (shape === "button" && closed) return [{ d: "M0,14H13.5M46.5,14H60M13,11H47M30,1V11" }, { d: circle(16, 14, 2.5), cls: "body" }, { d: circle(44, 14, 2.5), cls: "body" }];
  if (shape === "switch" || shape === "switch-closed") return partPaths(closed ? "switch-closed" : "switch");
  return partPaths(shape);
}

/** The switches and buttons that are open as the text has them. */
export const writtenOpen = (d: FlowDiagram): Set<string> => new Set(d.nodes.filter((n) => n.shape === "switch" || n.shape === "button").map((n) => n.id));

/**
 * The side a part's wire comes in on (`in`) or goes out from (`out`) when it is turned by
 * `turn` degrees: lying flat, current comes in on the left and goes out on the right.
 */
export function terminalSide(turn: number, end: "in" | "out"): "n" | "e" | "s" | "w" {
  const order = ["w", "n", "e", "s"] as const;
  const i = ((Math.round(turn / 90) % 4) + 4) % 4 + (end === "out" ? 2 : 0);
  return order[i % 4] ?? "w";
}

/** The transform that turns a symbol drawn flat in a `W`×`H` frame to fill box `b` turned by `turn`. */
export function turnTransform(turn: number, b: Box): string | undefined {
  if (turn === 90) return `translate(${r1(b.w)} 0) rotate(90)`;
  if (turn === 180) return `translate(${r1(b.w)} ${r1(b.h)}) rotate(180)`;
  if (turn === 270) return `translate(0 ${r1(b.h)}) rotate(270)`;
  return undefined;
}

/** The side a part's label sits on: outside the loop, away from its wires. */
export function labelSide(shape: string, turn: number): "n" | "e" | "s" | "w" {
  if (shape === "ground") return "s";
  return turn === 90 ? "e" : turn === 180 ? "s" : turn === 270 ? "w" : "n";
}

/** The current flows out of this end of a link: `<-` turns it round. */
export const sourceOf = (L: FlowLink) => (L.back ? L.to : L.from);

// ------------------------------------------------------------------ a single loop

export interface LoopLayout {
  nodes: Map<string, Box>;
  turn: Map<string, number>;
  /** Each wire's corners, from its `from` end to its `to` end. */
  routes: Map<string, Pt[]>;
}

const LOOP_GAP = 52;

/**
 * A diagram that is one closed loop of parts (each part with two wires, all joined up) is
 * placed round a rectangle: the battery on the left with the current leaving it upwards, then
 * the parts along the top, down the right and back along the bottom. Null for anything else,
 * which the layered layout draws instead. `size` gives a part's box, turned or not.
 */
export function loopLayout(d: FlowDiagram, size: (n: FlowNode, turned: boolean) => { w: number; h: number }, ignorePins = false): LoopLayout | null {
  const ns = d.nodes;
  if (ns.length < 3 || d.groups.length || ns.some((n) => (n.x !== undefined && !ignorePins) || !isPart(n.shape) || n.shape === "ground")) return null;
  const links = d.links.filter((L) => L.from !== L.to);
  if (links.length !== ns.length) return null;
  const deg = new Map(ns.map((n) => [n.id, 0]));
  for (const L of links) for (const id of [L.from, L.to]) deg.set(id, (deg.get(id) ?? 0) + 1);
  if ([...deg.values()].some((v) => v !== 2)) return null;
  // Walk round from the battery, the way the current leaves it.
  const start = ns.find((n) => n.shape === "battery") ?? (ns[0] as FlowNode);
  const order: string[] = [start.id];
  const via: FlowLink[] = [];
  const used = new Set<FlowLink>();
  let cur = start.id;
  let L: FlowLink | undefined = links.find((x) => sourceOf(x) === start.id) ?? links.find((x) => x.from === start.id || x.to === start.id);
  while (L) {
    used.add(L);
    via.push(L);
    const next: string = L.from === cur ? L.to : L.from;
    if (next === start.id) break;
    order.push(next);
    cur = next;
    L = links.find((x) => !used.has(x) && (x.from === cur || x.to === cur));
  }
  if (order.length !== ns.length || via.length !== ns.length || new Set(order).size !== ns.length) return null;

  // Sides: 0 left (going up), 1 top (going right), 2 right (going down), 3 bottom (going left).
  const rest = order.slice(1);
  const m = rest.length;
  const right = m <= 1 ? 0 : Math.max(1, Math.round(m / 4));
  const top = Math.ceil((m - right) / 2);
  const sides: string[][] = [[start.id], rest.slice(0, top), rest.slice(top, top + right), rest.slice(top + right)];
  const TURN = [270, 0, 90, 180];
  const node = (id: string) => ns.find((n) => n.id === id) as FlowNode;
  const turn = new Map<string, number>();
  const sz = new Map<string, { w: number; h: number }>();
  sides.forEach((ids, s) =>
    ids.forEach((id) => {
      const t = fixedPart(node(id).shape) ? 0 : (TURN[s] ?? 0);
      turn.set(id, t);
      sz.set(id, size(node(id), t === 90 || t === 270));
    }),
  );
  const along = (id: string, s: number) => (s % 2 ? sz.get(id)?.w : sz.get(id)?.h) ?? 0;
  const need = (s: number) => (sides[s] ?? []).reduce((a, id) => a + along(id, s), 0) + ((sides[s] ?? []).length + 1) * LOOP_GAP;
  const W = Math.max(need(1), need(3), 200);
  const H = Math.max(need(0), need(2), 140);
  const corner: Pt[] = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  const nodes = new Map<string, Box>();
  sides.forEach((ids, s) => {
    const span = s % 2 ? W : H;
    const total = ids.reduce((a, id) => a + along(id, s), 0);
    const gap = (span - total) / (ids.length + 1);
    let pos = gap;
    for (const id of ids) {
      const b = sz.get(id) ?? { w: 0, h: 0 };
      const len = along(id, s);
      // The middle of the part, measured along its side in the direction of travel.
      const mid = pos + len / 2;
      const c = s === 0 ? { x: 0, y: H - mid } : s === 1 ? { x: mid, y: 0 } : s === 2 ? { x: W, y: mid } : { x: W - mid, y: H };
      nodes.set(id, { x: r1(c.x - b.w / 2), y: r1(c.y - b.h / 2), w: b.w, h: b.h });
      pos += len + gap;
    }
  });
  const sideOf = new Map<string, number>();
  sides.forEach((ids, s) => ids.forEach((id) => sideOf.set(id, s)));
  const end = (id: string, which: "in" | "out"): Pt => {
    const b = nodes.get(id) as Box;
    // The wire runs along the side in the direction of travel; a junction lies on it unturned.
    const side = terminalSide(TURN[sideOf.get(id) ?? 0] ?? 0, which);
    return side === "n" ? { x: b.x + b.w / 2, y: b.y } : side === "s" ? { x: b.x + b.w / 2, y: b.y + b.h } : side === "w" ? { x: b.x, y: b.y + b.h / 2 } : { x: b.x + b.w, y: b.y + b.h / 2 };
  };
  const routes = new Map<string, Pt[]>();
  order.forEach((a, i) => {
    const b = order[(i + 1) % order.length] as string;
    const wire = via[i] as FlowLink;
    const pts: Pt[] = [end(a, "out")];
    for (let k = sideOf.get(a) ?? 0; k !== (sideOf.get(b) ?? 0); k = (k + 1) % 4) pts.push({ ...(corner[k] as Pt) });
    pts.push(end(b, "in"));
    routes.set(wire.id, wire.from === a ? pts : pts.reverse());
  });
  return { nodes, turn, routes };
}

// ------------------------------------------------------------------ live wires

/**
 * The wires that carry current: those on a closed loop through a battery once open switches
 * are taken out. Null when the diagram has no battery, so nothing is held still. `open` is the
 * set of switches and buttons open now (as written unless a reader has flipped some).
 */
export function liveWires(d: FlowDiagram, open: Set<string> = writtenOpen(d)): Set<string> | null {
  const parts = new Map(d.nodes.filter((n) => isPart(n.shape)).map((n) => [n.id, n]));
  if (![...parts.values()].some((n) => n.shape === "battery")) return null;
  const on = (id: string) => parts.has(id) && !open.has(id);
  const wires = d.links.filter((L) => L.wire && L.from !== L.to && on(L.from) && on(L.to));
  const adj = new Map<string, { to: string; id: string }[]>();
  for (const L of wires) {
    adj.set(L.from, [...(adj.get(L.from) ?? []), { to: L.to, id: L.id }]);
    adj.set(L.to, [...(adj.get(L.to) ?? []), { to: L.from, id: L.id }]);
  }
  // Bridges (Tarjan): a wire whose loss splits the circuit is on no loop, so nothing flows in it.
  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const bridges = new Set<string>();
  let time = 0;
  const visit = (u: string, via: string | null): void => {
    disc.set(u, time);
    low.set(u, time++);
    for (const { to, id } of adj.get(u) ?? []) {
      if (id === via) continue;
      if (!disc.has(to)) {
        visit(to, id);
        low.set(u, Math.min(low.get(u) ?? 0, low.get(to) ?? 0));
        if ((low.get(to) ?? 0) > (disc.get(u) ?? 0)) bridges.add(id);
      } else low.set(u, Math.min(low.get(u) ?? 0, disc.get(to) ?? 0));
    }
  };
  for (const id of adj.keys()) if (!disc.has(id)) visit(id, null);
  // The loops a battery is on: spread from each battery over wires that are not bridges.
  const live = new Set<string>();
  const seen = new Set<string>();
  const queue = [...parts.values()].filter((n) => n.shape === "battery").map((n) => n.id);
  while (queue.length) {
    const u = queue.pop() as string;
    if (seen.has(u)) continue;
    seen.add(u);
    for (const { to, id } of adj.get(u) ?? []) {
      if (bridges.has(id)) continue;
      live.add(id);
      queue.push(to);
    }
  }
  return live;
}
