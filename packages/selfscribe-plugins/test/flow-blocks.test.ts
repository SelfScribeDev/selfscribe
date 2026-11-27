// @vitest-environment happy-dom
// `flow` blocks: lines defined once and placed many times, with values, links into them,
// imports, and the text operations that make, rename, place and change them.

import { afterEach, describe, expect, it } from "vitest";
import type { EditHost, HydrateContext } from "selfscribe/client";
import { parseFlow, type FlowBlock } from "../src/client/flow-parse.js";
import { layoutFlow } from "../src/client/flow-layout.js";
import { addUse, blockBody, makeBlock, moveNodes, renameBlock, setBlockBody, setUseValue } from "../src/client/flow-edit.js";
import { createFlowClient } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";
import type { FlowHost } from "../src/client/flow-showing.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};
const clean = (text: string, opts = {}) => {
  const r = parseFlow(text, opts);
  expect(r.errors, text).toEqual([]);
  return r.diagram;
};
const errs = (text: string, opts = {}) => parseFlow(text, opts).errors.map((e) => `${e.line} ${e.message}`);

const pump = ['block pump "Pump {n}" n=1 colour=teal {', '  node motor "Motor {n}" :motor', '  node valve "Valve" color={colour}', "  motor -> valve moving", "}"].join("\n");

