/**
 * `flow`: shapes, sizes and the layered layout. The layout is Flowcraft's: cycles broken by a
 * depth-first walk, layers by longest path, crossings reduced by barycentre sweeps with
 * neighbour swaps, nodes of a group kept side by side, and groups fitted round their nodes.
 * Lanes are bands across the flow, in the order they were written. No DOM here.
 */

import { PARTS, isPart, type FlowDiagram, type FlowGroup, type FlowLink, type FlowNode, type PartName, type ShapeName } from "./flow-parse.js";
import { PART_SIZE, fixedPart, loopLayout } from "./flow-circuit.js";
import { applyKeeps } from "./flow-constrain.js";

export interface Pt {
  x: number;
  y: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Bound = "rect" | "ellipse" | "diamond";

export interface Shape {
  bound: Bound;
  path: (w: number, h: number) => string;
  extra?: (w: number, h: number) => string;
  /** Where the label goes, inside the shape's own box. */
  text: (w: number, h: number) => Box;
  /** The stroke is drawn but the inside is left empty. */
  hollow?: boolean;
}

export const FONT = 13;
export const LINE = FONT * 1.3;
export const TABLE_HEAD = 30;
export const TABLE_ROW = 24;

/** A width for text without measuring (the page may not be laid out yet). */
export const measure = (text: string, size = FONT) => text.length * size * 0.56;

/** `text` broken into lines no wider than `maxW`; `\n` always breaks. */
export function wrap(text: string, maxW: number, size = FONT): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(/(\s+)/)) {
      const t = line + w;
      if (line && w.trim() && measure(t.trimEnd(), size) > maxW) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = t;
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** How wide a link's words run before they wrap, and how many lines they may take. */
export const LINK_LABEL_W = 132;
export const LINK_LABEL_LINES = 3;

/** `text` cut short with … to fit `maxW`. */
function shorten(text: string, maxW: number, size: number): string {
  let t = text.trimEnd();
  while (t.length > 1 && measure(`${t}…`, size) > maxW) t = t.slice(0, -1).trimEnd();
  return `${t}…`;
}

/**
 * A link's words as drawn: wrapped at `LINK_LABEL_W`, at most `LINK_LABEL_LINES` lines, the last
 * cut short with … when they run on (`cut`: the drawing gives the whole of them as its title).
 * A machine with a dozen long event names drew one wide line each and spread the boxes apart.
 */
export function linkLabel(text: string): { lines: string[]; cut: boolean } {
  const size = FONT - 1;
  const wrapped = wrap(text, LINK_LABEL_W, size);
  let cut = false;
  // A word longer than a line on its own is cut where the line ends.
  let lines = wrapped.map((l) => {
    if (measure(l, size) <= LINK_LABEL_W) return l;
    cut = true;
    return shorten(l, LINK_LABEL_W, size);
  });
  if (lines.length > LINK_LABEL_LINES) {
    cut = true;
    const last = lines.slice(LINK_LABEL_LINES - 1).join(" ");
    lines = [...lines.slice(0, LINK_LABEL_LINES - 1), shorten(last.replace(/…$/, ""), LINK_LABEL_W, size)];
  }
  return { lines, cut };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
/** A rounded rectangle path. */
export function rr(x: number, y: number, w: number, h: number, r: number): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return `M${x},${y}h${w}v${h}h${-w}Z`;
  return `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(h - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}Z`;
}
const inset = (x: number, y: number) => (w: number, h: number): Box => ({ x, y, w: w - 2 * x, h: h - 2 * y });
const cyl = (h: number) => Math.min(h * 0.14, 10);

export const SHAPE_DEFS: Record<ShapeName, Shape> = {
  rect: { bound: "rect", path: (w, h) => rr(0, 0, w, h, 4), text: inset(10, 6) },
  round: { bound: "rect", path: (w, h) => rr(0, 0, w, h, 12), text: inset(10, 6) },
  pill: { bound: "rect", path: (w, h) => rr(0, 0, w, h, h / 2), text: (w, h) => ({ x: h / 3, y: 4, w: w - h / 1.5, h: h - 8 }) },
  ellipse: { bound: "ellipse", path: (w, h) => `M0,${h / 2}a${w / 2},${h / 2} 0 1 0 ${w},0a${w / 2},${h / 2} 0 1 0 ${-w},0Z`, text: (w, h) => ({ x: w * 0.15, y: h * 0.15, w: w * 0.7, h: h * 0.7 }) },
  diamond: { bound: "diamond", path: (w, h) => `M${w / 2},0L${w},${h / 2}L${w / 2},${h}L0,${h / 2}Z`, text: (w, h) => ({ x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }) },
  hexagon: {
    bound: "rect",
    path: (w, h) => {
      const i = Math.min(h / 2, w / 4);
      return `M${i},0H${w - i}L${w},${h / 2}L${w - i},${h}H${i}L0,${h / 2}Z`;
    },
    text: (w, h) => ({ x: Math.min(h / 2, w / 4), y: 4, w: w - 2 * Math.min(h / 2, w / 4), h: h - 8 }),
  },
  parallelogram: {
    bound: "rect",
    path: (w, h) => {
      const k = Math.min(h * 0.4, w / 5);
      return `M${k},0H${w}L${w - k},${h}H0Z`;
    },
    text: (w, h) => ({ x: Math.min(h * 0.4, w / 5), y: 4, w: w - 2 * Math.min(h * 0.4, w / 5), h: h - 8 }),
  },
  cylinder: {
    bound: "rect",
    path: (w, h) => `M0,${cyl(h)}a${w / 2},${cyl(h)} 0 0 1 ${w},0V${h - cyl(h)}a${w / 2},${cyl(h)} 0 0 1 ${-w},0Z`,
    extra: (w, h) => `M0,${cyl(h)}a${w / 2},${cyl(h)} 0 0 0 ${w},0`,
    text: (w, h) => ({ x: 6, y: cyl(h) * 2, w: w - 12, h: h - cyl(h) * 3 }),
  },
  document: {
    bound: "rect",
    path: (w, h) => {
      const a = Math.min(h * 0.12, 8);
      return `M0,0H${w}V${h - a}C${w * 0.75},${h - 3 * a} ${w * 0.25},${h + a} 0,${h - a}Z`;
    },
    text: (w, h) => ({ x: 8, y: 4, w: w - 16, h: h - 14 }),
  },
  note: { bound: "rect", path: (w, h) => `M0,0H${w - 12}L${w},12V${h}H0Z`, extra: (w) => `M${w - 12},0V12H${w}`, text: inset(10, 6) },
  actor: {
    bound: "rect",
    hollow: true,
    // A figure 44 units tall, centred, with the name under it.
    path: (w) => `M${w / 2 + 7},9a7,7 0 1 1 -14,0a7,7 0 1 1 14,0Z`,
    extra: (w) => `M${w / 2},16v16M${w / 2 - 12},22h24M${w / 2},32l-10,14M${w / 2},32l10,14`,
    text: (w, h) => ({ x: 0, y: 50, w, h: h - 50 }),
  },
  cloud: {
    bound: "ellipse",
    path: (w, h) =>
      `M${w * 0.25},${h * 0.8}C${w * 0.02},${h * 0.8} ${w * 0.02},${h * 0.42} ${w * 0.22},${h * 0.42}C${w * 0.2},${h * 0.12} ${w * 0.52},${h * 0.02} ${w * 0.6},${h * 0.26}C${w * 0.72},${h * 0.08} ${w * 0.95},${h * 0.2} ${w * 0.86},${h * 0.45}C${w * 1.02},${h * 0.5} ${w},${h * 0.8} ${w * 0.78},${h * 0.8}Z`,
    text: (w, h) => ({ x: w * 0.18, y: h * 0.34, w: w * 0.64, h: h * 0.42 }),
  },
  table: { bound: "rect", path: (w, h) => rr(0, 0, w, h, 6), text: (w) => ({ x: 8, y: 0, w: w - 16, h: TABLE_HEAD }) },
  text: { bound: "rect", hollow: true, path: () => "", text: inset(4, 2) },
  // Circuit parts draw their own symbols (flow-circuit.ts); these entries only give their bounds.
  ...(Object.fromEntries(PARTS.map((p): [PartName, Shape] => [p, { bound: "rect", hollow: true, path: () => "", text: inset(0, 0) }])) as Record<PartName, Shape>),
};

/** A part's box: its symbol, widened so a label above or below it fits, then turned upright if asked. */
export function partSize(n: FlowNode, turned: boolean): { w: number; h: number } {
  const [sw, sh] = isPart(n.shape) ? PART_SIZE[n.shape] : [40, 24];
  const label = n.text && !turned && !fixedPart(n.shape) ? Math.max(...wrap(n.text, 120, FONT - 1).map((l) => measure(l, FONT - 1))) + 12 : 0;
  const w = Math.round(Math.max(sw, label));
  return turned ? { w: sh, h: w } : { w, h: sh };
}

/** A table row, `name | type`. */
export function tableRow(line: string): { name: string; type: string } {
  const [name, ...type] = line.split("|");
  return { name: (name ?? "").trim(), type: type.join("|").trim() };
}

/** The size a node needs for its text, unless it gives one. */
export function nodeSize(n: FlowNode): { w: number; h: number } {
  if (n.w !== undefined && n.h !== undefined) return { w: n.w, h: n.h };
  if (isPart(n.shape)) return partSize(n, false);
  const widest = (lines: string[]) => Math.max(0, ...lines.map((l) => measure(l)));
  let w: number;
  let h: number;
  if (n.shape === "table") {
    const rows = n.rows.map(tableRow);
    w = Math.max(120, measure(n.text) + 30, ...rows.map((r) => measure(r.name) + measure(r.type, FONT * 0.85) + 40));
    h = TABLE_HEAD + rows.length * TABLE_ROW + (rows.length ? 4 : 0);
  } else if (n.shape === "actor") {
    const lines = wrap(n.text, 150);
    w = Math.max(60, widest(lines) + 12);
    h = 54 + lines.length * LINE;
  } else {
    // How much of the shape's box its text may use, across and down.
    const [fx, fy, minW, minH] =
      n.shape === "diamond" ? [0.7, 0.6, 120, 70] : n.shape === "ellipse" || n.shape === "cloud" ? [0.68, 0.6, 110, 56] : n.shape === "cylinder" ? [1, 1, 100, 64] : [1, 1, 96, 42];
    const lines = wrap(n.text, n.shape === "diamond" ? 80 : fx < 1 ? 100 : 170);
    w = Math.max(minW, Math.min(260, widest(lines) / fx + 28));
    h = Math.max(minH, (lines.length * LINE) / fy + 18 + (n.shape === "cylinder" ? 16 : 0));
  }
  return { w: Math.round(n.w ?? w), h: Math.round(n.h ?? h) };
}

export interface Layout {
  nodes: Map<string, Box>;
  groups: Map<string, Box>;
  width: number;
  height: number;
  /** How far each circuit part is turned (0, 90, 180 or 270 degrees) to sit on its wires. */
  turn: Map<string, number>;
  /** Wires whose path the layout already knows (a single loop of parts), by link id. */
  routes: Map<string, Pt[]>;
}

const GAP_ACROSS = 48;
const GAP_ALONG = 64;
/** Sideways flows are short of room in a reading column, so their layers sit closer. */
const GAP_ALONG_LR = 44;
/** The width a stand-in for a long link takes in a layer. */
const DUMMY = 14;
/** Stand-in ids start with a character no written name can hold. */
const STAND_IN = "\u0001";
const PAD_SIDE = 18;
const PAD_TOP = 34;
const PAD_BOTTOM = 18;
const MARGIN = 12;
/** The space round a group's insides, for the `keep` rules that move a group. */
const PADS = { side: PAD_SIDE, top: PAD_TOP, bottom: PAD_BOTTOM };

const ancestors = (d: FlowDiagram, parent: string | undefined): FlowGroup[] => {
  const out: FlowGroup[] = [];
  for (let p = parent, guard = 0; p && guard < 50; guard++) {
    const g = d.groups.find((x) => x.id === p);
    if (!g) break;
    out.push(g);
    p = g.parent;
  }
  return out;
};

/**
 * Positions of nodes without `at X,Y`, from 0,0: layered along `direction`, then placed side
 * by side across it. Nodes in the same group stay together; lanes are bands in written order.
 */
export function autoLayout(d: FlowDiagram, nodes: FlowNode[], size: Map<string, { w: number; h: number }>): Map<string, Box> {
  // A shape with its words under it needs room for them: it is laid out as tall as the shape
  // and its words (and as wide as the wider of the two), then the shape is put back at its own
  // size. Across the flow it sits in the middle of that room, so its links stay level with its
  // neighbours'; down the flow it sits at the top, the words filling the rest.
  const drops = new Map<string, number>();
  for (const n of nodes) {
    const s = size.get(n.id);
    if (s && n.labelBelow && n.text) drops.set(n.id, underText(n, s.w).h + 6);
  }
  if (drops.size === 0) return layOut(d, nodes, size);
  const across = d.direction === "LR" || d.direction === "RL";
  const roomy = new Map(size);
  for (const n of nodes) {
    const s = size.get(n.id);
    const drop = drops.get(n.id);
    if (s && drop) roomy.set(n.id, { w: Math.max(s.w, underText(n, s.w).w), h: s.h + drop * (across ? 2 : 1) });
  }
  const laid = layOut(d, nodes, roomy);
  for (const [id, b] of laid) {
    const s = size.get(id);
    const drop = drops.get(id);
    if (s && drop) laid.set(id, { x: b.x + (b.w - s.w) / 2, y: b.y + (across ? drop : 0), w: s.w, h: s.h });
  }
  return laid;
}

/** The words under a shape of the writer's own: their lines and the room they take. */
export function underText(n: FlowNode, w: number): { lines: string[]; w: number; h: number } {
  const lines = wrap(n.text, Math.max(120, w), 12);
  return { lines, w: Math.max(...lines.map((l) => measure(l, 12))), h: lines.length * LINE };
}

function layOut(d: FlowDiagram, nodes: FlowNode[], size: Map<string, { w: number; h: number }>): Map<string, Box> {
  const out = new Map<string, Box>();
  if (nodes.length === 0) return out;
  const ids = new Set(nodes.map((n) => n.id));
  const edges = d.links.filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to);
  const tree = treeLayout(d, nodes, edges, size);
  if (tree) return tree;
  // Break cycles: keep only the edges a depth-first walk does not find going back.
  const adj = new Map<string, typeof edges>(nodes.map((n) => [n.id, []]));
  for (const e of edges) adj.get(e.from)?.push(e);
  const state = new Map<string, number>();
  const keep: typeof edges = [];
  const dfs = (id: string): void => {
    state.set(id, 1);
    for (const e of adj.get(id) ?? []) {
      const s = state.get(e.to);
      if (s === 1) continue;
      keep.push(e);
      if (!s) dfs(e.to);
    }
    state.set(id, 2);
  };
  for (const n of nodes) if (!state.get(n.id)) dfs(n.id);
  const rank = new Map(nodes.map((n) => [n.id, 0]));
  const rk = (id: string) => rank.get(id) ?? 0;
  for (let i = 0; i < nodes.length; i++) {
    let changed = false;
    for (const e of keep) {
      if (rk(e.to) < rk(e.from) + 1) {
        rank.set(e.to, rk(e.from) + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  // A source with no way in sits just above its nearest child, not at the very top.
  for (const n of nodes) {
    const outs = keep.filter((e) => e.from === n.id);
    if (outs.length && !keep.some((e) => e.to === n.id)) rank.set(n.id, Math.max(0, Math.min(...outs.map((e) => rk(e.to))) - 1));
  }
  // A link that skips layers gets a thin stand-in node in each layer it passes, so the
  // ordering and the placement keep a lane open for it.
  const sz = new Map(size);
  const all = [...nodes];
  const steps: { from: string; to: string }[] = [];
  const parentOf = new Map(nodes.map((n) => [n.id, n.parent]));
  keep.forEach((e, k) => {
    let prev = e.from;
    for (let r = rk(e.from) + 1; r < rk(e.to); r++) {
      const id = `${STAND_IN}${k}.${r}`;
      const parent = parentOf.get(e.from) === parentOf.get(e.to) ? parentOf.get(e.from) : undefined;
      all.push({ id, text: "", shape: "rect", rows: [], line: 0, parent });
      rank.set(id, r);
      sz.set(id, { w: DUMMY, h: DUMMY });
      steps.push({ from: prev, to: id });
      prev = id;
    }
    steps.push({ from: prev, to: e.to });
  });
  const isDummy = (n: FlowNode) => n.line === 0 && n.id.startsWith(STAND_IN);
  const layers: FlowNode[][] = [];
  for (const n of all) (layers[rk(n.id)] ??= []).push(n);
  for (let i = 0; i < layers.length; i++) layers[i] ??= [];

  const lanes = d.groups.filter((g) => g.lane && !g.parent);
  const laneOf = new Map<string, number>();
  const gkey = new Map<string, string>();
  for (const n of all) {
    const chain = ancestors(d, n.parent).reverse();
    gkey.set(n.id, chain.map((g) => g.id).join("/"));
    const top = chain[0];
    laneOf.set(n.id, top?.lane ? lanes.indexOf(top) : lanes.length);
  }
  const key = (n: FlowNode) => gkey.get(n.id) ?? "";
  const lane = (n: FlowNode) => laneOf.get(n.id) ?? 0;
  const pos = new Map<string, number>();
  const at = (id: string) => pos.get(id) ?? 0;
  const renumber = (L: FlowNode[]) => L.forEach((n, i) => pos.set(n.id, i));
  layers.forEach(renumber);

  const predMap = new Map<string, string[]>();
  const succMap = new Map<string, string[]>();
  for (const e of steps) {
    predMap.set(e.to, [...(predMap.get(e.to) ?? []), e.from]);
    succMap.set(e.from, [...(succMap.get(e.from) ?? []), e.to]);
  }
  const preds = (n: FlowNode) => predMap.get(n.id) ?? [];
  const succs = (n: FlowNode) => succMap.get(n.id) ?? [];
  const sortLayer = (L: FlowNode[], nb: (n: FlowNode) => string[]): FlowNode[] => {
    const bary = new Map(
      L.map((n) => {
        const ps = nb(n).map(at);
        return [n.id, ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : at(n.id)];
      }),
    );
    const b = (n: FlowNode) => bary.get(n.id) ?? 0;
    const groups = new Map<string, FlowNode[]>();
    for (const n of L) groups.set(key(n), [...(groups.get(key(n)) ?? []), n]);
    const gs = [...groups.values()].map((arr) => ({ arr: arr.sort((p, q) => b(p) - b(q)), lane: lane(arr[0] as FlowNode), b: arr.reduce((s, n) => s + b(n), 0) / arr.length }));
    gs.sort((p, q) => p.lane - q.lane || p.b - q.b);
    const sorted = gs.flatMap((g) => g.arr);
    renumber(sorted);
    return sorted;
  };
  const adjacent = steps;
  const crossings = (): number => {
    let c = 0;
    for (let i = 0; i + 1 < layers.length; i++) {
      const es = adjacent.filter((e) => rk(e.from) === i).map((e) => [at(e.from), at(e.to)] as const);
      for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) if (((es[a]?.[0] ?? 0) - (es[b]?.[0] ?? 0)) * ((es[a]?.[1] ?? 0) - (es[b]?.[1] ?? 0)) < 0) c++;
    }
    return c;
  };
  let best = layers.map((L) => L.slice());
  let bestC = crossings();
  for (let sweep = 0; sweep < 12 && bestC > 0; sweep++) {
    for (let i = 1; i < layers.length; i++) layers[i] = sortLayer(layers[i] ?? [], preds);
    for (let i = layers.length - 2; i >= 0; i--) layers[i] = sortLayer(layers[i] ?? [], succs);
    // Swap neighbours of the same group when that removes crossings.
    for (let pass = 0; pass < 3; pass++) {
      let improved = false;
      for (const L of layers) {
        for (let k = 0; k + 1 < L.length; k++) {
          const p = L[k] as FlowNode;
          const q = L[k + 1] as FlowNode;
          if (key(p) !== key(q)) continue;
          const c0 = crossings();
          L[k] = q;
          L[k + 1] = p;
          renumber(L);
          if (crossings() < c0) improved = true;
          else {
            L[k] = p;
            L[k + 1] = q;
            renumber(L);
          }
        }
      }
      if (!improved) break;
    }
    const c = crossings();
    if (c < bestC) {
      bestC = c;
      best = layers.map((L) => L.slice());
    }
  }
  best.forEach((L, i) => {
    layers[i] = L;
    renumber(L);
  });

  const TB = d.direction === "TB" || d.direction === "BT";
  const across = (n: FlowNode) => (TB ? sz.get(n.id)?.w : sz.get(n.id)?.h) ?? 0;
  const thickOf = (n: FlowNode) => (isDummy(n) ? 0 : ((TB ? sz.get(n.id)?.h : sz.get(n.id)?.w) ?? 0));
  const gapAlong = TB ? GAP_ALONG : GAP_ALONG_LR;
  // Each layer is split into bands (one per lane, one for nodes in no lane).
  const bands = lanes.length + 1;
  const bandW = new Array<number>(bands).fill(0);
  const rows = layers.map((L) => {
    const cells: { n: FlowNode; a: number }[] = [];
    const spans = new Array<number>(bands).fill(0);
    L.forEach((n, i) => {
      const prev = L[i - 1];
      const b = lane(n);
      if (prev && lane(prev) === b) spans[b] = (spans[b] ?? 0) + GAP_ACROSS + (key(prev) !== key(n) ? GAP_ACROSS : 0);
      cells.push({ n, a: spans[b] ?? 0 });
      spans[b] = (spans[b] ?? 0) + across(n);
    });
    spans.forEach((s, b) => (bandW[b] = Math.max(bandW[b] ?? 0, s)));
    return { cells, spans, thick: Math.max(0, ...L.map(thickOf)), nested: L.some((n) => n.parent && !isDummy(n)) };
  });
  const bandX: number[] = [];
  let x = 0;
  for (let b = 0; b < bands; b++) {
    bandX[b] = x;
    if (bandW[b]) x += (bandW[b] ?? 0) + GAP_ACROSS + (lanes.length ? PAD_SIDE * 2 : 0);
  }
  // Centres across the flow: each layer centred in its band to start with.
  const cx = new Map<string, number>();
  for (const row of rows) {
    for (const { n, a } of row.cells) {
      const b = lane(n);
      cx.set(n.id, (bandX[b] ?? 0) + ((bandW[b] ?? 0) - (row.spans[b] ?? 0)) / 2 + a + across(n) / 2);
    }
  }
  // Without lanes, sweep up and down pulling each node towards the middle of its neighbours,
  // keeping the order and the gaps. Linked nodes line up, so their links run straight.
  if (!lanes.length) {
    // Links through stand-ins pull harder, so long links come out straight (Sugiyama's 1, 2, 8).
    const dummyId = (id: string) => id.startsWith(STAND_IN);
    const weight = (a: string, b: string) => (dummyId(a) && dummyId(b) ? 8 : dummyId(a) || dummyId(b) ? 2 : 1);
    const place = (L: FlowNode[], nb: (n: FlowNode) => string[]): void => {
      const blocks: { first: number; sum: number; count: number }[] = [];
      const off: number[] = [];
      L.forEach((n, i) => {
        const prev = L[i - 1];
        off[i] = prev ? (off[i - 1] ?? 0) + (across(prev) + across(n)) / 2 + GAP_ACROSS + (key(prev) !== key(n) ? GAP_ACROSS : 0) : 0;
        let sw = 0;
        let sx = 0;
        for (const id of nb(n)) {
          const w = weight(n.id, id);
          sw += w;
          sx += w * (cx.get(id) ?? 0);
        }
        const want = sw ? sx / sw : (cx.get(n.id) ?? 0);
        const w = sw || 0.5;
        // `count` is the block's total weight.
        blocks.push({ first: i, sum: w * (want - (off[i] ?? 0)), count: w });
        // Merge with the block before while they would overlap (the best spot is their mean).
        while (blocks.length > 1) {
          const b = blocks[blocks.length - 1] as { first: number; sum: number; count: number };
          const a = blocks[blocks.length - 2] as { first: number; sum: number; count: number };
          if (a.sum / a.count <= b.sum / b.count) break;
          a.sum += b.sum;
          a.count += b.count;
          blocks.pop();
        }
      });
      blocks.forEach((b, k) => {
        const end = blocks[k + 1]?.first ?? L.length;
        for (let i = b.first; i < end; i++) cx.set((L[i] as FlowNode).id, b.sum / b.count + (off[i] ?? 0));
      });
    };
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i < layers.length; i++) place(layers[i] ?? [], preds);
      for (let i = layers.length - 2; i >= 0; i--) place(layers[i] ?? [], succs);
    }
  }
  // A gap that a labelled link crosses is made wide enough for the label.
  const need = new Array<number>(layers.length).fill(gapAlong);
  for (const e of keep) {
    if (!e.text) continue;
    const { lines } = linkLabel(e.text);
    const room = TB ? lines.length * 16 + 36 : Math.max(...lines.map((l) => measure(l, FONT - 1))) + 30;
    for (let r = rk(e.from); r < rk(e.to); r++) need[r] = Math.max(need[r] ?? 0, room);
  }
  let along = 0;
  rows.forEach((row, r) => {
    for (const { n } of row.cells) {
      if (isDummy(n)) continue;
      const s = sz.get(n.id) ?? { w: 0, h: 0 };
      const off = (cx.get(n.id) ?? 0) - across(n) / 2;
      const mid = along + (row.thick - thickOf(n)) / 2;
      out.set(n.id, TB ? { x: off, y: mid, w: s.w, h: s.h } : { x: mid, y: off, w: s.w, h: s.h });
    }
    along += row.thick + (need[r] ?? gapAlong) + (row.nested ? PAD_TOP : 0);
  });
  const total = along - (need[rows.length - 1] ?? gapAlong);
  if (d.direction === "BT" || d.direction === "RL") {
    for (const b of out.values()) {
      if (d.direction === "BT") b.y = total - b.y - b.h;
      else b.x = total - b.x - b.w;
    }
  }
  return out;
}

/**
 * A hierarchy drawn down (D250): when every node has at most one link coming in, the links go
 * round in no circle, at least one node has two children, and no node is in a group or lane,
 * each parent sits centred over its children and each subtree keeps to its own width: an org
 * chart with the manager above. Null when the links are not such a tree.
 */
export function treeLayout(d: FlowDiagram, nodes: readonly FlowNode[], edges: readonly FlowLink[], size: Map<string, { w: number; h: number }>): Map<string, Box> | null {
  if (d.direction !== "TB" || edges.length === 0 || nodes.some((n) => n.parent)) return null;
  const parent = new Map<string, string>();
  const kids = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const seen = new Set<string>();
  for (const e of edges) {
    if (seen.has(`${e.from}>${e.to}`)) continue;
    seen.add(`${e.from}>${e.to}`);
    if (parent.has(e.to)) return null;
    parent.set(e.to, e.from);
    kids.get(e.from)?.push(e.to);
  }
  if (![...kids.values()].some((k) => k.length >= 2)) return null;
  // No circle: following parents from any node ends at a root.
  for (const n of nodes) {
    let at: string | undefined = n.id;
    for (let steps = 0; at !== undefined; steps++) {
      if (steps > nodes.length) return null;
      at = parent.get(at);
    }
  }
  const sz = (id: string) => size.get(id) ?? { w: 0, h: 0 };
  // Each depth's height, and the room a labelled link below it needs.
  const depth = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const p = parent.get(id);
    const v = p === undefined ? 0 : depthOf(p) + 1;
    depth.set(id, v);
    return v;
  };
  const tall: number[] = [];
  const gap: number[] = [];
  for (const n of nodes) {
    const k = depthOf(n.id);
    tall[k] = Math.max(tall[k] ?? 0, sz(n.id).h);
  }
  for (const e of edges) {
    const k = depthOf(e.from);
    const room = e.text ? linkLabel(e.text).lines.length * 16 + 36 : GAP_ALONG;
    gap[k] = Math.max(gap[k] ?? GAP_ALONG, room);
  }
  const top: number[] = [];
  let y = 0;
  for (let k = 0; k < tall.length; k++) {
    top[k] = y;
    y += (tall[k] ?? 0) + (gap[k] ?? GAP_ALONG);
  }
  // Leaves side by side; a parent centred over its first and last child.
  const centre = new Map<string, number>();
  let next = 0;
  const place = (id: string): void => {
    const w = sz(id).w;
    const children = kids.get(id) ?? [];
    if (children.length === 0) {
      centre.set(id, next + w / 2);
      next += w + GAP_ACROSS;
      return;
    }
    const from = next;
    for (const k of children) place(k);
    const first = centre.get(children[0] as string) ?? 0;
    const last = centre.get(children[children.length - 1] as string) ?? 0;
    let c = (first + last) / 2;
    // A parent wider than its children pushes them right, so it starts where they do.
    if (c - w / 2 < from) {
      const shift = from - (c - w / 2);
      const move = (x: string): void => {
        centre.set(x, (centre.get(x) ?? 0) + shift);
        for (const k of kids.get(x) ?? []) move(k);
      };
      for (const k of children) move(k);
      c += shift;
      next += shift;
    }
    centre.set(id, c);
    next = Math.max(next, c + w / 2 + GAP_ACROSS);
  };
  // Each tree of a forest beside the one before, a little apart.
  for (const n of nodes) {
    if (parent.has(n.id)) continue;
    place(n.id);
    next += GAP_ACROSS;
  }
  const out = new Map<string, Box>();
  for (const n of nodes) {
    const s = sz(n.id);
    const k = depthOf(n.id);
    out.set(n.id, { x: (centre.get(n.id) ?? 0) - s.w / 2, y: (top[k] ?? 0) + ((tall[k] ?? 0) - s.h) / 2, w: s.w, h: s.h });
  }
  return out;
}

