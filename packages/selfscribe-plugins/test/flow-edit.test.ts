// `flow` text operations for the visual editor: small, exact changes to a block's text.

import { describe, expect, it } from "vitest";
import { parseFlow } from "../src/client/flow-parse.js";
import {
  addLink,
  addNode,
  addStep,
  arrange,
  diff,
  groupNodes,
  paste,
  setSize,
  snippet,
  DIAGRAM_STARTERS,
  ungroup,
  moveNode,
  moveNodes,
  moveStep,
  newId,
  removeLink,
  removeNode,
  removeStep,
  renameStep,
  reverseLink,
  setDirection,
  setLinkOption,
  setLinkText,
  setNodeColor,
  setShape,
  setStart,
  setText,
  tidy,
} from "../src/client/flow-edit.js";

/** Parses cleanly, and gives the diagram. */
const clean = (text: string) => {
  const r = parseFlow(text);
  expect(r.errors, text).toEqual([]);
  return r.diagram;
};
/** The lines of `after` that are not in `before` (and the other way), to check nothing else moved. */
const changed = (before: string, after: string) => {
  const a = before.split("\n");
  const b = after.split("\n");
  return { gone: a.filter((l) => !b.includes(l)), added: b.filter((l) => !a.includes(l)) };
};
const links = (text: string) => clean(text).links.map((l) => `${l.from}>${l.to}${l.text ? `:${l.text}` : ""}`);

const sample = [
  "// The ferry's booking service",
  "set direction=LR",
  "",
  'node web "Website" :person',
  'node api "Booking service" :service // the heart of it',
  "group back \"Back office\" { db pay }",
  'node db "Sailings" :database',
  "node pay",
  "",
  'web -> api -> db "reads" moving',
  "api -> pay dash=dashed",
  'step "The passenger books": web api',
  'step "The seat is held": db',
].join("\n");

describe("flow edit: moving", () => {
  it("adds at X,Y to a node's line, and changes one already there", () => {
    const once = moveNode(sample, "api", 120, 40);
    expect(changed(sample, once)).toEqual({ gone: ['node api "Booking service" :service // the heart of it'], added: ['node api "Booking service" :service at 120,40 // the heart of it'] });
    expect(clean(once).nodes.find((n) => n.id === "api")).toMatchObject({ x: 120, y: 40 });
    const twice = moveNode(once, "api", 130.25, -10);
    expect(twice).toContain(":service at 130.3,-10 // the heart of it");
    expect(clean(twice).nodes.find((n) => n.id === "api")).toMatchObject({ x: 130.3, y: -10 });
  });

  it("moves several at once and takes them all away with tidy", () => {
    const pinned = moveNodes(sample, new Map([["web", { x: 0, y: 0 }], ["db", { x: 200, y: 80 }]]));
    expect(clean(pinned).nodes.filter((n) => n.x !== undefined).map((n) => n.id)).toEqual(["web", "db"]);
    expect(tidy(pinned)).toBe(sample);
    expect(tidy(sample)).toBe(sample);
  });

  it("keeps \\r\\n line ends and a missing last line end", () => {
    const crlf = sample.replace(/\n/g, "\r\n");
    const out = moveNode(crlf, "pay", 10, 20);
    expect(out).toBe(moveNode(sample, "pay", 10, 20).replace(/\n/g, "\r\n"));
    expect(addNode(crlf, { label: "Refunds" }).text.split("\r\n")).toContain('node refunds "Refunds"');
    expect(addNode(crlf, { label: "Refunds" }).text).not.toMatch(/[^\r]\n/);
    expect(addStep(sample, "Paid", ["pay"]).endsWith('step "Paid": pay')).toBe(true);
    expect(addStep(`${sample}\n`, "Paid", ["pay"]).endsWith('step "Paid": pay\n')).toBe(true);
  });
});

