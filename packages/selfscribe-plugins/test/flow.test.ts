// @vitest-environment happy-dom
// `flow`: the parser, the layout, the router and the drawing.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { movesFrom } from "../src/client/flow-interact.js";
import type { HydrateContext } from "selfscribe/client";
import { parseFlow, tokenize } from "../src/client/flow-parse.js";
import { layoutFlow, type Box } from "../src/client/flow-layout.js";
import { astar, routeFlow } from "../src/client/flow-route.js";
import { createFlowClient, liveWires, renderFlow } from "../src/client/flow.js";

const ctx: HydrateContext = { name: "x", root: document, warnOnce: () => undefined };
afterEach(() => {
  document.body.innerHTML = "";
});

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const ok = (text: string) => {
  const r = parseFlow(text);
  expect(r.errors).toEqual([]);
  return r.diagram;
};

describe("flow: parsing", () => {
  it("reads words, quoted text and key=value", () => {
    expect(tokenize('node a "A \\"b\\"\\nc" color=green // note')).toEqual([
      { t: "w", v: "node" },
      { t: "w", v: "a" },
      { t: "s", v: 'A "b"\nc' },
      { t: "kv", k: "color", v: "green" },
    ]);
    expect(tokenize("group g {a b}").map((t) => (t.t === "kv" ? "" : t.v))).toEqual(["group", "g", "{", "a", "b", "}"]);
  });

  it("reads nodes with text, shapes, aliases, types, positions and sizes", () => {
    const d = ok(['diagram "Shop"', "type svc shape=round color=teal", 'node api "API" :svc', 'node db "Orders" :database at 10,20 size 160x70', "node q shape=cloud color=#ff8800", "node plain"].join("\n"));
    expect(d.title).toBe("Shop");
    expect(d.nodes.map((n) => [n.id, n.text, n.shape, n.color])).toEqual([
      ["api", "API", "round", "teal"],
      ["db", "Orders", "cylinder", undefined],
      ["q", "q", "cloud", "#ff8800"],
      ["plain", "plain", "rect", undefined],
    ]);
    expect(d.nodes[1]).toMatchObject({ x: 10, y: 20, w: 160, h: 70 });
  });

  it("reads table rows from the indented lines under a table", () => {
    const d = ok('node users "users" :table\n  id | int PK\n  email | text\nnode x');
    expect(d.nodes[0]?.rows).toEqual(["id | int PK", "email | text"]);
    expect(d.nodes[1]?.id).toBe("x");
  });

  it("reads groups inline, as blocks, with in, nested, and lanes", () => {
    const d = ok(['group back "Backend" { api db }', "group outer {", "  node web", "  group inner {", "    node cdn", "  }", "}", "lane ops \"Ops\"", "node api in back", "node db", "node pager in ops"].join("\n"));
    const parent = (id: string) => d.nodes.find((n) => n.id === id)?.parent;
    expect([parent("api"), parent("db"), parent("web"), parent("cdn"), parent("pager")]).toEqual(["back", "back", "outer", "inner", "ops"]);
    expect(d.groups.find((g) => g.id === "inner")?.parent).toBe("outer");
    expect(d.groups.find((g) => g.id === "ops")?.lane).toBe(true);
  });

  it("reads every kind of link, with ports, labels and options", () => {
    const d = ok(["node a", "node b", "link a -> b", "link a <- b", "link a <-> b", "link a -- b", 'link x1: a.e => b.w "go" route=curved dash=dashed color=red end=diamond', "a -> b route=straight"].join("\n"));
    expect(d.links.map((l) => [l.start, l.end, l.heavy])).toEqual([
      ["none", "arrow", false],
      ["arrow", "none", false],
      ["arrow", "arrow", false],
      ["none", "none", false],
      ["none", "diamond", true],
      ["none", "arrow", false],
    ]);
    expect(d.links[4]).toMatchObject({ id: "x1", fromPort: "e", toPort: "w", text: "go", route: "curved", dash: "dashed", color: "red" });
    expect(d.links[5]?.route).toBe("straight");
  });

  it("reads settings", () => {
    const d = ok("set direction=LR route=curved hops=off\nnode a");
    expect([d.direction, d.route, d.hops]).toEqual(["LR", "curved", false]);
    expect(ok("direction bt\nnode a").direction).toBe("BT");
  });

  it("reports problems with their line numbers", () => {
    const errs = (text: string) => parseFlow(text).errors.map((e) => `${e.line} ${e.message}`);
    expect(errs('node a\nnode a')).toEqual(['2 "a" is already used']);
    expect(errs("node a\n\nlink a -> b")).toEqual(['3 no node called "b"']);
    expect(errs('node a "open')).toEqual(["1 a quote is not closed"]);
    expect(errs("node a :blob")).toEqual(['1 unknown shape or type "blob"']);
    expect(errs("node a at 1;2")[0]).toMatch(/^1 at expects X,Y/);
    expect(errs("box a")[0]).toMatch(/^1 unknown word "box"/);
    expect(errs("node a\nlink a b")[0]).toMatch(/^2 a link reads/);
    expect(errs("node a in nowhere")).toEqual(['1 no group called "nowhere"']);
    expect(errs("group g {\nnode a")).toEqual(['1 group "g" is not closed with }']);
    expect(errs("}")).toEqual(["1 there is no open group to close"]);
    expect(errs("set direction=up")).toEqual(["1 direction is TB, LR, BT or RL"]);
    expect(errs("node constructor\nnode b\nconstructor -> b")).toEqual([]);
  });
});