const union = (boxes: Box[]): Box | null => {
  if (boxes.length === 0) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/**
 * Every node's and group's box. Nodes with `at X,Y` stay where they are; the others are laid
 * out together and placed after them (below, or to the right when the flow runs sideways).
 */
export function layoutFlow(d: FlowDiagram): Layout {
  const sizeOf = (n: FlowNode, turned: boolean) => (n.w !== undefined && n.h !== undefined ? (turned ? { w: n.h, h: n.w } : { w: n.w, h: n.h }) : partSize(n, turned));
  const loop = loopLayout(d, sizeOf);
  // `keep` rules hold the boxes in line before the groups are fitted and the links routed; a
  // loop's own wire paths no longer fit once a part has moved, so they are routed afresh.
  if (loop) return finish(d, loop.nodes, loop.turn, applyKeeps(d, loop.nodes, PADS) ? new Map() : loop.routes);
  // Parts lie along the flow: flat when it runs sideways, upright when it runs down.
  const turn = new Map<string, number>();
  const quarter = { LR: 0, TB: 90, RL: 180, BT: 270 }[d.direction];
  // A loop whose parts were all placed by hand (the editor pins them where the loop drew them)
  // keeps the turns the loop gave them, so moving one part does not lay the others flat.
  const pinnedLoop = d.nodes.length > 0 && d.nodes.every((n) => n.x !== undefined && n.y !== undefined) ? loopLayout(d, sizeOf, true)?.turn : undefined;
  for (const n of d.nodes) if (isPart(n.shape)) turn.set(n.id, pinnedLoop?.get(n.id) ?? (fixedPart(n.shape) ? 0 : quarter));
  const size = new Map(
    d.nodes.map((n) => {
      const t = turn.get(n.id) ?? 0;
      return [n.id, isPart(n.shape) ? sizeOf(n, t === 90 || t === 270) : nodeSize(n)];
    }),
  );
  const nodes = new Map<string, Box>();
  // A placement of a block with `at X,Y` is laid out on its own, as one piece, with its
  // top-left corner there (its own `at` lines already count from it).
  for (const g of d.groups) {
    if (!g.use || g.x === undefined) continue;
    const inner = d.nodes.filter((n) => n.inside === g.id && n.x === undefined);
    if (!inner.length) continue;
    const sub = autoLayout(d, inner, size);
    const bs = [...sub.values()];
    const mx = Math.min(...bs.map((b) => b.x));
    const my = Math.min(...bs.map((b) => b.y));
    for (const [id, b] of sub) nodes.set(id, { ...b, x: b.x - mx + g.x, y: b.y - my + (g.y ?? 0) });
  }
  const fixed = d.nodes.filter((n) => n.x !== undefined && n.y !== undefined);
  for (const n of fixed) {
    const s = size.get(n.id) ?? { w: 0, h: 0 };
    nodes.set(n.id, { x: n.x ?? 0, y: n.y ?? 0, w: s.w, h: s.h });
  }
  const freeNodes = d.nodes.filter((n) => !nodes.has(n.id));
  const free = autoLayout(d, freeNodes, size);
  const placed = union([...nodes.values()]);
  const TB = d.direction === "TB" || d.direction === "BT";
  const dx = placed && !TB ? placed.x + placed.w + GAP_ALONG * 1.5 : (placed?.x ?? 0);
  const dy = placed && TB ? placed.y + placed.h + GAP_ALONG * 1.5 : (placed?.y ?? 0);
  for (const [id, b] of free) nodes.set(id, { ...b, x: b.x + dx, y: b.y + dy });
  const moved = applyKeeps(d, nodes, PADS);
  // A tree laid out as one (D250, D259): its links are elbows the layout already knows. Only
  // when every node was laid out here and nothing moved them since; any other flow is routed.
  const ids = new Set(freeNodes.map((n) => n.id));
  const edges = d.links.filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to);
  const tree = !moved && freeNodes.length === d.nodes.length && !d.nodes.some((n) => n.labelBelow) && treeLayout(d, freeNodes, edges, size) !== null;
  return finish(d, nodes, turn, tree ? treeRoutes(nodes, edges) : new Map());
}