describe("flow edit: nodes", () => {
  it("adds a node after the last one outside a group, with a readable new name", () => {
    const r = addNode(sample, { label: "Refund desk", shape: "decision", at: { x: 40.4, y: 99.6 } });
    expect(r.id).toBe("refund-desk");
    const lines = r.text.split("\n");
    expect(lines[lines.indexOf("node pay") + 1]).toBe('node refund-desk "Refund desk" :decision at 40,100');
    expect(clean(r.text).nodes.find((n) => n.id === "refund-desk")).toMatchObject({ shape: "diamond", text: "Refund desk" });
    expect(addNode(sample).id).toBe("n1");
    expect(addNode(sample, { label: "API" }).id).toBe("api2");
  });

  it("puts a new node past a table's rows and outside group blocks, or first when there are none", () => {
    const table = 'node users :table\n  id | int\n  email | text\ngroup g {\n  node inner\n}\na -> b';
    const r = addNode(`node a\nnode b\n${table}`, { label: "New" });
    expect(r.text.split("\n")).toEqual(["node a", "node b", "node users :table", "  id | int", "  email | text", 'node new "New"', "group g {", "  node inner", "}", "a -> b"]);
    clean(r.text);
    expect(addNode("set direction=LR\nstep a", { label: "A" }).text).toBe('set direction=LR\nnode a "A"\nstep a');
    expect(addNode("", { label: "A" }).text).toBe('node a "A"');
  });

  it("names new nodes without clashing, from words in any script", () => {
    const d = clean('node idle\nnode n1\nnode n2\nlink n3: idle -> n1');
    expect(newId(d, "")).toBe("n4");
    expect(newId(d, "Idle")).toBe("idle2");
    expect(newId(d, "Café crème brûlée")).toBe("cafe-creme-bru");
    expect(newId(d, "Τάξη")).toBe("ταξη");
    expect(newId(d, "!!!")).toBe("n4");
  });

  it("sets a node's label, shape and colour, keeping the rest of the line", () => {
    let t = setText(sample, "api", 'Tickets "live"');
    expect(t).toContain('node api "Tickets \\"live\\"" :service // the heart of it');
    expect(clean(t).nodes[1]?.text).toBe('Tickets "live"');
    t = setText(sample, "pay", "Payments");
    expect(t).toContain('node pay "Payments"\n');
    expect(setText(t, "pay", "")).toBe(sample);
    expect(setText(sample, "back", "Office")).toContain('group back "Office" { db pay }');
    t = setShape(sample, "pay", "cloud");
    expect(t).toContain("node pay :cloud\n");
    expect(setShape(t, "pay", "rect")).toBe(sample);
    expect(setShape(sample, "web", "battery")).toContain('node web "Website" :battery');
    expect(setShape('node a shape=cloud "A"', "a", "note")).toBe('node a :note "A"');
    t = setNodeColor(sample, "db", "red");
    expect(t).toContain('node db "Sailings" :database color=red\n');
    expect(setNodeColor(t, "db", null)).toBe(sample);
  });
});

describe("flow edit: removing a node", () => {
  it("takes its line, its links, its group place and its steps", () => {
    const t = removeNode(sample, "db");
    const d = clean(t);
    expect(d.nodes.map((n) => n.id)).toEqual(["web", "api", "pay"]);
    expect(t).toContain('group back "Back office" { pay }');
    // The chain loses db and keeps what still joins two names, with its options.
    expect(t).toContain('web -> api "reads" moving\n');
    expect(links(t)).toEqual(["web>api:reads", "api>pay"]);
    // A step with a caption is kept, empty, so the reader still sees the stage.
    expect(t).toContain('step "The seat is held"');
    expect(t.split("\n")[0]).toBe("// The ferry's booking service");
  });

  it("splits a chain in two when the node was in the middle", () => {
    const t = removeNode("node a\nnode b\nnode c\nnode d\nnode e\nlink x: a -> b -> c -> d -> e moving // all", "c");
    expect(t).toBe("node a\nnode b\nnode d\nnode e\nlink x: a -> b moving // all\nlink d -> e moving");
    expect(links(t)).toEqual(["a>b", "d>e"]);
  });

  it("drops a chain line that has nothing left, a table's rows, and set start", () => {
    const t = removeNode('set start=a direction=LR\nnode a :table\n  id | int\nnode b\na -> b\nb -> a -> b\nstep a', "a");
    expect(t).toBe("set direction=LR\nnode b");
    const only = removeNode("set start=a\nnode a\nnode b", "a");
    expect(only).toBe("node b");
  });

  it("leaves the text alone for a name it does not know", () => {
    expect(removeNode(sample, "ghost")).toBe(sample);
  });
});