describe("flow: layout", () => {
  const chain = 'node a "Start"\nnode b "A longer step with more words"\nnode c\nnode d\nnode e\nlink a -> b\nlink a -> c\nlink b -> d\nlink c -> d\nlink d -> e\nlink e -> a';

  it("puts layers in order along the flow, without overlaps", () => {
    for (const dir of ["TB", "LR", "BT", "RL"]) {
      const d = ok(`set direction=${dir}\n${chain}`);
      const lay = layoutFlow(d);
      const b = (id: string) => lay.nodes.get(id) as Box;
      const along = (x: Box) => (dir === "TB" ? x.y : dir === "BT" ? -x.y : dir === "LR" ? x.x : -x.x);
      expect(along(b("a")), dir).toBeLessThan(along(b("b")));
      expect(along(b("b")), dir).toBeLessThan(along(b("d")));
      expect(along(b("d")), dir).toBeLessThan(along(b("e")));
      const all = [...lay.nodes.values()];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i] as Box, all[j] as Box), `${dir} ${i} ${j}`).toBe(false);
      for (const x of all) expect(x.x + x.w <= lay.width && x.y + x.h <= lay.height && x.x >= 0 && x.y >= 0).toBe(true);
    }
  });

  it("fits groups round their nodes and keeps other nodes out", () => {
    const d = ok("group g { a b }\nnode a\nnode b\nnode c\nnode top\nlink top -> a\nlink top -> c\nlink top -> b");
    const lay = layoutFlow(d);
    const g = lay.groups.get("g") as Box;
    const inside = (x: Box) => x.x >= g.x && x.y >= g.y && x.x + x.w <= g.x + g.w && x.y + x.h <= g.y + g.h;
    expect(inside(lay.nodes.get("a") as Box) && inside(lay.nodes.get("b") as Box)).toBe(true);
    expect(overlap(g, lay.nodes.get("c") as Box)).toBe(false);
  });

  it("makes lanes bands across the flow, in written order", () => {
    const d = ok('lane one "One" { a c }\nlane two "Two" { b }\nnode a\nnode b\nnode c\nlink a -> b\nlink b -> c');
    const lay = layoutFlow(d);
    const one = lay.groups.get("one") as Box;
    const two = lay.groups.get("two") as Box;
    expect(one.x + one.w).toBeLessThanOrEqual(two.x + 0.01);
    expect(one.y).toBe(two.y);
    expect(one.h).toBe(two.h);
  });

  it("keeps nodes with at X,Y and lays out the rest below them", () => {
    const d = ok("node a at 300,40\nnode b\nnode c\nlink b -> c");
    const lay = layoutFlow(d);
    const a = lay.nodes.get("a") as Box;
    expect((lay.nodes.get("b") as Box).y).toBeGreaterThan(a.y + a.h);
  });
});

describe("flow: routing", () => {
  it("goes round a box in the way", () => {
    const wall: Box = { x: 100, y: -50, w: 40, h: 140 };
    const start = { p: { x: 40, y: 20 }, dir: [1, 0] as const, pen: 0, tag: "e" as const };
    const goal = { p: { x: 200, y: 20 }, dir: [-1, 0] as const, pen: 0, tag: "w" as const };
    const r = astar([start], [goal], [wall], { x: -200, y: -300, w: 600, h: 600 });
    expect(r).not.toBeNull();
    const pts = r?.pts ?? [];
    expect(pts[0]).toEqual({ x: 40, y: 20 });
    expect(pts[pts.length - 1]).toEqual({ x: 200, y: 20 });
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      // Every run is horizontal or vertical, and none passes through the wall.
      expect(a.x === b.x || a.y === b.y).toBe(true);
      const seg = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) || 0.1, h: Math.abs(a.y - b.y) || 0.1 };
      expect(overlap(seg, wall)).toBe(false);
    }
  });

  it("routes links between the edges of their boxes, and places labels", () => {
    const d = ok('set direction=LR\nnode a\nnode mid\nnode b\nlink a -> mid\nlink mid -> b\nlink a -> b "long way"\nlink a -> a\nlink a -> b route=curved\nlink a -> b route=straight');
    const lay = layoutFlow(d);
    const geoms = routeFlow(d, lay);
    expect(geoms).toHaveLength(6);
    for (const g of geoms) expect(g.d).toMatch(/^M[\d.-]+,[\d.-]+/);
    const long = geoms[2]!;
    const mid = lay.nodes.get("mid")!;
    for (let i = 1; i < long.pts.length; i++) {
      const a = long.pts[i - 1]!;
      const b = long.pts[i]!;
      const seg = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) || 0.1, h: Math.abs(a.y - b.y) || 0.1 };
      expect(overlap(seg, mid)).toBe(false);
    }
    expect(long.label?.lines).toEqual(["long way"]);
    expect(geoms[4]!.d).toContain("C");
  });
});