/**
 * The links of a tree drawn down, each as one elbow: from the middle of the parent's bottom,
 * down to a height all that parent's links share (halfway to its highest child), across, and
 * down into the middle of the child's top. A child straight under its parent gets a straight line.
 */
export function treeRoutes(nodes: ReadonlyMap<string, Box>, edges: readonly { id: string; from: string; to: string }[]): Map<string, Pt[]> {
  const out = new Map<string, Pt[]>();
  const kids = new Map<string, Box[]>();
  for (const e of edges) {
    const c = nodes.get(e.to);
    if (c) kids.set(e.from, [...(kids.get(e.from) ?? []), c]);
  }
  for (const e of edges) {
    const p = nodes.get(e.from);
    const c = nodes.get(e.to);
    if (!p || !c) continue;
    const px = p.x + p.w / 2;
    const bottom = p.y + p.h;
    const cx = c.x + c.w / 2;
    const top = c.y;
    if (Math.abs(px - cx) < 0.5) {
      out.set(e.id, [{ x: px, y: bottom }, { x: cx, y: top }]);
      continue;
    }
    const highest = Math.min(...(kids.get(e.from) ?? [c]).map((k) => k.y));
    const mid = bottom + (highest - bottom) / 2;
    out.set(e.id, [{ x: px, y: bottom }, { x: px, y: mid }, { x: cx, y: mid }, { x: cx, y: top }]);
  }
  return out;
}