describe("flow edit: links", () => {
  it("adds a link after the last one, or at the end", () => {
    const t = addLink(sample, "pay", "web", "refund");
    expect(t.split("\n")[11]).toBe('pay -> web "refund"');
    expect(links(t)).toContain("pay>web:refund");
    expect(addLink("node a\nnode b", "a", "b")).toBe("node a\nnode b\na -> b");
    expect(addLink("node a\nnode b\n", "a", "b")).toBe("node a\nnode b\na -> b\n");
  });

  it("removes one link of a chain and keeps the others", () => {
    const d = clean(sample);
    const second = d.links[1]!.id;
    const t = removeLink(sample, second);
    expect(t).toContain('web -> api "reads" moving\n');
    expect(links(t)).toEqual(["web>api:reads", "api>pay"]);
    const first = removeLink(sample, d.links[0]!.id);
    expect(first).toContain('api -> db "reads" moving\n');
    expect(removeLink(first, clean(first).links[0]!.id)).not.toContain("api -> db");
  });

  it("splits a chain to give one link its own label, options or way round", () => {
    const d = clean(sample);
    const t = setLinkText(sample, d.links[0]!.id, "asks");
    expect(t).toContain('web -> api "asks" moving\napi -> db "reads" moving\n');
    expect(links(t)).toEqual(["web>api:asks", "api>db:reads", "api>pay"]);
    expect(setLinkText(t, clean(t).links[0]!.id, "")).toContain("web -> api moving\n");
    const r = reverseLink(sample, d.links[2]!.id);
    expect(r).toContain("pay -> api dash=dashed");
    expect(links(r)).toContain("pay>api");
  });

  it("sets and clears each option of a link", () => {
    const id = clean(sample).links[2]!.id;
    let t = setLinkOption(sample, id, "moving", "on");
    expect(t).toContain("api -> pay dash=dashed moving\n");
    t = setLinkOption(t, id, "moving", "slow");
    expect(t).toContain("api -> pay dash=dashed moving=slow\n");
    expect(setLinkOption(t, id, "moving", null)).toBe(sample);
    expect(setLinkOption(sample, id, "dash", null)).toContain("api -> pay\n");
    expect(setLinkOption(sample, id, "color", "green")).toContain("api -> pay dash=dashed color=green\n");
    t = setLinkOption(sample, id, "end", "diamond");
    expect(clean(t).links[2]).toMatchObject({ end: "diamond" });
    expect(setLinkOption(t, id, "end", "arrow")).toBe(sample);
    t = setLinkOption(sample, id, "start", "circle");
    expect(clean(t).links[2]).toMatchObject({ start: "circle", end: "arrow" });
  });

  it("gives a wire heads only when asked", () => {
    const wire = "node c :battery\nnode l :lamp\nc -> l";
    const id = clean(wire).links[0]!.id;
    const t = setLinkOption(wire, id, "end", "arrow");
    expect(clean(t).links[0]?.end).toBe("arrow");
    expect(setLinkOption(t, id, "end", "none")).toBe(wire);
  });
});

describe("flow edit: settings and steps", () => {
  it("sets where a machine starts, and the direction", () => {
    let t = setStart(sample, "web");
    expect(t.split("\n").slice(0, 3)).toEqual(["// The ferry's booking service", "set direction=LR", "set start=web"]);
    expect(clean(t).start).toBe("web");
    t = setStart(t, "api");
    expect(clean(t).start).toBe("api");
    expect(setStart(t, null)).toBe(sample);
    expect(setDirection(sample, "TB")).toBe(sample.replace("direction=LR", "direction=TB"));
    expect(setDirection("direction lr\nnode a", "TB")).toBe("direction TB\nnode a");
    expect(setDirection("// top\nnode a", "LR")).toBe("// top\nset direction=LR\nnode a");
  });

  it("adds, renames, reorders and removes steps", () => {
    let t = addStep(sample, "Paid", ["pay", "api"]);
    expect(t.endsWith('step "The seat is held": db\nstep "Paid": pay api')).toBe(true);
    expect(clean(t).steps.map((s) => s.text)).toEqual(["The passenger books", "The seat is held", "Paid"]);
    t = renameStep(t, 2, "Payment taken");
    expect(clean(t).steps[2]).toMatchObject({ text: "Payment taken", names: ["pay", "api"] });
    t = moveStep(t, 2, 0);
    expect(clean(t).steps.map((s) => s.text)).toEqual(["Payment taken", "The passenger books", "The seat is held"]);
    t = removeStep(t, 0);
    expect(t).toBe(sample);
    expect(addStep("node a", "", ["a"])).toBe("node a\nstep a");
  });
});

