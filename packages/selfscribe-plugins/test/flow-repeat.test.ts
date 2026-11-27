// One drawn part placed many times, and the rules that keep things in order (D256): the sums,
// the repeat line, what it makes, how it is laid out, the new keep rules and the edits.

import { describe, expect, it } from "vitest";
import { parseFlow } from "../src/client/flow-parse.js";
import { layoutFlow, type Box } from "../src/client/flow-layout.js";
import { routeFlow } from "../src/client/flow-route.js";
import { fillValue, sum } from "../src/client/flow-repeat.js";
import { keepWords } from "../src/client/flow-constrain.js";
import * as E from "../src/client/flow-edit.js";

const CELL = 'block cell "Cell {i}" n=1 {\n  node a "A {n}"\n}';
const read = (body: string) => parseFlow(`${CELL}\n${body}`);
const vars = (o: Record<string, string>) => (k: string) => o[k];

describe("sums in a repeat's values", () => {
  it("works out numbers, names, + - * / and brackets", () => {
    const v = vars({ i: "3", row: "2", col: "1", size: "40" });
    expect(sum("i*2", v)).toBe(6);
    expect(sum("row+1", v)).toBe(3);
    expect(sum("(i + 1) * size", v)).toBe(160);
    expect(sum("-i + 10 / 4", v)).toBe(-0.5);
  });

  it("says in plain words what is wrong", () => {
    const v = vars({ i: "3", n: "big" });
    expect(sum("i^2", v)).toBe("“{i^2}” has “^”: a sum here is numbers, i, row, col and the block's values, with + - * / and brackets");
    expect(sum("k*2", v)).toBe("“{k*2}” uses “k”, which is not i, row, col or a value given to the block");
    expect(sum("n*2", v)).toBe("“{n*2}”: n is “big”, which is not a number");
    expect(sum("i/0", v)).toBe("“{i/0}” does not come to a number (a division by nothing?)");
    expect(sum("i*", v)).toBe("“{i*}” is not a whole sum: something is missing at its end");
    expect(sum("(i", v)).toBe("“{(i}” opens a bracket it does not close");
  });

  it("fills a value: a name gives its text, a sum its number", () => {
    const problems: string[] = [];
    const v = vars({ i: "7", row: "2", col: "3", kind: "pump" });
    expect(fillValue("Cell {row}-{col}, {kind} {i*10}", v, (m) => problems.push(m))).toBe("Cell 2-3, pump 70");
    expect(fillValue("{i/2}", v, (m) => problems.push(m))).toBe("3.5");
    expect(problems).toEqual([]);
    expect(fillValue("{nope}", v, (m) => problems.push(m))).toBe("{nope}");
    expect(problems).toHaveLength(1);
  });
});

