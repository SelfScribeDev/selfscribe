/**
 * `flow`: rules that keep a drawing tidy while it is edited, written as lines so they live in
 * the text:
 *
 *   keep a b c in-a-row gap=40      middles on one line (and 40 apart, with gap=)
 *   keep a b c in-a-column          middles on one upright line
 *   keep a left-of b gap=40         b stays to the right of a (exactly gap= away, if given)
 *   keep a above b                  b stays below a
 *   keep a b same-size              b takes a's size (same-width, same-height: one of them)
 *   keep a centred-on b             their middles meet
 *   keep b right-of a, b below a    left-of and above, written the other way round (D256)
 *   keep a inside g                 a is in group g, wherever it is written (D256)
 *
 * A `repeat` line brings rules of its own (a row of each row, a column of the first of each),
 * marked `made`: its copies are kept in order by the same pass (D256).
 *
 * The first thing named stays and the others follow it. A name may be a box, a group or a
 * placement of a block: a group moves with everything in it. `checkKeeps` turns away rules that
 * name nothing, or that pull one thing two ways; `applyKeeps` is a pure pass over the laid-out
 * boxes, after layout and before routing, so the positions a state gives are held too.
 */

import type { FlowDiagram, FlowKeep, FlowNode } from "./flow-parse.js";
import type { Box } from "./flow-layout.js";

export type Prop = "x" | "y" | "w" | "h";

/** One thing a rule sets: `id`'s `prop`, from `from`'s. */
export interface Tie {
  id: string;
  from: string;
  prop: Prop;
}

/** The gap `left-of` and `above` keep at least, when the line gives none. */
export const MIN_GAP = 40;
/** How many times the rules are applied: enough for a chain of rules to settle, and never more. */
export const PASSES = 4;

/** What rule `k` sets on each thing it moves, in the order it is applied. */
export function ties(k: FlowKeep): Tie[] {
  const [first = "", ...rest] = k.ids;
  const out: Tie[] = [];
  const prev = (i: number) => k.ids[i] ?? first;
  switch (k.rule) {
    case "in-a-row":
    case "in-a-column": {
      const [line, along]: [Prop, Prop] = k.rule === "in-a-row" ? ["y", "x"] : ["x", "y"];
      rest.forEach((id, i) => {
        out.push({ id, from: first, prop: line });
        if (k.gap !== undefined) out.push({ id, from: prev(i), prop: along });
      });
      break;
    }
    case "left-of":
    case "above":
      for (const id of rest) out.push({ id, from: first, prop: k.rule === "left-of" ? "x" : "y" });
      break;
    case "centred-on":
      for (const id of rest) out.push({ id, from: first, prop: "x" }, { id, from: first, prop: "y" });
      break;
    case "same-size":
      for (const id of rest) out.push({ id, from: first, prop: "w" }, { id, from: first, prop: "h" });
      break;
    case "same-width":
    case "same-height":
      for (const id of rest) out.push({ id, from: first, prop: k.rule === "same-width" ? "w" : "h" });
      break;
    case "inside":
      // Held by being in the group (the parser makes it a member): nothing to set here.
      break;
  }
  return out;
}

const WHAT: Record<Prop, string> = { x: "across", y: "up and down", w: "in width", h: "in height" };

/**
 * The rules of `d` that can be kept, in order. A rule is turned away, with a problem on its
 * line, when it names something that is not there, names a thing twice, sizes a group, or
 * pulls against an earlier rule: both set the same thing, or each follows the other.
 */