describe("flow blocks: reading", () => {
  it("reads a block and places it with values and defaults", () => {
    const d = clean(`${pump}\nuse pump as p1 n=2\nuse pump as p2 at 100,40 colour=red\nnode tank\ntank -> p1.motor\np2 -> tank`);
    expect(d.blocks).toEqual([{ name: "pump", title: "Pump {n}", params: { n: "1", colour: "teal" }, body: '  node motor "Motor {n}" :motor\n  node valve "Valve" color={colour}\n  motor -> valve moving', line: 1, end: 5 }]);
    expect(d.uses.map((u) => [u.block, u.id, u.x, u.values])).toEqual([
      ["pump", "p1", undefined, { n: "2" }],
      ["pump", "p2", 100, { colour: "red" }],
    ]);
    // Each placement is a group of its own parts, under its own names.
    expect(d.groups.map((g) => [g.id, g.text, g.use])).toEqual([
      ["p1", "Pump 2", "pump"],
      ["p2", "Pump 1", "pump"],
    ]);
    expect(d.nodes.map((n) => [n.id, n.text, n.parent, n.inside ?? null, n.color ?? null])).toEqual([
      ["tank", "tank", undefined, null, null],
      ["p1.motor", "Motor 2", "p1", "p1", null],
      ["p1.valve", "Valve", "p1", "p1", "teal"],
      ["p2.motor", "Motor 1", "p2", "p2", null],
      ["p2.valve", "Valve", "p2", "p2", "red"],
    ]);
    expect(d.links.map((l) => `${l.from}>${l.to}${l.moving ? " moving" : ""}`)).toEqual(["tank>p1.motor", "p2>tank", "p1.motor>p1.valve moving", "p2.motor>p2.valve moving"]);
    // Everything inside a placement belongs to its `use` line.
    expect(d.nodes.filter((n) => n.inside).every((n) => n.line === (n.inside === "p1" ? 6 : 7))).toBe(true);
  });

  it("links to a side of a part inside a placement", () => {
    const d = clean(`${pump}\nuse pump as p1\nnode tank\ntank -> p1.motor.e`);
    expect(d.links[0]).toMatchObject({ from: "tank", to: "p1.motor", toPort: "e" });
  });

  it("places a block with at as one piece, its own places counted from its corner", () => {
    const b = 'block cell {\n  node a "A" at 50,20\n  node b "B" at 150,20\n  a -> b\n}';
    const d = clean(`${b}\nuse cell as c1 at 300,100\nuse cell as c2 at 0,0`);
    expect(d.nodes.filter((n) => n.inside === "c1").map((n) => [n.x, n.y])).toEqual([
      [300, 100],
      [400, 100],
    ]);
    // Without places inside, the placement is laid out by itself and set at its corner.
    const free = clean(`block duo {\n  node a\n  node b\n  a -> b\n}\nuse duo as d1 at 400,0\nnode far at 0,0`);
    const lay = layoutFlow(free);
    const a = lay.nodes.get("d1.a")!;
    const bb = lay.nodes.get("d1.b")!;
    expect(bb.y).toBeGreaterThan(a.y);
    expect(Math.min(a.x, bb.x) - lay.nodes.get("far")!.x).toBe(400);
  });

  it("places blocks inside blocks", () => {
    const d = clean(`block leg {\n  node foot\n}\nblock table {\n  use leg as l1\n  use leg as l2\n  node top\n  top -> l1.foot\n}\nuse table as t`);
    expect(d.nodes.map((n) => n.id).sort()).toEqual(["t.l1.foot", "t.l2.foot", "t.top"]);
    expect(d.links.map((l) => `${l.from}>${l.to}`)).toEqual(["t.top>t.l1.foot"]);
  });

  it("says what is wrong, with its line, and draws the rest", () => {
    expect(errs("node a\nuse ghost as g")).toEqual(['2 no block called "ghost"']);
    expect(errs(`${pump}\nuse ghost as g`)).toEqual(['6 no block called "ghost": the blocks here are pump']);
    expect(errs("block a {\n  use b as x\n}\nblock b {\n  use a as y\n}\nuse a as top")).toEqual(['7 in block "a", its line 1: in block "b", its line 1: block "a" uses itself (a → b → a)']);
    expect(errs("block me {\n  use me as again\n}\nuse me as m")).toEqual(['4 in block "me", its line 1: block "me" uses itself (me → me)']);
    expect(errs('block tag {\n  node t "{label}"\n}\nuse tag as x')).toEqual(['4 "{label}" in block "tag" has no value: write label=… on this line, or a default on the block line']);
    expect(errs("block open {\n  node a")).toEqual(['1 block "open" is not closed with }']);
    expect(errs("block x\nnode a")).toEqual(["1 block x opens with { at the end of its line, and closes with } on a line of its own"]);
    expect(errs(`${pump}\nuse pump as p\nnode z\nz -> p.nothing`)).toEqual(['8 no node called "p.nothing"']);
    expect(errs("node a\na -> a.x")).toEqual(['2 "x" is not a side: use n, e, s, w, or a table row like e2']);
    const r = parseFlow("node a\nuse ghost as g\nnode b\na -> b");
    expect(r.diagram.nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(r.diagram.links).toHaveLength(1);
  });

  it("uses blocks from an imported file, and says when the file is missing", () => {
    const parts = parseFlow(pump).diagram.blocks;
    const library = new Map<string, FlowBlock>(parts.map((b) => [b.name, { ...b, file: "parts.flow" }]));
    const d = clean("import parts.flow\nuse pump as p1", { library });
    expect(d.imports).toEqual([{ file: "parts.flow", line: 1 }]);
    expect(d.nodes.map((n) => n.id)).toEqual(["p1.motor", "p1.valve"]);
    expect(errs("import parts.flow\nnode a", { missing: new Set(["parts.flow"]) })).toEqual(['1 there is no file called "parts.flow" next to this document']);
    expect(errs("import parts")).toEqual(["1 import names a .flow file: import parts.flow"]);
  });
});

describe("flow blocks: changing the text", () => {
  it("reads and writes a block's own lines", () => {
    const text = `node x\n${pump}\nuse pump as p1`;
    expect(blockBody(text, "pump")).toBe('  node motor "Motor {n}" :motor\n  node valve "Valve" color={colour}\n  motor -> valve moving');
    const t = setBlockBody(text, "pump", '  node motor "Motor {n}" :motor\n  node valve');
    expect(t).toBe('node x\nblock pump "Pump {n}" n=1 colour=teal {\n  node motor "Motor {n}" :motor\n  node valve\n}\nuse pump as p1');
    expect(blockBody("node a", "none")).toBeNull();
  });

  it("renames a block and every use of it, inside other blocks too", () => {
    const text = `${pump}\nblock station {\n  use pump as inner\n}\nuse pump as p1\nuse station as s1\n// use pump as words in a comment stay`;
    const t = renameBlock(text, "pump", "impeller");
    expect(t).toBe(text.replace("block pump", "block impeller").replace("  use pump as inner", "  use impeller as inner").replace("use pump as p1", "use impeller as p1"));
    clean(t);
    // Not to a name that is taken.
    expect(renameBlock(text, "pump", "station")).toBe(text);
  });

  it("places a block, moves a placement, and sets its values", () => {
    const a = addUse(pump, "pump", { x: 40.4, y: 10 });
    expect(a.id).toBe("pump");
    expect(a.text.split("\n").at(-1)).toBe("use pump as pump at 40,10");
    const b = moveNodes(a.text, new Map([["pump", { x: 100, y: 60 }], ["pump.motor", { x: 1, y: 1 }]]));
    expect(b.split("\n").at(-1)).toBe("use pump as pump at 100,60");
    const c = setUseValue(b, "pump", "n", "7");
    expect(c.split("\n").at(-1)).toBe("use pump as pump at 100,60 n=7");
    expect(setUseValue(c, "pump", "colour", "dark blue").split("\n").at(-1)).toBe('use pump as pump at 100,60 n=7 colour="dark blue"');
    expect(setUseValue(c, "pump", "n", null).split("\n").at(-1)).toBe("use pump as pump at 100,60");
    expect(clean(c).nodes.find((n) => n.id === "pump.motor")?.text).toBe("Motor 7");
  });

  it("makes a block of a selection, placed where it was, with links from outside kept", () => {
    const text = ['node in "In" at 0,0', 'node a "A" at 100,40', 'node b "B" at 200,40', 'node out "Out" at 300,0', "in -> a -> b -> out", 'step "Middle": a b'].join("\n");
    const r = makeBlock(text, ["a", "b"], "stage");
    expect(r.block).toBe("stage");
    expect(r.id).toBe("stage1");
    expect(r.text).toBe(['node in "In" at 0,0', "use stage as stage1 at 100,40", 'node out "Out" at 300,0', "in -> stage1.a", "stage1.b -> out", 'step "Middle": stage1', "block stage {", '  node a "A" at 0,0', '  node b "B" at 100,0', "  a -> b", "}"].join("\n"));
    const d = clean(r.text);
    expect(d.nodes.filter((n) => n.inside).map((n) => [n.id, n.x, n.y])).toEqual([
      ["stage1.a", 100, 40],
      ["stage1.b", 200, 40],
    ]);
    expect(d.links.map((l) => `${l.from}>${l.to}`)).toEqual(["in>stage1.a", "stage1.b>out", "stage1.a>stage1.b"]);
  });
});

describe("flow blocks: in the editor", () => {
  function fileTab(text: string) {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const state = { text };
    const edits: EditHost = {
      read: async () => state.text,
      propose: async (_el, req) => {
        const c = req.changes[0]!;
        const bytes = enc.encode(state.text);
        state.text = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
        return true;
      },
    };
    const page = document.createElement("div");
    page.setAttribute("data-self-flow-file", "");
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = text;
    page.append(el);
    document.body.append(page);
    createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined, edits });
    return { state, el };
  }
  const q = (el: ParentNode, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const click = (el: HTMLElement, id: string) => {
    const g = q(el, id)!;
    g.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
  };

  it("lists the blocks in the library, drawn small, and places one", async () => {
    const t = fileTab(`${pump}\nnode tank`);
    const item = q(t.el, "flow-block-pump")!;
    expect(item.querySelector("svg.selfp-fle-thumb")).not.toBeNull();
    item.click();
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("use pump as pump");
    expect(q(t.el, "flow-node-pump.motor")).not.toBeNull();
  });

  it("selects a placement as one thing, and changes its values in the strip", async () => {
    const t = fileTab(`${pump}\nuse pump as p1`);
    click(t.el, "flow-node-p1.motor");
    expect(q(t.el, "flow-group-p1")?.classList.contains("is-selected")).toBe(true);
    expect(q(t.el, "flow-inspector")?.textContent).toContain("block pump");
    const n = q(t.el, "flow-prop-value-n") as HTMLInputElement;
    expect(n.placeholder).toBe("1");
    n.value = "4";
    n.dispatchEvent(new Event("change"));
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("use pump as p1 n=4");
    expect(q(t.el, "flow-node-p1.motor")?.getAttribute("aria-label")).toContain("Motor 4");
    expect(q(t.el, "flow-inspector")?.lastElementChild?.getAttribute("data-testid")).toBe("flow-prop-delete");
  });

  it("makes a block of the selection, as one undo step", async () => {
    const t = fileTab('node a "A" at 0,0\nnode b "B" at 100,0\nnode c "C" at 200,0\na -> b -> c');
    click(t.el, "flow-node-b");
    q(t.el, "flow-node-c")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, shiftKey: true }));
    q(t.el, "flow-tool-make-block")!.click();
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0\nuse part as part1 at 100,0\na -> part1.b\nblock part {\n  node b "B" at 0,0\n  node c "C" at 100,0\n  b -> c\n}');
    expect(q(t.el, "flow-group-part1")?.classList.contains("is-selected")).toBe(true);
    q(t.el, "flow-tool-undo")!.click();
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0\nnode b "B" at 100,0\nnode c "C" at 200,0\na -> b -> c');
  });

  it("edits a block on its own, for every placement, and comes back", async () => {
    const t = fileTab(`${pump}\nuse pump as p1\nuse pump as p2`);
    q(t.el, "flow-node-p1.valve")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(q(t.el, "flow-block-editing")?.textContent).toBe("Editing block pump");
    // Only the block's own lines are on the canvas.
    expect(q(t.el, "flow-node-motor")).not.toBeNull();
    expect(q(t.el, "flow-node-p1.motor")).toBeNull();
    q(t.el, "flow-node-valve")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const input = q(t.el, "flow-text") as HTMLInputElement;
    input.value = "Tap";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(t.state.text).toContain('  node valve "Tap" color={colour}');
    q(t.el, "flow-tool-block-back")!.click();
    expect(q(t.el, "flow-block-editing")).toBeNull();
    expect(q(t.el, "flow-node-p2.valve")?.getAttribute("aria-label")).toContain("Tap");
    // Escape with nothing selected comes back too.
    q(t.el, "flow-node-p1.valve")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    q(t.el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(q(t.el, "flow-block-editing")).toBeNull();
  });

  it("moves a placement as one thing, writing at on its use line", async () => {
    const t = fileTab(`${pump}\nuse pump as p1 at 0,0\nnode far "Far" at 400,0`);
    const g = q(t.el, "flow-node-p1.motor")!;
    const vb = (t.el.querySelector(".selfp-fle-stage svg")?.getAttribute("viewBox") ?? "0 0").split(" ").map(Number);
    const at = (x: number, y: number) => ({ bubbles: true, button: 0, clientX: x - (vb[0] ?? 0), clientY: y - (vb[1] ?? 0) });
    const cx = Number(g.getAttribute("data-cx"));
    const cy = Number(g.getAttribute("data-cy"));
    g.dispatchEvent(new PointerEvent("pointerdown", at(cx, cy)));
    document.dispatchEvent(new PointerEvent("pointermove", at(cx + 50, cy + 30)));
    document.dispatchEvent(new PointerEvent("pointerup", at(cx + 50, cy + 30)));
    await settle();
    const lines = t.state.text.split("\n");
    expect(lines.at(-2)).toBe("use pump as p1 at 50,30");
    expect(lines.at(-1)).toBe('node far "Far" at 400,0');
    // The block's own lines are untouched.
    expect(t.state.text.startsWith(pump)).toBe(true);
  });

  it("renames a block from a placement's strip, and from the library, as one step", async () => {
    const t = fileTab(`${pump}\nuse pump as p1\nuse pump as p2`);
    click(t.el, "flow-node-p1.motor");
    q(t.el, "flow-tool-rename-block")!.click();
    let input = q(t.el, "flow-text") as HTMLInputElement;
    expect(input.value).toBe("pump");
    input.value = "impeller";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(t.state.text).toBe(`${pump.replace("block pump", "block impeller")}\nuse impeller as p1\nuse impeller as p2`);
    // From the library: double-click the name.
    q(t.el, "flow-block-impeller")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    input = q(t.el, "flow-text") as HTMLInputElement;
    input.value = "pump";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(t.state.text).toBe(`${pump}\nuse pump as p1\nuse pump as p2`);
    // Undo takes the last rename back in one step.
    q(t.el, "flow-tool-undo")!.click();
    await settle();
    expect(t.state.text).toContain("use impeller as p2");
  });

  it("offers the blocks in the page's editor too, and only when there are some", async () => {
    const h0 = { text: `${pump}\nnode tank` };
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const doc = () => `\`\`\`flow\n${h0.text}\n\`\`\`\n`;
    let file = doc();
    const edits: EditHost = {
      read: async () => file,
      propose: async (_el, req) => {
        const c = req.changes[0]!;
        const bytes = enc.encode(file);
        file = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
        return true;
      },
    };
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = h0.text;
    document.body.append(el);
    createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined, edits });
    q(el, "flow-edit")!.click();
    const tool = q(el, "flow-tool-blocks")!;
    expect(tool.hidden).toBe(false);
    tool.click();
    expect(tool.getAttribute("aria-expanded")).toBe("true");
    q(el, "flow-block-pump")!.click();
    await settle();
    expect(file).toContain("\nuse pump as pump\n");
    const plain = document.createElement("pre");
    plain.setAttribute("data-self-plugin", "flow");
    plain.textContent = "node a";
    document.body.append(plain);
    createFlowClient().hydrate(plain, { name: "flow", root: document, warnOnce: () => undefined, edits });
    q(plain, "flow-edit")!.click();
    expect(q(plain, "flow-tool-blocks")?.hidden).toBe(true);
  });

  it("deletes a placement with its links", async () => {
    const t = fileTab(`${pump}\nuse pump as p1\nnode tank\ntank -> p1.motor`);
    click(t.el, "flow-node-p1.motor");
    q(t.el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    await settle();
    expect(t.state.text).toBe(`${pump}\nnode tank`);
  });
});