describe("the repeat line", () => {
  it("places a grid of copies, named across then down, each with its own values", () => {
    const { diagram: d, errors } = read("repeat cell as c 4x3 at 10,20 gap 20,30 n={i*2}");
    expect(errors).toEqual([]);
    const copies = d.uses.filter((u) => u.rep);
    expect(copies.map((u) => u.id)).toEqual(["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10", "c11", "c12"]);
    expect(copies[6]?.rep).toEqual({ prefix: "c", i: 7, row: 2, col: 3 });
    // The block's own {i} and the line's {i*2}.
    expect(d.groups.find((g) => g.id === "c7")?.text).toBe("Cell 7");
    expect(d.nodes.find((n) => n.id === "c7.a")?.text).toBe("A 14");
    expect(d.repeats?.[0]).toMatchObject({ block: "cell", prefix: "c", cols: 4, rows: 3, way: "grid", x: 10, y: 20, gapX: 20, gapY: 30 });
    // Kept in order by rules of its own: each row a row, the first of each a column.
    expect(d.keeps.map((k) => [k.rule, k.ids.join(" "), k.gap, k.made])).toEqual([
      ["in-a-row", "c1 c2 c3 c4", 20, true],
      ["in-a-row", "c5 c6 c7 c8", 20, true],
      ["in-a-row", "c9 c10 c11 c12", 20, true],
      ["in-a-column", "c1 c5 c9", 30, true],
    ]);
  });

  it("gives a placement on its own line number 1, row 1, column 1", () => {
    const { diagram: d, errors } = read("use cell as one");
    expect(errors).toEqual([]);
    expect(d.groups.find((g) => g.id === "one")?.text).toBe("Cell 1");
  });

  it("reads a row (5, or 5 across) and a column (5 down)", () => {
    expect(read("repeat cell as c 5").diagram.repeats?.[0]).toMatchObject({ cols: 5, rows: 1, way: "across" });
    expect(read("repeat cell as c 5 across").diagram.repeats?.[0]).toMatchObject({ cols: 5, rows: 1 });
    const down = read("repeat cell as r 3 down gap=12").diagram;
    expect(down.repeats?.[0]).toMatchObject({ cols: 1, rows: 3, gapY: 12 });
    expect(down.keeps.map((k) => [k.rule, k.ids.join(" ")])).toEqual([["in-a-column", "r1 r2 r3"]]);
  });

  it("joins each to the next, or writes the links it is given, and the copies can be linked to", () => {
    const row = read("repeat cell as c 3 joined").diagram;
    expect(row.links.map((L) => `${L.from}>${L.to}`)).toEqual(["c1>c2", "c2>c3"]);
    const ladder = read('repeat cell as c 2x2 joined join="{this}.a -> {below}.a dash=dashed"\nnode tank "Tank"\ntank -> c3\nc4.a -> tank');
    expect(ladder.errors).toEqual([]);
    expect(ladder.diagram.links.map((L) => `${L.from}>${L.to}${L.dash === "dashed" ? " dashed" : ""}`)).toEqual(["c1>c2", "c3>c4", "c1.a>c3.a dashed", "c2.a>c4.a dashed", "tank>c3", "c4.a>tank"]);
  });

  it("joins a grid row by row, or all through it with joined all", () => {
    const rows = read("repeat cell as c 2x2 joined").diagram;
    expect(rows.repeats?.[0]?.joined).toBe("rows");
    expect(rows.links.filter((L) => !L.inside).map((L) => `${L.from}>${L.to}`)).toEqual(["c1>c2", "c3>c4"]);
    const all = read("repeat cell as c 2x2 joined all gap 30").diagram;
    expect(all.repeats?.[0]).toMatchObject({ joined: "all", gapX: 30 });
    expect(all.links.filter((L) => !L.inside).map((L) => `${L.from}>${L.to}`)).toEqual(["c1>c2", "c2>c3", "c3>c4"]);
    // The end of a row goes on from its bottom to the top of the next row's start: back between the rows.
    expect(all.links.find((L) => L.from === "c2" && L.to === "c3")).toMatchObject({ fromPort: "s", toPort: "n" });
    // {after} is the next by number in a link of your own.
    const after = read('repeat cell as c 3 join="{this}.a -> {after}.a"').diagram;
    expect(after.links.filter((L) => !L.inside).map((L) => `${L.from}>${L.to}`)).toEqual(["c1.a>c2.a", "c2.a>c3.a"]);
    // Written back as it was.
    const text = `${CELL}\nrepeat cell as c 2x2 at 0,0 gap 20 joined all`;
    expect(E.setRepeat(text, 4, { cols: 3 }).split("\n")[3]).toBe("repeat cell as c 3x2 at 0,0 gap 20 joined all");
  });

  it("says in plain words what is wrong, once on its line", () => {
    const big = read("repeat cell as c 30x20");
    expect(big.errors).toEqual([{ line: 4, message: "this repeat would make 600 copies, and one line makes at most 500: make fewer, or write a second line" }]);
    expect(big.diagram.uses).toEqual([]);
    expect(read("repeat cell as c 4x3 down").errors[0]?.message).toBe("4x3 says across and down already: across or down goes with one number, like 5 across");
    expect(read("repeat cell as c many").errors[0]?.message).toBe('"many" is not how many: write a number (5 across, 5 down), or across x down (4x3)');
    expect(read("repeat cell c 3").errors[0]?.message).toMatch(/^a repeat line reads: repeat cell as c 5 across/);
    // A sum that cannot be worked out is said once, not for every copy.
    const sums = read("repeat cell as c 4 n={i^2}");
    expect(sums.errors).toEqual([{ line: 4, message: "“{i^2}” has “^”: a sum here is numbers, i, row, col and the block's values, with + - * / and brackets" }]);
    expect(read("repeat pump as c 3").errors).toEqual([{ line: 4, message: 'no block called "pump": the blocks here are cell' }]);
    expect(read('repeat cell as c 3 join="{this} {next}"').errors[0]?.message).toBe('join= is a link, like join="{this} -> {next}": "{this} {next}" has no arrow');
    expect(read("node c2\nrepeat cell as c 3").errors[0]?.message).toBe('"c2" is already used');
  });
});

