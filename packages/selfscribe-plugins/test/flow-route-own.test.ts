// @vitest-environment happy-dom
// Links round shapes that have their words under them, and links that run back against the flow.

import { describe, expect, it } from "vitest";
import { parseFlow } from "../src/client/flow-parse.js";
import { layoutFlow, underText, type Box, type Pt } from "../src/client/flow-layout.js";
import { routeFlow } from "../src/client/flow-route.js";

const loop = [
  "set direction=LR",
  'type valve draw="M4 10 L96 90 L96 10 L4 90 Z" size 54x38',
  'type fan draw="M50 50 L50 0 A50 50 0 0 1 100 50 Z" size 58x58',
  'type tank draw="M6 14 L94 14 L94 86 L6 86 Z" size 72x84',
  'type bell icon="🔔" size 44x44',
  'node tank "Reservoir" :tank',
  'node inlet "Inlet valve" :valve',
  'node pump "Pump"',
  'node fan1 "Fan 1" :fan',
  'node fan2 "Fan 2" :fan',
  'node alarm "Alarm" :bell',
  "tank -> inlet -> pump",
  "pump -> fan1",
  "pump -> fan2",
  "fan1 -> tank",
  "fan2 -> tank",
].join("\n");

const d = parseFlow(loop).diagram;
const lay = layoutFlow(d);
const routes = routeFlow(d, lay);
const of = (from: string, to: string) => routes.find((r) => r.link.from === from && r.link.to === to)?.pts ?? [];
const box = (id: string) => lay.nodes.get(id) as Box;
/** A node's shape and the words under it, as one box. */
const whole = (id: string): Box => {
  const b = box(id);
  const n = d.nodes.find((x) => x.id === id);
  return n?.labelBelow ? { ...b, h: b.h + 4 + underText(n, b.w).h } : b;
};
const crosses = (a: Pt, b: Pt, r: Box) => Math.max(a.x, b.x) > r.x + 0.5 && Math.min(a.x, b.x) < r.x + r.w - 0.5 && Math.max(a.y, b.y) > r.y + 0.5 && Math.min(a.y, b.y) < r.y + r.h - 0.5;

describe("links and shapes with their words under them", () => {
  it("leaves room for the words: nothing is laid out on them", () => {
    const ids = [...lay.nodes.keys()];
    for (const a of ids) for (const b of ids) if (a < b) expect(crosses({ x: whole(a).x, y: whole(a).y }, { x: whole(a).x + whole(a).w, y: whole(a).y + whole(a).h }, whole(b)), `${a} on ${b}`).toBe(false);
    // Across the flow the shapes stay level with their neighbours.
    expect(box("inlet").y + box("inlet").h / 2).toBeCloseTo(box("pump").y + box("pump").h / 2, 0);
  });

  it("takes no link through a shape or its words, its own included", () => {
    for (const r of routes) {
      for (const id of lay.nodes.keys()) {
        for (let i = 0; i + 1 < r.pts.length; i++) expect(crosses(r.pts[i] as Pt, r.pts[i + 1] as Pt, whole(id)), `${r.link.from}->${r.link.to} through ${id}`).toBe(false);
      }
    }
  });

  it("meets a shape from below under its words", () => {
    const back = of("fan2", "tank");
    const end = back[back.length - 1] as Pt;
    expect(end.y).toBeGreaterThan(whole("tank").y + whole("tank").h);
    expect((back[0] as Pt).y).toBeGreaterThan(whole("fan2").y + whole("fan2").h);
  });
});

describe("links against the flow", () => {
  it("leave and arrive across the flow, not from the side the forward links use", () => {
    for (const from of ["fan1", "fan2"]) {
      const p = of(from, "tank");
      expect((p[0] as Pt).x, from).toBe((p[1] as Pt).x);
      expect((p[p.length - 1] as Pt).x, from).toBe((p[p.length - 2] as Pt).x);
    }
    // The forward links still come in from behind, level.
    const fwd = of("pump", "fan1");
    expect((fwd[fwd.length - 1] as Pt).x).toBeCloseTo(box("fan1").x, 0);
  });

  it("never double back into a box, and run 20 or more before an arrowhead", () => {
    for (const r of routes) {
      const p = r.pts;
      for (let i = 0; i + 2 < p.length; i++) {
        const [a, b, c] = [p[i] as Pt, p[i + 1] as Pt, p[i + 2] as Pt];
        expect((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y), `${r.link.from}->${r.link.to} turns back`).toBeGreaterThanOrEqual(0);
      }
      if (p.length > 2) expect(Math.hypot((p[p.length - 1] as Pt).x - (p[p.length - 2] as Pt).x, (p[p.length - 1] as Pt).y - (p[p.length - 2] as Pt).y)).toBeGreaterThanOrEqual(20);
    }
  });

  it("do not run along another link", () => {
    const segs = routes.flatMap((r) => r.pts.slice(1).map((b, i) => ({ id: r.link.id, a: r.pts[i] as Pt, b })));
    for (const s of segs) {
      for (const t of segs) {
        if (s.id >= t.id) continue;
        const v = Math.abs(s.a.x - s.b.x) < 0.5 && Math.abs(t.a.x - t.b.x) < 0.5 && Math.abs(s.a.x - t.a.x) < 4;
        const over = v ? Math.min(Math.max(s.a.y, s.b.y), Math.max(t.a.y, t.b.y)) - Math.max(Math.min(s.a.y, s.b.y), Math.min(t.a.y, t.b.y)) : 0;
        expect(over, `${s.id} along ${t.id}`).toBeLessThan(4);
      }
    }
  });
});