export function checkKeeps(d: FlowDiagram, err: (line: number, message: string) => void): FlowKeep[] {
  const nodes = new Set(d.nodes.map((n) => n.id));
  const groups = new Set(d.groups.map((g) => g.id));
  const setter = new Map<string, { k: FlowKeep; from: string }>();
  const ok: FlowKeep[] = [];
  for (const k of d.keeps) {
    const missing = k.ids.find((id) => !nodes.has(id) && !groups.has(id));
    if (missing) {
      err(k.line, `keep names "${missing}", which is not a box, a group or a placement here`);
      continue;
    }
    const twice = k.ids.find((id, i) => k.ids.indexOf(id) !== i);
    if (twice) {
      err(k.line, `keep names "${twice}" twice`);
      continue;
    }
    const group = k.rule.startsWith("same-") ? k.ids.find((id) => !nodes.has(id)) : undefined;
    if (group) {
      err(k.line, `${k.rule} works on boxes, and "${group}" is a group`);
      continue;
    }
    const ts = ties(k);
    const clash = ts.map((t) => ({ t, by: setter.get(`${t.id}|${t.prop}`) })).find((c) => c.by);
    if (clash?.by) {
      err(k.line, `this rule and the one on line ${clash.by.k.line} both set where "${clash.t.id}" goes ${WHAT[clash.t.prop]}: keep one of them`);
      continue;
    }
    // Following the anchors back through the rules so far: one that leads to the follower is a loop.
    const loop = ts
      .map((t) => {
        let cur = t.from;
        for (let guard = 0; guard < 200; guard++) {
          const by = setter.get(`${cur}|${t.prop}`);
          if (!by) return null;
          if (by.from === t.id) return { t, k: by.k };
          cur = by.from;
        }
        return null;
      })
      .find((x) => x);
    if (loop) {
      err(k.line, `this rule and the one on line ${loop.k.line} pull against each other: "${loop.t.id}" and "${loop.t.from}" would each follow the other. Keep one of them`);
      continue;
    }
    for (const t of ts) setter.set(`${t.id}|${t.prop}`, { k, from: t.from });
    ok.push(k);
  }
  return ok;
}

/** The nodes inside each group of `d`, however deep. */
function nodesInside(d: FlowDiagram): Map<string, string[]> {
  const parentOf = new Map(d.groups.map((g) => [g.id, g.parent]));
  const inside = new Map<string, string[]>();
  for (const n of d.nodes) {
    for (let p = n.parent, guard = 0; p && guard < 50; p = parentOf.get(p), guard++) inside.set(p, [...(inside.get(p) ?? []), n.id]);
  }
  return inside;
}

/**
 * The nodes that move with `ids` (node ids) because a rule ties them where they are: every
 * node of a rule that places things (not one that only sizes them) holding one of them, and so
 * on along the rules. A group in a rule stands for the nodes inside it.
 */
export function tiedTo(d: FlowDiagram, ids: readonly string[]): string[] {
  const inside = nodesInside(d);
  const nodesOf = (id: string) => inside.get(id) ?? [id];
  // (A thing kept inside a group moves inside it alone: the group does not go with it.)
  const rules = d.keeps.filter((k) => !k.rule.startsWith("same-") && k.rule !== "inside").map((k) => k.ids.flatMap(nodesOf));
  const out = new Set(ids);
  for (let grew = true, guard = 0; grew && guard < 50; guard++) {
    grew = false;
    for (const members of rules) {
      if (!members.some((id) => out.has(id))) continue;
      for (const id of members) if (!out.has(id)) grew = !!out.add(id);
    }
  }
  return [...out].filter((id) => !ids.includes(id));
}

/**
 * A thin guide that shows rule `k` on the drawing, as a path: the line a row or a column sits
 * on, the gap kept beside or below, a cross where middles meet, or a dashed outline round each
 * box of the same size. Empty when a box is not drawn.
 */