describe("flow: routing preferences", () => {
  const route = (text: string) => {
    const d = ok(text);
    const lay = layoutFlow(d);
    return { lay, geoms: routeFlow(d, lay) };
  };

  it("draws linked nodes in line as one straight run", () => {
    for (const dir of ["TB", "LR"]) expect(route(`set direction=${dir}\nnode a "A"\nnode b "Something longer"\nlink a -> b`).geoms[0]?.pts, dir).toHaveLength(2);
  });

  it("keeps a lane open for a link that skips a layer, so it runs straight past", () => {
    const { geoms } = route('set direction=LR\nnode api\nnode jobs "Job queue" :cloud\nnode db :database\nlink api -> db\nlink api -> jobs\nlink jobs -> db');
    expect(geoms[0]?.pts).toHaveLength(2);
  });

  it("sends a decision's links out of different corners", () => {
    const { lay, geoms } = route('node q "Ready?" :decision\nnode no\nnode end\nlink q -> end "yes"\nlink q -> no "no"\nlink no -> end');
    const q = lay.nodes.get("q")!;
    const side = (p: { x: number; y: number }) => (Math.abs(p.y - (q.y + q.h)) < 1 ? "s" : Math.abs(p.x - q.x) < 1 ? "w" : Math.abs(p.x - (q.x + q.w)) < 1 ? "e" : "n");
    const [a, b] = geoms.filter((g) => g.link.from === "q").map((g) => side(g.start));
    expect(a).toBe("s");
    expect(b).not.toBe(a);
  });

  it("keeps the labels of links each way between two nodes apart, and off the nodes", () => {
    for (const dir of ["TB", "LR"]) {
      const { lay, geoms } = route(`set direction=${dir}\nnode idle "Cold"\nnode heating "Heating"\nidle -> heating "switch on"\nheating -> idle "switch off"`);
      const [a, b] = geoms.map((g) => g.label!);
      expect(overlap(a!, b!), dir).toBe(false);
      for (const n of lay.nodes.values()) for (const lb of [a!, b!]) expect(overlap(lb, n), dir).toBe(false);
    }
    // The kettle from the example: no two labels anywhere overlap.
    const { geoms } = route('node idle "Cold" :start\nnode heating "Heating"\nnode ready "Boiled" :end\nnode empty "Boiled dry"\nidle -> heating "switch on"\nheating -> ready "boils"\nheating -> idle "switch off"\nready -> idle "pour"\nready -> heating "switch on"\nheating -> empty "left on"');
    const ls = geoms.map((g) => g.label!);
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) expect(overlap(ls[i]!, ls[j]!), `${i} ${j}`).toBe(false);
  });

  it("puts a label on the first straight run long enough to hold it", () => {
    const { geoms } = route('node a\nnode b\nlink a -> b "go"');
    const g = geoms[0]!;
    const [p, q] = g.pts as [{ x: number; y: number }, { x: number; y: number }];
    expect(g.label!.x + g.label!.w / 2).toBeCloseTo((p.x + q.x) / 2, 0);
    expect(g.label!.y + g.label!.h / 2).toBeCloseTo((p.y + q.y) / 2, 0);
  });
});

describe("flow: drawing", () => {
  it("colours nodes and groups by kind from the theme, unless told not to", () => {
    const text = "group g { a b }\nnode a :database\nnode b :decision color=red\nnode c\nnode d :start";
    const svg = renderFlow(document, ok(text));
    const cls = (id: string) => svg.querySelector(`[data-id="${id}"]`)!.getAttribute("class") ?? "";
    expect(cls("a")).toMatch(/selfp-fl-teal/);
    expect(cls("b")).toMatch(/selfp-fl-red/);
    expect(cls("b")).not.toMatch(/orange/);
    expect(cls("c")).not.toMatch(/is-tinted/);
    expect(cls("d")).toMatch(/selfp-fl-green/);
    expect(cls("g")).toMatch(/selfp-fl-accent/);
    const plain = renderFlow(document, ok(`set colors=plain\n${text}`));
    expect(plain.getAttribute("class")).toMatch(/is-plain/);
    expect(plain.querySelector('[data-id="a"]')!.getAttribute("class")).not.toMatch(/teal/);
    expect(plain.querySelector('[data-id="b"]')!.getAttribute("class")).toMatch(/selfp-fl-red/);
    expect(plain.querySelector('[data-id="g"]')!.getAttribute("class")).not.toMatch(/is-tinted/);
  });

  it("draws an svg with the labels as text, never as markup", () => {
    const d = ok('node a "<b>bold</b> & co"\nnode b "<img src=x onerror=alert(1)>"\nlink a -> b "<i>x</i>"');
    const svg = renderFlow(document, d);
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg.querySelectorAll(".selfp-fl-node")).toHaveLength(2);
    expect(svg.querySelector("b, img, i")).toBeNull();
    expect(svg.textContent).toContain("<b>bold</b> & co");
    expect(svg.textContent).toContain("<i>x</i>");
    expect(svg.querySelectorAll(".selfp-fl-link path.selfp-fl-line")).toHaveLength(1);
  });

  it("hydrates a block, lights a node's links, and moves with the arrow keys", () => {
    const el = document.createElement("pre");
    el.textContent = 'node a "A"\nnode b "B"\nnode c "C"\nlink a -> b\nlink c -> b';
    document.body.append(el);
    createFlowClient().hydrate(el, ctx);
    const svg = el.querySelector("svg")!;
    const a = el.querySelector('[data-id="a"]')!;
    a.dispatchEvent(new Event("pointerover", { bubbles: true }));
    expect(svg.classList.contains("has-hot")).toBe(true);
    const hot = Array.from(el.querySelectorAll(".selfp-fl-link.is-hot")).map((x) => x.getAttribute("data-to"));
    expect(hot).toEqual(["b"]);
    expect(el.querySelector('[data-id="c"]')?.classList.contains("is-hot")).toBe(false);
    expect(a.getAttribute("tabindex")).toBe("0");
    a.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(el.querySelector('[data-id="b"]')?.getAttribute("tabindex")).toBe("0");
  });

  it("draws the rest of the diagram above the problem", () => {
    const el = document.createElement("pre");
    el.textContent = 'node a "A" :blob\nnode b\nlink a -> b';
    document.body.append(el);
    createFlowClient().hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-fl-node")).toHaveLength(2);
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain('Line 1: unknown shape or type "blob"');
  });

  it("shows an error card with the bad line", () => {
    const el = document.createElement("pre");
    el.textContent = "node a\nlink a -> nowhere";
    document.body.append(el);
    createFlowClient().hydrate(el, ctx);
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain('Line 2: no node called "nowhere"');
    expect(el.querySelector(".selfp-line-bad")?.textContent).toBe("link a -> nowhere");
  });
});

