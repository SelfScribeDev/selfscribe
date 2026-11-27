/**
 * `flow`: states, named sets of differences from the diagram as written:
 *
 *   state night "At night" {
 *     lamp color=yellow
 *     door at 120,40
 *     guard hidden
 *     sw closed
 *     sign "Closed"
 *     door -> hall color=red dashed moving
 *     hall -> yard hidden
 *   }
 *
 * A line written as a link changes the links between its two boxes (either way round): their
 * colour, dash, motion (`moving`, `still`), words, or `hidden`.
 *
 * `applyState` gives the diagram as it is in a state; the reader moves between states with a
 * short glide of the boxes (`glidePlan`), and the editor writes changes into a state's lines
 * (flow-edit.ts). No DOM here except `glide`, which moves drawn boxes.
 */

import type { FlowDiagram, FlowState } from "./flow-parse.js";

/** The diagram as it is in state `name` (the diagram itself when there is no such state). */
export function applyState(d: FlowDiagram, name: string | null | undefined): FlowDiagram {
  const st = name ? d.states.find((s) => s.name === name) : undefined;
  if (!st) return d;
  const items = new Map(st.items.map((it) => [it.id, it]));
  const hidden = new Set(st.items.filter((it) => it.hidden).map((it) => it.id));
  // A hidden group hides what is in it, however deep.
  const groupOf = new Map(d.groups.map((g) => [g.id, g.parent]));
  const under = (parent: string | undefined): boolean => {
    for (let p = parent, guard = 0; p && guard < 50; p = groupOf.get(p), guard++) if (hidden.has(p)) return true;
    return false;
  };
  const nodes = d.nodes
    .filter((n) => !hidden.has(n.id) && !under(n.parent))
    .map((n) => {
      const it = items.get(n.id);
      if (!it) return n;
      const out = { ...n };
      if (it.x !== undefined) [out.x, out.y] = [it.x, it.y];
      if (it.w !== undefined) [out.w, out.h] = [it.w, it.h];
      if (it.color) out.color = it.color;
      if (it.motion === "none") delete out.motion;
      else if (it.motion) out.motion = it.motion;
      if (it.text !== undefined) out.text = it.text;
      if (it.closed !== undefined && (n.shape === "switch" || n.shape === "switch-closed")) out.shape = it.closed ? "switch-closed" : "switch";
      return out;
    });
  const groups = d.groups
    .filter((g) => !hidden.has(g.id) && !under(g.parent))
    .map((g) => {
      const it = items.get(g.id);
      if (!it) return g;
      const out = { ...g };
      if (it.color) out.color = it.color;
      if (it.text !== undefined) out.text = it.text;
      if (it.x !== undefined && g.use) [out.x, out.y] = [it.x, it.y];
      return out;
    });
  const there = new Set([...nodes.map((n) => n.id), ...groups.map((g) => g.id)]);
  // A placement moved in a state takes its parts with it.
  for (const g of groups) {
    const was = d.groups.find((x) => x.id === g.id);
    if (!g.use || !was || g.x === undefined || was.x === undefined || (g.x === was.x && g.y === was.y)) continue;
    const dx = g.x - was.x;
    const dy = (g.y ?? 0) - (was.y ?? 0);
    for (const n of nodes) if (n.inside === g.id && n.x !== undefined) [n.x, n.y] = [n.x + dx, (n.y ?? 0) + dy];
  }
  // A link line of the state (`web -> api color=red dashed moving`): its colour, dash, motion,
  // words, or hidden. Later lines win over earlier ones.
  const linkChanges = new Map<string, NonNullable<FlowState["links"]>[number][]>();
  for (const sl of st.links ?? []) for (const id of sl.ids) linkChanges.set(id, [...(linkChanges.get(id) ?? []), sl]);
  const links = d.links
    .filter((L) => there.has(L.from) && there.has(L.to))
    .flatMap((L) => {
      const changes = linkChanges.get(L.id);
      if (!changes) return [L];
      const out = { ...L };
      let gone = false;
      for (const c of changes) {
        if (c.hidden !== undefined) gone = c.hidden;
        if (c.color) out.color = c.color;
        if (c.dash) out.dash = c.dash;
        if (c.moving) out.moving = c.moving;
        if (c.text !== undefined) out.text = c.text;
      }
      return gone ? [] : [out];
    });
  return { ...d, nodes, groups, links };
}

/** The state shown at step `k` (1-based): the last step up to it that names one, else the diagram's own. */
export function stateAtStep(d: FlowDiagram, k: number): string | null {
  let st: string | null = d.state ?? null;
  d.steps.forEach((s, i) => {
    if (i < k && s.state) st = s.state;
  });
  return st;
}

/** One box's way from where it was to where it goes. */
export interface Glide {
  id: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/** The boxes that are in both drawings and have moved: what glides. */
export function glidePlan(before: ReadonlyMap<string, { x: number; y: number }>, after: ReadonlyMap<string, { x: number; y: number }>): Glide[] {
  const out: Glide[] = [];
  for (const [id, to] of after) {
    const from = before.get(id);
    if (from && (Math.abs(from.x - to.x) > 0.5 || Math.abs(from.y - to.y) > 0.5)) out.push({ id, from, to });
  }
  return out;
}

/** Where a gliding box is a fraction `t` (0 to 1) of the way, eased in and out. */
export function glideAt(g: Glide, t: number): { x: number; y: number } {
  const u = Math.max(0, Math.min(1, t));
  const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
  return { x: g.from.x + (g.to.x - g.from.x) * e, y: g.from.y + (g.to.y - g.from.y) * e };
}

/** How long a move between states takes, in milliseconds. */
export const GLIDE_MS = 400;

/** Where each drawn box is now (its top-left), by id. */
export function boxesOf(svg: Element): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  for (const el of Array.from(svg.querySelectorAll(".selfp-fl-node[data-id]"))) {
    const m = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/.exec(el.getAttribute("transform") ?? "");
    if (m) out.set(el.getAttribute("data-id") ?? "", { x: Number(m[1]), y: Number(m[2]) });
  }
  return out;
}

/**
 * Moves the boxes of `svg` from where they were (`before`) to where they are drawn, over
 * `GLIDE_MS`, a frame at a time; the links fade in once the boxes have arrived. Nothing moves
 * when `still` (reduced motion, print, an export) or there is no animation frame.
 */
export function glide(svg: Element, before: ReadonlyMap<string, { x: number; y: number }>, still: boolean): void {
  const win = svg.ownerDocument.defaultView;
  const plan = glidePlan(before, boxesOf(svg));
  if (still || !plan.length || !win?.requestAnimationFrame) return;
  const els = new Map(plan.map((g) => [g.id, svg.querySelector(`.selfp-fl-node[data-id="${g.id}"]`)]));
  svg.classList.add("is-gliding");
  const t0 = win.performance?.now?.() ?? Date.now();
  const frame = (now: number): void => {
    const t = (now - t0) / GLIDE_MS;
    for (const g of plan) {
      const p = glideAt(g, t);
      els.get(g.id)?.setAttribute("transform", `translate(${Math.round(p.x * 10) / 10} ${Math.round(p.y * 10) / 10})`);
    }
    if (t < 1) win.requestAnimationFrame(frame);
    else svg.classList.remove("is-gliding");
  };
  win.requestAnimationFrame(frame);
}