describe("a repeat laid out", () => {
  const box = (lay: ReturnType<typeof layoutFlow>, id: string) => lay.groups.get(id) as Box;

  it("puts the copies side by side, gap apart, and the rows under one another", () => {
    const { diagram: d } = read("repeat cell as c 3x2 at 0,0 gap 20,30");
    const lay = layoutFlow(d);
    const [c1, c2, c3, c4] = ["c1", "c2", "c3", "c4"].map((id) => box(lay, id));
    expect(Math.round((c2?.x ?? 0) - ((c1?.x ?? 0) + (c1?.w ?? 0)))).toBe(20);
    expect(Math.round((c3?.x ?? 0) - ((c2?.x ?? 0) + (c2?.w ?? 0)))).toBe(20);
    expect(Math.round((c2?.y ?? 0) + (c2?.h ?? 0) / 2)).toBe(Math.round((c1?.y ?? 0) + (c1?.h ?? 0) / 2));
    expect(Math.round((c4?.y ?? 0) - ((c1?.y ?? 0) + (c1?.h ?? 0)))).toBe(30);
    expect(Math.round(c4?.x ?? 0)).toBe(Math.round(c1?.x ?? 0));
  });

  it("links things side by side, under 40 apart, with one straight line across the gap", () => {
    for (const [text, gap] of [
      ["repeat cell as c 2 at 0,0 gap 30\nc1 -> c2", 30],
      [`node x "X" at 0,0\nnode y "Y" at 0,0\nkeep x y in-a-row gap=20\nx -> y`, 20],
    ] as const) {
      const d = read(text).diagram;
      const g = routeFlow(d, layoutFlow(d)).find((x) => !x.link.inside);
      expect(g?.pts).toHaveLength(2);
      expect(g?.pts[0]?.y).toBe(g?.pts[1]?.y);
      expect(Math.round((g?.pts[1]?.x ?? 0) - (g?.pts[0]?.x ?? 0))).toBe(gap);
    }
  });

  it("joins the copies of a grid each with one straight line, with no loop (the app's case, D256)", () => {
    // The e2e case's diagram: a lamp in each of six bays, a battery under them.
    const d = parseFlow('block cell "Bay {i}" {\n  node lamp "Lamp {row}-{col}" :lamp\n}\nnode power "Power" :battery at 0,200\nrepeat cell as c 3x2 at 0,0 gap 20 joined\npower -> c1.lamp').diagram;
    const joined = routeFlow(d, layoutFlow(d)).filter((g) => !g.link.inside && g.link.from.startsWith("c") && !g.link.from.includes("."));
    expect(joined.map((g) => `${g.link.from}>${g.link.to}`)).toEqual(["c1>c2", "c2>c3", "c4>c5", "c5>c6"]);
    for (const g of joined) {
      expect(g.pts).toHaveLength(2);
      expect(g.pts[0]?.y).toBe(g.pts[1]?.y);
      expect(g.cramped).toBeUndefined();
    }
  });

  it("joins the end of each row to the start of the next with one plain Z, between the rows", () => {
    const d = parseFlow('block cell "Bay {i}" {\n  node lamp "Lamp {row}-{col}" :lamp\n}\nrepeat cell as c 3x2 at 0,0 gap 20 joined all').diagram;
    const lay = layoutFlow(d);
    const turn = routeFlow(d, lay).find((g) => g.link.from === "c3" && g.link.to === "c4");
    const [c3, c4] = [lay.groups.get("c3") as Box, lay.groups.get("c4") as Box];
    // Down out of the end of the first row, across once, down into the start of the next: it
    // had a kink where the two ends' first steps overshot each other.
    expect(turn?.pts).toHaveLength(4);
    const [a, b, c, e] = turn?.pts ?? [];
    expect(a?.y).toBe(c3.y + c3.h);
    expect(e?.y).toBe(c4.y);
    expect(b?.y).toBe(c?.y);
    expect((b?.y ?? 0) > c3.y + c3.h && (b?.y ?? 0) < c4.y).toBe(true);
  });

  it("puts what the layout places itself after the copies, never under them", () => {
    for (const dir of ["TB", "LR"]) {
      const { diagram: d } = read(`set direction=${dir}\nrepeat cell as c 4 at 0,0 gap 20\nnode free "Free"\nnode more "More"\nfree -> more`);
      const lay = layoutFlow(d);
      const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      for (const id of ["free", "more"]) for (const c of ["c1", "c2", "c3", "c4"]) expect(hit(lay.nodes.get(id) as Box, box(lay, c))).toBe(false);
    }
  });
});