describe("flow edit: sizes, copies, groups, lining up", () => {
  it("sets and changes a box's size", () => {
    const t = setSize(sample, "pay", 160, 64.4);
    expect(t).toContain("node pay size 160x64\n");
    expect(clean(t).nodes.find((n) => n.id === "pay")).toMatchObject({ w: 160, h: 64 });
    expect(setSize(t, "pay", 200, 80)).toContain("node pay size 200x80\n");
    expect(setSize(sample, "api", 120, 50)).toContain(':service size 120x50 // the heart of it');
  });

  it("copies nodes with the links between them, and pastes them under new names", () => {
    const src = 'node a "A" at 10,20\nnode b "B" :decision at 100,20\nnode c\na -> b "go" moving color=red\nb -> c';
    const snip = snippet(src, ["a", "b"]);
    expect(snip).toBe('node a "A" at 10,20\nnode b "B" :decision at 100,20\na -> b "go" moving color=red');
    const r = paste(src, snip, 30, 40);
    expect(r.ids).toEqual(["a2", "b2"]);
    const d = clean(r.text);
    expect(d.nodes.find((n) => n.id === "a2")).toMatchObject({ x: 40, y: 60, text: "A" });
    expect(d.nodes.find((n) => n.id === "b2")).toMatchObject({ x: 130, y: 60, shape: "diamond" });
    expect(links(r.text)).toEqual(["a>b:go", "b>c", "a2>b2:go"]);
    expect(d.links[2]).toMatchObject({ moving: "on", color: "red" });
    // The text it came from is untouched, line for line.
    expect(r.text.startsWith(src.split("\n").slice(0, 3).join("\n"))).toBe(true);
    // A table keeps its rows; a node with no place is left to the layout.
    const t = paste("node x", snippet("node users :table\n  id | int\nnode y", ["users", "y"])).text;
    expect(clean(t).nodes.map((n) => [n.id, n.rows.length, n.x])).toEqual([["x", 0, undefined], ["users", 1, undefined], ["y", 0, undefined]]);
  });

  it("groups a selection, and ungroups inline and block groups", () => {
    const g = groupNodes(sample, ["web", "api"], "Front");
    expect(g.id).toBe("front");
    expect(g.text).toContain('group front "Front" { web api }');
    expect(clean(g.text).nodes.filter((n) => n.parent === "front").map((n) => n.id)).toEqual(["web", "api"]);
    expect(ungroup(g.text, "front")).toBe(sample);
    const block = "group g \"G\" {\n  node a\n  group h {\n    node b\n  }\n}\nnode c in g\na -> c";
    const u = ungroup(block, "g");
    expect(u).toBe("  node a\n  group h {\n    node b\n  }\nnode c\na -> c");
    const d = clean(u);
    expect(d.groups.map((x) => [x.id, x.parent])).toEqual([["h", undefined]]);
  });

  it("lines boxes up and spreads them out", () => {
    const boxes = new Map([
      ["a", { x: 0, y: 0, w: 100, h: 40 }],
      ["b", { x: 150, y: 30, w: 60, h: 40 }],
      ["c", { x: 400, y: 100, w: 100, h: 60 }],
    ]);
    expect(arrange(boxes, "left")).toEqual(new Map([["a", { x: 0, y: 0 }], ["b", { x: 0, y: 30 }], ["c", { x: 0, y: 100 }]]));
    expect(arrange(boxes, "right").get("b")).toEqual({ x: 440, y: 30 });
    expect(arrange(boxes, "center").get("a")).toEqual({ x: 200, y: 0 });
    expect(arrange(boxes, "top").get("c")).toEqual({ x: 400, y: 0 });
    expect(arrange(boxes, "bottom").get("a")).toEqual({ x: 0, y: 120 });
    expect(arrange(boxes, "middle").get("b")).toEqual({ x: 150, y: 60 });
    // Spread across: the outer two stay, the gaps come out equal.
    const across = arrange(boxes, "across");
    expect(across.get("a")?.x).toBe(0);
    expect(across.get("c")?.x).toBe(400);
    expect(across.get("b")?.x).toBe(220);
    expect(arrange(new Map([["a", { x: 0, y: 0, w: 1, h: 1 }]]), "left").size).toBe(0);
  });

  it("has starters that read cleanly", () => {
    for (const s of Object.values(DIAGRAM_STARTERS)) expect(clean(s.text).nodes.length).toBeGreaterThan(0);
    expect(clean(DIAGRAM_STARTERS.machine.text).start).toBe("idle");
  });
});

describe("flow edit: the change written", () => {
  it("is only the span that differs", () => {
    const after = moveNode(sample, "pay", 10, 20);
    const c = diff(sample, after);
    expect(sample.slice(0, c.from) + c.insert + sample.slice(c.to)).toBe(after);
    expect(c.insert).toBe(" at 10,20");
    expect(diff("abc", "abc")).toEqual({ from: 3, to: 3, insert: "" });
  });
});