/** Fits the groups round their nodes, stretches lanes, and moves everything to the margin. */
function finish(d: FlowDiagram, nodes: Map<string, Box>, turn: Map<string, number>, routes: Map<string, Pt[]>): Layout {
  const TB = d.direction === "TB" || d.direction === "BT";

  // Groups, deepest first, fitted round what is inside them.
  const groups = new Map<string, Box>();
  const depth = (g: FlowGroup) => ancestors(d, g.parent).length;
  for (const g of [...d.groups].sort((a, b) => depth(b) - depth(a))) {
    const kids = [
      ...d.nodes.filter((n) => n.parent === g.id).map((n) => nodes.get(n.id)),
      ...d.groups.filter((c) => c.parent === g.id).map((c) => groups.get(c.id)),
    ].filter((b): b is Box => !!b);
    const u = union(kids);
    if (!u) continue;
    groups.set(g.id, { x: u.x - PAD_SIDE, y: u.y - PAD_TOP, w: u.w + PAD_SIDE * 2, h: u.h + PAD_TOP + PAD_BOTTOM });
  }
  // Lanes run the whole length of the flow and meet their neighbours halfway.
  const lanes = d.groups.filter((g) => g.lane && !g.parent && groups.has(g.id));
  if (lanes.length) {
    const inner = [...groups].filter(([id]) => !lanes.some((g) => g.id === id)).map(([, b]) => b);
    const all = union([...nodes.values(), ...inner]) ?? { x: 0, y: 0, w: 0, h: 0 };
    const head = TB ? PAD_TOP : Math.max(...lanes.map((g) => measure(g.text || g.id) + 28));
    const list = lanes.map((g) => ({ g, b: groups.get(g.id) as Box })).sort((p, q) => (TB ? p.b.x - q.b.x : p.b.y - q.b.y));
    for (const { b } of list) {
      if (TB) {
        b.y = all.y - head;
        b.h = all.h + head + PAD_BOTTOM;
      } else {
        b.x = all.x - head;
        b.w = all.w + head + PAD_BOTTOM;
      }
    }
    list.forEach(({ b }, i) => {
      const next = list[i + 1]?.b;
      if (!next || (TB ? next.x < b.x + b.w : next.y < b.y + b.h)) return;
      if (TB) {
        const mid = (b.x + b.w + next.x) / 2;
        next.w += next.x - mid;
        next.x = mid;
        b.w = mid - b.x;
      } else {
        const mid = (b.y + b.h + next.y) / 2;
        next.h += next.y - mid;
        next.y = mid;
        b.h = mid - b.y;
      }
    });
  }
  // Move everything so the drawing starts at the margin (a loop's empty corners count too).
  const corners = [...routes.values()].flat().map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 }));
  const all = union([...nodes.values(), ...groups.values(), ...corners]) ?? { x: 0, y: 0, w: 0, h: 0 };
  const ox = MARGIN - all.x;
  const oy = MARGIN - all.y;
  for (const b of [...nodes.values(), ...groups.values()]) {
    b.x = r1(b.x + ox);
    b.y = r1(b.y + oy);
  }
  for (const pts of routes.values()) {
    for (const p of pts) {
      p.x = r1(p.x + ox);
      p.y = r1(p.y + oy);
    }
  }
  return { nodes, groups, width: Math.ceil(all.w + MARGIN * 2), height: Math.ceil(all.h + MARGIN * 2), turn, routes };
}