describe("flow: moving links", () => {
  it("reads moving on a link, with a speed, on chains and for every link", () => {
    const d = ok("node a\nnode b\nnode c\nlink a -> b moving\nlink b -> c moving=slow\nlink c <- a moving=fast\nlink a -- c");
    expect(d.links.map((l) => [l.moving, l.back])).toEqual([["on", false], ["slow", false], ["fast", true], [undefined, false]]);
    const chain = ok('node a\nnode b\nnode c\na -> b -> c -> a "go" moving color=green');
    expect(chain.links.map((l) => [l.from, l.to, l.text, l.moving, l.color])).toEqual([
      ["a", "b", "go", "on", "green"],
      ["b", "c", "go", "on", "green"],
      ["c", "a", "go", "on", "green"],
    ]);
    expect(new Set(chain.links.map((l) => l.id)).size).toBe(3);
    expect(ok("set moving=on\nnode a").moving).toBe("on");
    expect(ok("set moving=fast\nset moving=off\nnode a").moving).toBeUndefined();
  });

  it("says what is wrong with a moving word", () => {
    const errs = (text: string) => parseFlow(text).errors.map((e) => `${e.line} ${e.message}`);
    expect(errs("node a\nnode b\nlink a -> b moving=sideways")).toEqual(["3 moving is on, slow, fast or off"]);
    expect(errs("set moving=maybe")).toEqual(["1 moving is on, slow, fast or off"]);
    expect(errs("node a\nnode b\nlink a -> b movin")[0]).toMatch(/^3 unexpected "movin".*moving/);
  });

  it("draws travelling dots over the line, the right way, and leaves other links still", () => {
    const svg = renderFlow(document, ok("node a\nnode b\nnode c\nlink a -> b moving\nlink b <- c moving=slow\nlink a -> c\nlink b -> c moving=off"));
    const links = Array.from(svg.querySelectorAll(".selfp-fl-link"));
    const cls = links.map((l) => l.getAttribute("class") ?? "");
    expect(cls[0]).toMatch(/is-moving/);
    expect(cls[1]).toMatch(/is-moving.*is-slow.*is-back/);
    expect(cls[2]).not.toMatch(/is-moving/);
    expect(cls[3]).not.toMatch(/is-moving/);
    // The line is still drawn in full: the dots are a second path on top of it.
    expect(links[0]?.querySelectorAll("path.selfp-fl-line")).toHaveLength(1);
    expect(links[0]?.querySelector("path.selfp-fl-run")?.getAttribute("d")).toBe(links[0]?.querySelector("path.selfp-fl-line")?.getAttribute("d"));
    expect(links[2]?.querySelector(".selfp-fl-run")).toBeNull();
    const all = renderFlow(document, ok("set moving=on\nnode a\nnode b\nlink a -> b"));
    expect(all.querySelector(".selfp-fl-link")?.getAttribute("class")).toMatch(/is-moving/);
  });

  it("animates with CSS only, never with reduced motion and never in print", async () => {
    const { CSS } = await import("../src/client/styles.js");
    const anim = /@media screen and \(prefers-reduced-motion:no-preference\)\{[^@]*selfp-fl-run\{animation:selfp-fl-run/;
    expect(CSS).toMatch(anim);
    // No other rule starts the animation.
    expect(CSS.match(/animation:selfp-fl-run/g)).toHaveLength(1);
  });
});

describe("flow: steps", () => {
  const text = ['node web "Browser" :person', 'node api "API"', 'node db "Orders" :database', "node log", "link web -> api", "link api -> db", "link api -> log", 'step "The browser asks": web api', 'step "The API reads the orders": db'].join("\n");

  it("reads steps with a caption, names, commas and colons", () => {
    const d = ok(text);
    expect(d.steps).toEqual([
      { text: "The browser asks", names: ["web", "api"], line: 8 },
      { text: "The API reads the orders", names: ["db"], line: 9 },
    ]);
    expect(ok("node a\nnode b\nstep a, b\nstep: b").steps.map((s) => s.names)).toEqual([["a", "b"], ["b"]]);
  });

  it("names a missing node with its line, and keeps the rest", () => {
    const r = parseFlow('node a\nstep "One": a ghost\nstep');
    expect(r.errors.map((e) => `${e.line} ${e.message}`)).toEqual(['2 no node called "ghost"', '3 a step names what it shows: step "The browser asks": web api']);
    expect(r.diagram.steps.map((s) => s.names)).toEqual([["a"]]);
  });

  it("marks the step each node, group and link first shows at", () => {
    const d = ok(['group g "G" { b c }', "node a", "node b", "node c", "node d", "link a -> b", "link x: c -> d", "link a -> d", "step a", "step g", "step x"].join("\n"));
    const svg = renderFlow(document, d);
    const at = (sel: string) => svg.querySelector(sel)?.getAttribute("data-step") ?? null;
    expect([at('[data-id="a"]'), at('[data-id="b"]'), at('[data-id="c"]'), at('[data-id="g"]')]).toEqual(["1", "2", "2", "2"]);
    // A node no step names is there from the start.
    expect(at('[data-id="d"]')).toBeNull();
    expect(at('.selfp-fl-link[data-from="a"][data-to="b"]')).toBe("2");
    expect(at('.selfp-fl-link[data-from="c"]')).toBe("3");
    expect(at('.selfp-fl-link[data-from="a"][data-to="d"]')).toBe("1");
  });

  it("adds a bar that shows one step at a time, with buttons and keys", () => {
    const el = document.createElement("pre");
    el.textContent = text;
    document.body.append(el);
    createFlowClient().hydrate(el, ctx);
    const svg = el.querySelector("svg")!;
    const bar = el.querySelector(".selfp-fl-steps")!;
    const later = () => Array.from(svg.querySelectorAll(".is-later")).map((x) => x.getAttribute("data-id") ?? `${x.getAttribute("data-from")}>${x.getAttribute("data-to")}`);
    expect(svg.classList.contains("is-stepping")).toBe(true);
    expect(later()).toEqual(["api>db", "db"]);
    expect(bar.querySelector(".selfp-fl-step-count")?.textContent).toBe("Step 1 of 2");
    expect(bar.querySelector(".selfp-fl-step-caption")?.textContent).toBe("The browser asks");
    const buttons = Array.from(bar.querySelectorAll("button.selfp-fl-step-btn"));
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Previous step", "Play the steps", "Next step"]);
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    (buttons[2] as HTMLButtonElement).click();
    expect(later()).toEqual([]);
    expect(svg.querySelector('[data-id="db"]')?.classList.contains("is-now")).toBe(true);
    expect(bar.querySelector(".selfp-fl-step-caption")?.textContent).toBe("The API reads the orders");
    expect((buttons[2] as HTMLButtonElement).disabled).toBe(true);
    bar.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(bar.querySelector(".selfp-fl-step-count")?.textContent).toBe("Step 1 of 2");
    bar.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(bar.querySelector(".selfp-fl-step-count")?.textContent).toBe("Step 2 of 2");
    // Play starts from the top when at the end, and turns into Pause; it does not start by itself.
    (buttons[1] as HTMLButtonElement).click();
    expect(bar.querySelector(".selfp-fl-step-count")?.textContent).toBe("Step 1 of 2");
    expect(buttons[1]?.getAttribute("aria-label")).toBe("Pause");
    (buttons[1] as HTMLButtonElement).click();
    expect(buttons[1]?.getAttribute("aria-label")).toBe("Play the steps");
  });

  it("shows everything, with no bar, in an export", () => {
    const box = document.createElement("div");
    box.setAttribute("data-self-static", "");
    const el = document.createElement("pre");
    el.textContent = text;
    box.append(el);
    document.body.append(box);
    createFlowClient().hydrate(el, ctx);
    expect(el.querySelector(".selfp-fl-steps")).toBeNull();
    expect(el.querySelector("svg")?.classList.contains("is-stepping")).toBe(false);
    expect(el.querySelectorAll(".is-later")).toHaveLength(0);
  });

  it("starts at the last step when motion is reduced, and prints everything", async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      const el = document.createElement("pre");
      el.textContent = text;
      document.body.append(el);
      createFlowClient().hydrate(el, ctx);
      expect(el.querySelector(".selfp-fl-step-count")?.textContent).toBe("Step 2 of 2");
      expect(el.querySelectorAll(".is-later")).toHaveLength(0);
    } finally {
      window.matchMedia = real;
    }
    const { CSS } = await import("../src/client/styles.js");
    expect(CSS).toMatch(/@media print\{[^}]*is-later\{opacity:1;visibility:visible\}[^}]*selfp-fl-steps\{display:none\}/);
  });
});