describe("flow blocks: shown elsewhere", () => {
  it("reads the imports of a diagram it shows, next to that diagram's file", async () => {
    const asked: string[] = [];
    const host: FlowHost = {
      readFile: async (_el, path) => {
        asked.push(path);
        if (path === "plant/main.flow") return { key: path, text: "import parts.flow\nuse pump as p1\nview all at -50,-50 size 600x400" };
        if (path === "plant/parts.flow") return { key: path, text: pump };
        return null;
      },
    };
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = "from plant/main.flow view all";
    document.body.append(el);
    createFlowClient(host).hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
    await settle();
    expect(asked).toEqual(["plant/main.flow", "plant/parts.flow"]);
    expect(el.querySelector(".selfp-card-error")).toBeNull();
    expect(el.querySelectorAll(".selfp-fl-node")).toHaveLength(2);
  });
});

describe("flow blocks: drawn", () => {
  it("draws each placement as a framed group with its parts", () => {
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = `${pump}\nuse pump as p1\nuse pump as p2 n=2`;
    document.body.append(el);
    createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
    expect(el.querySelectorAll(".selfp-fl-group")).toHaveLength(2);
    expect(el.querySelector('[data-id="p2.motor"]')?.getAttribute("aria-label")).toContain("Motor 2");
    expect(el.querySelector(".selfp-card-error")).toBeNull();
  });

  it("reads imported blocks through the host before drawing", async () => {
    const host: FlowHost = { readFile: async (_el, path) => (path === "parts.flow" ? { key: "parts.flow", text: pump } : null) };
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = "import parts.flow\nuse pump as p1\nimport gone.flow";
    document.body.append(el);
    const ctx: HydrateContext = { name: "flow", root: document, warnOnce: () => undefined };
    createFlowClient(host).hydrate(el, ctx);
    await settle();
    expect(el.querySelectorAll(".selfp-fl-node")).toHaveLength(2);
    expect(el.querySelector(".selfp-card-error")?.textContent).toContain('Line 3: there is no file called "gone.flow" next to this document.');
    void ({} as EditHost);
  });
});