describe("keep rules, written either way round (D256)", () => {
  it("reads right-of, below and beside as left-of and above, with the one that stays first", () => {
    const { diagram: d, errors } = parseFlow('node a "A"\nnode b "B"\nnode c "C"\nkeep b right-of a gap=30\nkeep c below a\nkeep a beside c gap=10');
    expect(errors).toEqual([]);
    expect(d.keeps.map((k) => [k.rule, k.ids.join(" "), k.as, k.gap])).toEqual([
      ["left-of", "a b", "right-of", 30],
      ["above", "a c", "below", undefined],
      ["left-of", "a c", "beside", 10],
    ]);
    expect(d.keeps.map((k) => keepWords(k))).toEqual(["b right of a, 30 apart", "c below a", "c beside a, 10 apart"]);
    const lay = layoutFlow(d);
    const a = lay.nodes.get("a") as Box;
    const b = lay.nodes.get("b") as Box;
    expect(Math.round(b.x - (a.x + a.w))).toBe(30);
  });

  it("keeps a thing inside a group: the group is drawn round it", () => {
    const { diagram: d, errors } = parseFlow('group g "G" { a }\nnode a "A"\nnode b "B"\nkeep b inside g');
    expect(errors).toEqual([]);
    expect(d.nodes.find((n) => n.id === "b")?.parent).toBe("g");
    expect(keepWords(d.keeps[0]!)).toBe("b inside g");
    const lay = layoutFlow(d);
    const g = lay.groups.get("g") as Box;
    const b = lay.nodes.get("b") as Box;
    expect(b.x >= g.x && b.y >= g.y && b.x + b.w <= g.x + g.w && b.y + b.h <= g.y + g.h).toBe(true);
  });

  it("says what is wrong with an inside rule", () => {
    expect(parseFlow("node a\nkeep a inside g").errors[0]?.message).toBe('keep … inside g: there is no group or placement called "g"');
    expect(parseFlow('group g "G" { a }\ngroup h "H" { b }\nnode a\nnode b\nkeep b inside g').errors[0]?.message).toBe('"b" is in group "h" already, so it cannot be kept inside "g" too');
    expect(parseFlow('group g "G" { a }\nnode a\nnode b\nkeep b inside g gap=4').errors[0]?.message).toBe("gap= goes with in-a-row, in-a-column, left-of, right-of, beside, above and below, not inside");
  });

  it("lets the earlier line win, and says so on the later one", () => {
    const both = parseFlow('node a\nnode b\nkeep a b in-a-row gap=10\nkeep b right-of a gap=30');
    expect(both.errors).toEqual([{ line: 4, message: 'this rule and the one on line 3 both set where "b" goes across: keep one of them' }]);
    expect(both.diagram.keeps).toHaveLength(1);
    // A repeat's own rules count from its line.
    const rep = read("repeat cell as c 3 gap 20\nkeep c1 c2 in-a-row gap=50");
    expect(rep.errors).toEqual([{ line: 5, message: 'this rule and the one on line 4 both set where "c2" goes up and down: keep one of them' }]);
  });
});

describe("the flow examples (once in the guide's plugins page)", () => {
  it("Draw one, place many: reads, makes twelve, joins each row", () => {
    const { diagram: d, errors } = parseFlow('block bay "Bay {i}" {\n  node light "Light {row}-{col}"\n}\nnode power "Power" :battery\nrepeat bay as b 4x3 at 0,0 gap 40 joined\npower -> b1.light');
    expect(errors).toEqual([]);
    expect(d.uses.filter((u) => u.rep)).toHaveLength(12);
    expect(d.nodes.find((n) => n.id === "b7.light")?.text).toBe("Light 2-3");
    expect(d.links.filter((L) => !L.inside)).toHaveLength(10);
  });

  it("keeps joined copies at least 40 apart, room for their arrows", () => {
    const joined = read("repeat cell as c 2x2 gap 20 joined").diagram;
    expect(joined.keeps.map((k) => k.gap)).toEqual([40, 40, 40]);
    expect(joined.repeats?.[0]?.gapX).toBe(20);
    expect(read("repeat cell as c 2x2 gap 20").diagram.keeps.map((k) => k.gap)).toEqual([20, 20, 20]);
  });

  it("Keep things in order: reads, and keeps the note inside the group", () => {
    const { diagram: d, errors } = parseFlow('group pumps "Pumps" { p }\nnode p "Pump" at 0,0\nnode tank "Tank" at 0,0\nnode gauge "Gauge"\nnode note "Check daily" :note\nkeep tank right-of p gap=40\nkeep gauge below tank gap=20\nkeep note inside pumps');
    expect(errors).toEqual([]);
    expect(d.nodes.find((n) => n.id === "note")?.parent).toBe("pumps");
    const lay = layoutFlow(d);
    const p = lay.nodes.get("p") as Box;
    const tank = lay.nodes.get("tank") as Box;
    const gauge = lay.nodes.get("gauge") as Box;
    expect(Math.round(tank.x - (p.x + p.w))).toBe(40);
    expect(Math.round(gauge.y - (tank.y + tank.h))).toBe(20);
  });
});