const hydrated = (text: string, still = false) => {
  const el = document.createElement("pre");
  el.textContent = text;
  if (still) {
    const box = document.createElement("div");
    box.setAttribute("data-self-static", "");
    box.append(el);
    document.body.append(box);
  } else document.body.append(el);
  createFlowClient().hydrate(el, ctx);
  return el;
};

describe("flow: switches", () => {
  const series = 'node cell "6 V" :battery\nnode s1 "Door" :switch\nnode s2 "Key" :switch-closed\nnode bulb "Lamp" :lamp\ncell -> s1 -> s2 -> bulb -> cell moving';
  const lit = (el: Element) => el.querySelector('[data-id="bulb"]')!.classList.contains("is-lit");
  const moving = (el: Element) => el.querySelectorAll(".selfp-fl-link.is-moving").length;

  it("reads a push button", () => {
    expect(ok("node b :button\nnode c :push-button").nodes.map((n) => n.shape)).toEqual(["button", "button"]);
  });

  it("flips a switch on a click and works the current out again", () => {
    const el = hydrated(series);
    const s1 = el.querySelector('[data-id="s1"]')!;
    expect(lit(el)).toBe(false);
    expect(moving(el)).toBe(0);
    s1.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(lit(el)).toBe(true);
    expect(moving(el)).toBe(4);
    expect(el.querySelectorAll(".is-stopped")).toHaveLength(0);
    expect(el.querySelector('[data-id="bulb"]')?.getAttribute("aria-label")).toBe("Lamp, on");
    // Its symbol is the closed one now: the blade lies flat.
    expect(s1.querySelector(".selfp-fl-symbol path")?.getAttribute("d")).toContain("H41.5");
    // The other switch opened by Enter breaks the loop again.
    el.querySelector('[data-id="s2"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(lit(el)).toBe(false);
    expect(moving(el)).toBe(0);
    // The text is never touched.
    expect(el.querySelector("svg")).not.toBeNull();
  });

  it("says what a switch is and how to use it", () => {
    const el = hydrated(series);
    const s1 = el.querySelector('[data-id="s1"]')!;
    expect(s1.getAttribute("role")).toBe("switch");
    expect(s1.getAttribute("tabindex")).toBe("0");
    expect(s1.getAttribute("aria-checked")).toBe("false");
    expect(s1.getAttribute("aria-label")).toBe("Door: open. Click to close.");
    expect(s1.querySelector("title")?.textContent).toBe("Door: open. Click to close.");
    expect(s1.classList.contains("is-control")).toBe(true);
    s1.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(s1.getAttribute("aria-checked")).toBe("true");
    expect(s1.getAttribute("aria-label")).toBe("Door: closed. Click to open.");
  });

  it("closes a push button only while it is held", () => {
    const el = hydrated('node cell :battery\nnode b "Bell push" :button\nnode m "Motor" :motor\ncell -> b -> m -> cell');
    const b = el.querySelector('[data-id="b"]')!;
    const m = () => el.querySelector('[data-id="m"]')!.classList.contains("is-lit");
    expect(b.getAttribute("role")).toBe("button");
    expect(m()).toBe(false);
    b.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(m()).toBe(true);
    expect(b.getAttribute("aria-pressed")).toBe("true");
    b.dispatchEvent(new Event("pointerup", { bubbles: true }));
    expect(m()).toBe(false);
    b.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(m()).toBe(true);
    b.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));
    expect(m()).toBe(false);
  });

  it("draws the switches as written, and not as controls, in an export", () => {
    const el = hydrated(series, true);
    const s1 = el.querySelector('[data-id="s1"]')!;
    expect(s1.getAttribute("role")).toBe("img");
    expect(s1.getAttribute("tabindex")).toBe("-1");
    expect(s1.classList.contains("is-control")).toBe(false);
    s1.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(lit(el)).toBe(false);
    // The same picture renderFlow draws on its own.
    // (Apart from the one node the arrow keys start from.)
    const plain = (x: string) => x.replace(/ tabindex="-?\d"/g, "");
    expect(plain(el.querySelector("svg")!.outerHTML)).toBe(plain(renderFlow(document, ok(series)).outerHTML));
  });
});