export function guidePath(k: FlowKeep, boxOf: (id: string) => Box | undefined): string {
  const bs = k.ids.map(boxOf);
  if (bs.some((b) => !b)) return "";
  const boxes = bs as Box[];
  const [a, b] = boxes as [Box, Box];
  const r = (v: number) => Math.round(v * 10) / 10;
  const cx = (q: Box) => q.x + q.w / 2;
  const cy = (q: Box) => q.y + q.h / 2;
  switch (k.rule) {
    case "in-a-row":
      return `M${r(Math.min(...boxes.map((q) => q.x)) - 10)},${r(cy(a))}H${r(Math.max(...boxes.map((q) => q.x + q.w)) + 10)}`;
    case "in-a-column":
      return `M${r(cx(a))},${r(Math.min(...boxes.map((q) => q.y)) - 10)}V${r(Math.max(...boxes.map((q) => q.y + q.h)) + 10)}`;
    case "left-of":
      return `M${r(a.x + a.w)},${r(cy(a))}H${r(b.x)}M${r(a.x + a.w)},${r(cy(a) - 6)}v12M${r(b.x)},${r(cy(a) - 6)}v12`;
    case "above":
      return `M${r(cx(a))},${r(a.y + a.h)}V${r(b.y)}M${r(cx(a) - 6)},${r(a.y + a.h)}h12M${r(cx(a) - 6)},${r(b.y)}h12`;
    case "centred-on":
      return `M${r(cx(a) - 14)},${r(cy(a))}h28M${r(cx(a))},${r(cy(a) - 14)}v28`;
    default:
      return boxes.map((q) => `M${r(q.x - 3)},${r(q.y - 3)}h${r(q.w + 6)}v${r(q.h + 6)}h${r(-q.w - 6)}Z`).join("");
  }
}

/** How a rule reads in the editor's strip: "a, b and c in a row". */
export function keepWords(k: FlowKeep, name: (id: string) => string = (id) => id): string {
  const n = k.ids.map(name);
  const list = n.length <= 2 ? n.join(" and ") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
  const gap = k.gap !== undefined ? `, ${k.gap} apart` : "";
  switch (k.rule) {
    case "in-a-row":
      return `${list} in a row${gap}`;
    case "in-a-column":
      return `${list} in a column${gap}`;
    case "left-of":
      // Said the way it was written: `b right-of a`, `a beside b`.
      if (k.as === "right-of") return `${n[1]} right of ${n[0]}${gap}`;
      if (k.as === "beside") return `${n[1]} beside ${n[0]}${gap}`;
      return `${n[0]} left of ${n[1]}${gap}`;
    case "above":
      if (k.as === "below") return `${n[1]} below ${n[0]}${gap}`;
      return `${n[0]} above ${n[1]}${gap}`;
    case "centred-on":
      return `${n[1]} centred on ${n[0]}`;
    case "inside":
      return `${n[1]} inside ${n[0]}`;
    case "same-size":
      return `${list} the same size`;
    case "same-width":
      return `${list} the same width`;
    case "same-height":
      return `${list} the same height`;
  }
}

/** The space a group keeps round what is in it (the layout's). */
export interface Pads {
  side: number;
  top: number;
  bottom: number;
}

/**
 * Holds the boxes of `nodes` (top-left corners and sizes, changed in place) to the rules of
 * `d`, in `PASSES` passes. A group's box is what is inside it, with `pads` round it; moving it
 * moves all of that. Returns true when anything moved or changed size.
 */