describe("editing a repeat", () => {
  it("moves the whole repeat by its first copy: the line's at changes, nothing else", () => {
    const text = `${CELL}\nrepeat cell as c 3 at 0,0 gap 20\nnode tank "Tank" at 0,200`;
    const d = parseFlow(text).diagram;
    const lay = layoutFlow(d);
    const pins = new Map<string, { x: number; y: number }>();
    for (const [id, b] of lay.nodes) pins.set(id, { x: Math.round(b.x - lay.nodes.get("c1.a")!.x + 100), y: Math.round(b.y - lay.nodes.get("c1.a")!.y + 40) });
    const moved = E.moveNodes(text, pins);
    expect(moved.split("\n")[3]).toBe("repeat cell as c 3 at 100,40 gap 20");
    expect(moved.split("\n").filter((l) => l.startsWith("repeat"))).toHaveLength(1);
  });

  it("changes how many and the gaps on its line, and keeps its values and links", () => {
    const text = `${CELL}\nrepeat cell as c 4x3 at 0,0 gap 20 n={i*2} joined // the cells`;
    expect(E.setRepeat(text, 4, { cols: 6 }).split("\n")[3]).toBe("repeat cell as c 6x3 at 0,0 gap 20 n={i*2} joined // the cells");
    expect(E.setRepeat(text, 4, { rows: 1, gapX: 35 }).split("\n")[3]).toBe("repeat cell as c 4 across at 0,0 gap 35,20 n={i*2} joined // the cells");
    expect(E.setRepeat(text, 4, { cols: 1 }).split("\n")[3]).toBe("repeat cell as c 3 down at 0,0 gap 20 n={i*2} joined // the cells");
    // Past the ceiling, or not a repeat line: nothing changes.
    expect(E.setRepeat(text, 4, { cols: 200 })).toBe(text);
    expect(E.setRepeat(text, 1, { cols: 2 })).toBe(text);
    // What it wrote reads back the same.
    expect(parseFlow(E.setRepeat(text, 4, { cols: 6 })).errors).toEqual([]);
  });

  it("renames the block on its repeat lines too", () => {
    const text = `${CELL}\nrepeat cell as c 3\nuse cell as one`;
    expect(E.renameBlock(text, "cell", "bay").split("\n").slice(3)).toEqual(["repeat bay as c 3", "use bay as one"]);
  });

  it("will not take away one copy: the count says how many", () => {
    const text = `${CELL}\nrepeat cell as c 3`;
    expect(E.removeUse(text, "c2")).toBe(text);
    expect(E.repeatOf(parseFlow(text).diagram, "c2")?.line).toBe(4);
  });

  it("turns a placement into a repeat, keeping what named it", () => {
    const text = `${CELL}\nuse cell as p1 at 10,10 n=2\nnode tank "Tank"\ntank -> p1.a`;
    const r = E.repeatUse(text, "p1", 3, 1, 30);
    expect(r.first).toBe("p1");
    expect(r.text.split("\n")[3]).toBe("repeat cell as p 3 across at 10,10 gap 30 n=2");
    expect(r.text.split("\n")[5]).toBe("tank -> p1.a");
    const named = E.repeatUse(`${CELL}\nuse cell as pump\nnode tank "Tank"\ntank -> pump.a\nkeep tank pump in-a-row\nstep "Fill": pump`, "pump", 2, 2);
    expect(named.first).toBe("pump1");
    expect(named.text.split("\n").slice(3)).toEqual(["repeat cell as pump 2x2 at 0,0 gap 20", 'node tank "Tank"', "tank -> pump1.a", "keep tank pump1 in-a-row", 'step "Fill": pump1']);
    expect(parseFlow(named.text).errors).toEqual([]);
  });

  it("takes a node out of a rule written the other way round", () => {
    expect(E.removeNode('node a\nnode b\nkeep b below a', "a")).toBe("node b");
    expect(E.addKeep('group g "G" { a }\nnode a\nnode b', ["g", "b"], "inside")).toBe('group g "G" { a }\nnode a\nnode b\nkeep b inside g');
  });
});