describe("flow: state machines", () => {
  const kettle = ["set start=idle", 'node idle "Idle"', 'node heating "Heating"', 'node ready "Ready"', 'node broken "Broken"', 'idle -> heating "switch on"', 'heating -> ready "boils"', 'ready -> idle "pour"', 'heating -> idle "switch off"', 'ready -> broken "drop"', 'idle -> broken "drop"'].join("\n");
  const events = (el: Element) => Array.from(el.querySelectorAll(".selfp-fl-m-event")).map((b) => b.textContent);
  const now = (el: Element) => el.querySelector(".selfp-fl-m-state")?.textContent;
  const click = (el: Element, label: string) => (Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-m-event")).find((b) => b.textContent === label) as HTMLButtonElement).click();
  let real: typeof window.matchMedia;
  beforeEach(() => {
    // Reduced motion: moves happen at once, with no timer to wait for.
    real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
  });

  it("reads set start, and checks the state exists", () => {
    expect(ok(kettle).start).toBe("idle");
    expect(parseFlow("node a\nset start=nowhere").errors.map((e) => `${e.line} ${e.message}`)).toEqual(['2 no node called "nowhere"']);
  });

  it("starts at the start, lights it, and offers the events that leave it", () => {
    const el = hydrated(kettle);
    expect(now(el)).toBe("Idle");
    expect(el.querySelector(".selfp-fl-node.is-current")?.getAttribute("data-id")).toBe("idle");
    expect(events(el)).toEqual(["switch on", "drop"]);
    const options = Array.from(el.querySelectorAll(".selfp-fl-link.is-option")).map((x) => `${x.getAttribute("data-from")}>${x.getAttribute("data-to")}`);
    expect(options).toEqual(["idle>heating", "idle>broken"]);
    expect(el.querySelector(".selfp-fl-m-trail")?.textContent).toBe("Idle");
    expect(el.querySelector(".selfp-fl-machine")?.getAttribute("role")).toBe("group");
    expect(el.querySelector(".selfp-fl-m-now")?.getAttribute("aria-live")).toBe("polite");
  });

  it("moves along a link, keeps a trail, and resets", () => {
    const el = hydrated(kettle);
    click(el, "switch on");
    expect(now(el)).toBe("Heating");
    click(el, "boils");
    expect(now(el)).toBe("Ready");
    expect(el.querySelector(".selfp-fl-m-trail")?.textContent).toBe("Idle → Heating → Ready");
    // A lit link in the diagram can be clicked too.
    el.querySelector('.selfp-fl-link.is-option[data-to="idle"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(now(el)).toBe("Idle");
    el.querySelector<HTMLButtonElement>(".selfp-fl-m-reset")!.click();
    expect(now(el)).toBe("Idle");
    expect(el.querySelector(".selfp-fl-m-trail")?.textContent).toBe("Idle");
    expect(el.querySelector<HTMLButtonElement>(".selfp-fl-m-reset")!.disabled).toBe(true);
  });

  it("fires only the link that leaves the current state when an event is on several", () => {
    const el = hydrated(kettle);
    click(el, "switch on");
    click(el, "boils");
    click(el, "drop");
    expect(now(el)).toBe("Broken");
    expect(el.querySelector(".selfp-fl-m-trail")?.textContent).toBe("Idle → Heating → Ready → Broken");
  });

  it("says so when there is no way on", () => {
    const el = hydrated(kettle);
    click(el, "drop");
    expect(events(el)).toEqual([]);
    expect(el.querySelector(".selfp-fl-m-end")?.textContent).toBe("No way on from here.");
  });

  it("goes either way on <-> and -- links, backwards on <-, and names unlabelled moves", () => {
    const d = ok("set start=a\nnode a\nnode b\nnode c\nnode e \"End\"\na <-> b \"swap\"\nc <- a \"back\"\nc -- e\na -> e");
    expect(movesFrom(d, "a").map((m) => `${m.label}:${m.to}`)).toEqual(["swap:b", "back:c", "Go to End:e"]);
    expect(movesFrom(d, "b").map((m) => `${m.label}:${m.to}`)).toEqual(["swap:a"]);
    expect(movesFrom(d, "c").map((m) => `${m.label}:${m.to}`)).toEqual(["Go to End:e"]);
    expect(movesFrom(d, "e").map((m) => `${m.label}:${m.to}`)).toEqual(["Go to c:c"]);
  });

  it("animates the move along the link unless motion is reduced", () => {
    window.matchMedia = real;
    vi.useFakeTimers();
    try {
      const el = hydrated(kettle);
      click(el, "switch on");
      expect(el.querySelector(".selfp-fl-fire")).not.toBeNull();
      expect(now(el)).toBe("Idle");
      expect(Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-m-event")).every((b) => b.disabled)).toBe(true);
      vi.advanceTimersByTime(500);
      expect(now(el)).toBe("Heating");
      expect(el.querySelector(".selfp-fl-fire")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves ordinary diagrams and exports without a panel", () => {
    expect(hydrated("node a\nnode b\na -> b \"go\"").querySelector(".selfp-fl-machine")).toBeNull();
    const still = hydrated(kettle, true);
    expect(still.querySelector(".selfp-fl-machine")).toBeNull();
    expect(still.querySelector(".is-current")).toBeNull();
    expect(still.querySelector('[data-id="idle"]')?.classList.contains("is-start")).toBe(true);
  });
});

describe("flow: the example document", () => {
  it("has flow blocks that all read without a problem", () => {
    // The tests run from the package's folder.
    const text = readFileSync("../../examples/animated-diagrams.self", "utf8");
    const blocks = [...text.matchAll(/```flow\r?\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");
    expect(blocks.length).toBeGreaterThan(5);
    for (const b of blocks) expect(parseFlow(b).errors, b).toEqual([]);
  });
});

describe("flow: circuits", () => {
  const loop = 'node cell "9 V" :battery\nnode sw :switch-closed\nnode bulb "Lamp" :lamp\ncell -> sw -> bulb -> cell moving';

  it("reads the parts and their other names, and makes wires between them", () => {
    const d = ok("node a :cell\nnode b :bulb\nnode c :switch-off\nnode e :switch-on\nnode f :led\nnode g :capacitor\nnode h :earth\nnode i :dot\nnode j :resistor\nnode k :diode\nnode m :motor\nnode box\na -> b\nb -> box\na -> b end=arrow");
    expect(d.nodes.map((n) => n.shape)).toEqual(["battery", "lamp", "switch", "switch-closed", "led", "capacitor", "ground", "junction", "resistor", "diode", "motor", "rect"]);
    // A part says nothing unless it is given a label.
    expect(d.nodes[0]?.text).toBe("");
    expect(d.links.map((l) => [l.wire, l.start, l.end, l.route])).toEqual([
      [true, "none", "none", "ortho"],
      [false, "none", "arrow", undefined],
      [true, "none", "arrow", "ortho"],
    ]);
    // A drawing of parts only reads left to right unless it says otherwise.
    expect(d.direction).toBe("TB");
    expect(ok("node a :battery\nnode b :lamp\na -> b").direction).toBe("LR");
    expect(ok("set direction=TB\nnode a :battery\nnode b :lamp\na -> b").direction).toBe("TB");
  });

  it("lays a single loop out round a rectangle, without overlaps", () => {
    for (const text of [loop, 'node b "6 V" :battery\nnode r "100 Ω" :resistor\nnode led "Red" :led\nnode sw :switch\nnode c :capacitor\nb -> sw -> r -> led -> c -> b']) {
      const d = ok(text);
      const lay = layoutFlow(d);
      const all = [...lay.nodes.values()];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i] as Box, all[j] as Box)).toBe(false);
      const geoms = routeFlow(d, lay);
      // Every run of wire lies on one of four lines: the sides of the rectangle.
      const xs = new Set<number>();
      const ys = new Set<number>();
      for (const g of geoms) {
        for (let i = 1; i < g.pts.length; i++) {
          const [p, q] = [g.pts[i - 1]!, g.pts[i]!];
          expect(p.x === q.x || p.y === q.y).toBe(true);
          if (p.x === q.x) xs.add(p.x);
          else ys.add(p.y);
        }
      }
      expect(xs.size).toBe(2);
      expect(ys.size).toBe(2);
      // The battery is on the left, turned upright, and its wires meet its ends.
      const cell = lay.nodes.get(d.nodes[0]!.id)!;
      expect(cell.x + cell.w / 2).toBe(Math.min(...xs));
      expect(geoms.some((g) => g.pts[0]!.y === cell.y || g.pts[g.pts.length - 1]!.y === cell.y)).toBe(true);
      expect(lay.turn.get(d.nodes[0]!.id)).toBe(270);
    }
  });

  it("joins parallel branches with wires that leave the parts at their ends", () => {
    const d = ok('node bat "6 V" :battery\nnode a :junction\nnode z :junction\nnode l1 "Lamp 1" :lamp\nnode l2 "Lamp 2" :lamp\nbat -> a\na -> l1 -> z\na -> l2 -> z\nz -> bat');
    const lay = layoutFlow(d);
    const geoms = routeFlow(d, lay);
    const all = [...lay.nodes.values()];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i] as Box, all[j] as Box)).toBe(false);
    for (const g of geoms) {
      for (const [id, p] of [[g.link.from, g.pts[0]!], [g.link.to, g.pts[g.pts.length - 1]!]] as const) {
        const b = lay.nodes.get(id)!;
        if (d.nodes.find((n) => n.id === id)?.shape === "lamp") expect(p.y, `${g.link.from}-${g.link.to}`).toBeCloseTo(b.y + b.h / 2, 0);
      }
    }
    // The wire back to the battery goes round the outside, not between the lamps.
    const back = geoms.find((g) => g.link.from === "z")!;
    const l1 = lay.nodes.get("l1")!;
    const l2 = lay.nodes.get("l2")!;
    expect(back.pts.some((p) => p.y > l2.y + l2.h || p.y < l1.y)).toBe(true);
    // Each dot sits exactly where its wires meet: every wire at it ends at its middle.
    for (const id of ["a", "z"]) {
      const b = lay.nodes.get(id)!;
      const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      const at = geoms.filter((g) => g.link.from === id || g.link.to === id).map((g) => (g.link.from === id ? g.pts[0]! : g.pts[g.pts.length - 1]!));
      expect(at, id).toHaveLength(3);
      for (const p of at) expect([p.x, p.y], id).toEqual([c.x, c.y]);
    }
  });

  it("draws schematic symbols, turned to their wires, with labels beside them", () => {
    const svg = renderFlow(document, ok(loop));
    const cell = svg.querySelector('[data-id="cell"]')!;
    expect(cell.getAttribute("class")).toMatch(/selfp-fl-part selfp-fl-battery/);
    expect(cell.getAttribute("aria-label")).toBe("9 V, battery");
    expect(cell.querySelector("g")?.getAttribute("transform")).toMatch(/rotate\(270\)/);
    expect(cell.querySelectorAll("path.selfp-fl-sym").length).toBeGreaterThan(2);
    expect(cell.textContent).toContain("9 V");
    expect(svg.querySelector('[data-id="sw"]')?.textContent).toBe("");
    // Wires have no heads.
    expect(svg.querySelectorAll(".selfp-fl-arrow")).toHaveLength(0);
    expect(svg.querySelectorAll(".selfp-fl-link.is-wire.is-moving")).toHaveLength(3);
    // The picture takes in the labels outside the boxes.
    const [vx] = (svg.getAttribute("viewBox") ?? "").split(" ").map(Number);
    expect(vx).toBeLessThan(0);
  });

  it("runs current only round a closed loop, and lights the lamp", () => {
    const closed = renderFlow(document, ok(loop));
    expect(closed.querySelector('[data-id="bulb"]')?.classList.contains("is-lit")).toBe(true);
    const open = renderFlow(document, ok(loop.replace(":switch-closed", ":switch")));
    expect(open.querySelectorAll(".is-moving")).toHaveLength(0);
    expect(open.querySelectorAll(".selfp-fl-link.is-stopped")).toHaveLength(3);
    // The dots are there, hidden, for when a reader closes the switch.
    expect(open.querySelectorAll(".is-stopped .selfp-fl-run")).toHaveLength(3);
    expect(open.querySelector('[data-id="bulb"]')?.classList.contains("is-lit")).toBe(false);
    // A loose wire that leads nowhere carries nothing, the loop still does.
    const d = ok(`${loop}\nnode spare :resistor\nbulb -> spare moving`);
    const live = liveWires(d)!;
    expect(d.links.filter((l) => live.has(l.id)).map((l) => `${l.from}-${l.to}`)).toEqual(["cell-sw", "sw-bulb", "bulb-cell"]);
    expect(liveWires(ok("node a\nnode b\na -> b"))).toBeNull();
  });
});