export function applyKeeps(d: FlowDiagram, nodes: Map<string, Box>, pads: Pads): boolean {
  if (!d.keeps.length) return false;
  const groupIds = new Set(d.groups.map((g) => g.id));
  const inside = nodesInside(d);
  const boxOf = (id: string): Box | null => {
    if (!groupIds.has(id)) return nodes.get(id) ?? null;
    const bs = (inside.get(id) ?? []).map((n) => nodes.get(n)).filter((b): b is Box => !!b);
    if (!bs.length) return null;
    const x = Math.min(...bs.map((b) => b.x));
    const y = Math.min(...bs.map((b) => b.y));
    const x2 = Math.max(...bs.map((b) => b.x + b.w));
    const y2 = Math.max(...bs.map((b) => b.y + b.h));
    return { x: x - pads.side, y: y - pads.top, w: x2 - x + pads.side * 2, h: y2 - y + pads.top + pads.bottom };
  };
  let changed = false;
  const shift = (id: string, dx: number, dy: number): void => {
    const ddx = Math.round(dx);
    const ddy = Math.round(dy);
    if (!ddx && !ddy) return;
    changed = true;
    for (const n of groupIds.has(id) ? (inside.get(id) ?? []) : [id]) {
      const b = nodes.get(n);
      if (b) nodes.set(n, { ...b, x: b.x + ddx, y: b.y + ddy });
    }
  };
  // The boxes the layout placed where the text says (a node's `at`, a placement's `at`), and
  // how far they reach before the rules: a repeat's copies all start at its `at` (D256).
  const placedUses = new Set(d.groups.filter((g) => g.use && g.x !== undefined).map((g) => g.id));
  const fixed = (n: FlowNode) => (n.x !== undefined && n.y !== undefined) || (n.inside !== undefined && placedUses.has(n.inside));
  const repeated = d.keeps.some((k) => k.made);
  const reach = (ids: readonly string[]): { x2: number; y2: number } | null => {
    const bs = ids.map((id) => nodes.get(id)).filter((b): b is Box => !!b);
    return bs.length ? { x2: Math.max(...bs.map((b) => b.x + b.w)), y2: Math.max(...bs.map((b) => b.y + b.h)) } : null;
  };
  const fixedIds = repeated ? d.nodes.filter(fixed).map((n) => n.id) : [];
  const reachBefore = repeated ? reach(fixedIds) : null;
  const all = d.keeps.flatMap((k) => ties(k).map((t) => ({ t, k })));
  // Sizes first: a box's middle depends on them.
  all.sort((a, b) => Number(b.t.prop === "w" || b.t.prop === "h") - Number(a.t.prop === "w" || a.t.prop === "h"));
  for (let pass = 0; pass < PASSES; pass++) {
    for (const { t, k } of all) {
      const a = boxOf(t.from);
      const b = boxOf(t.id);
      if (!a || !b) continue;
      if (t.prop === "w" || t.prop === "h") {
        const nb = nodes.get(t.id);
        if (!nb || nb[t.prop] === a[t.prop]) continue;
        nodes.set(t.id, { ...nb, [t.prop]: a[t.prop] });
        changed = true;
        continue;
      }
      const x = t.prop === "x";
      const [pos, size] = x ? (["x", "w"] as const) : (["y", "h"] as const);
      const along = k.rule === "left-of" || k.rule === "above" || (k.rule === "in-a-row" && x) || (k.rule === "in-a-column" && !x);
      let want: number;
      if (along) {
        // Along: after the one before it, `gap` away (at least MIN_GAP for left-of and above without one).
        const after = a[pos] + a[size] + (k.gap ?? MIN_GAP);
        want = k.gap === undefined ? Math.max(b[pos], after) : after;
      } else {
        // Across, or centred: the middles meet.
        want = a[pos] + a[size] / 2 - b[size] / 2;
      }
      shift(t.id, x ? want - b.x : 0, x ? 0 : want - b.y);
    }
  }
  // The layout put the boxes it placed itself after the placed ones: where a repeat's copies
  // now reach further that way, those move on as far, so none is drawn under a copy. A box a
  // rule holds stays where its rule put it.
  const reachAfter = repeated ? reach(fixedIds) : null;
  if (reachBefore && reachAfter) {
    const down = d.direction === "TB" || d.direction === "BT";
    const grow = Math.round(down ? reachAfter.y2 - reachBefore.y2 : reachAfter.x2 - reachBefore.x2);
    if (grow > 0) {
      const ruled = new Set(d.keeps.flatMap((k) => k.ids.flatMap((id) => (groupIds.has(id) ? (inside.get(id) ?? []) : [id]))));
      for (const n of d.nodes) {
        const b = nodes.get(n.id);
        if (!b || fixed(n) || ruled.has(n.id)) continue;
        nodes.set(n.id, down ? { ...b, y: b.y + grow } : { ...b, x: b.x + grow });
        changed = true;
      }
    }
  }
  return changed;
}
