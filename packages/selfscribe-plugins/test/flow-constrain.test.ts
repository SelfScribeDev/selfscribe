// @vitest-environment happy-dom
// `flow` keep rules: lines that hold boxes in a row, a column, beside or above each other, the
// same size, or centred, applied after layout; and the editor writing and showing them.

import { afterEach, describe, expect, it } from "vitest";
import type { EditHost, HydrateContext } from "selfscribe/client";
import { parseFlow } from "../src/client/flow-parse.js";
import { layoutFlow, type Box } from "../src/client/flow-layout.js";
import { applyState } from "../src/client/flow-state.js";
import { guidePath, keepWords, tiedTo, ties } from "../src/client/flow-constrain.js";
import { addKeep, keepOfArrange, removeKeep, removeNode, writtenKeeps } from "../src/client/flow-edit.js";
import { createFlowClient } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});

const read = (text: string) => parseFlow(text);
const clean = (text: string) => {
  const r = read(text);
  expect(r.errors, text).toEqual([]);
  return r.diagram;
};
const boxes = (text: string) => layoutFlow(clean(text)).nodes;
const mid = (b: Box | undefined) => ({ x: (b?.x ?? 0) + (b?.w ?? 0) / 2, y: (b?.y ?? 0) + (b?.h ?? 0) / 2 });

describe("flow keep rules: reading", () => {
  it("reads each rule, the first name staying", () => {
    const d = clean(["node a", "node b", "node c", "node e", "node f", "keep a b c in-a-row gap=40", "keep a left-of e", "keep a e same-width", "keep e centered-on f"].join("\n"));
    expect(d.keeps.map((k) => [k.rule, k.ids.join(" "), k.gap, k.line])).toEqual([
      ["in-a-row", "a b c", 40, 6],
      ["left-of", "a e", undefined, 7],
      ["same-width", "a e", undefined, 8],
      ["centred-on", "e f", undefined, 9],
    ]);
  });

  it("reads the guide's example cleanly, and holds it", () => {
    const n = boxes(['node web "Browser" at 0,0', 'node api "API" at 200,30', 'node db "Orders" at 400,10', 'node log "Log" at 200,160', "keep web api db in-a-row gap=60", "keep api above log"].join("\n"));
    expect(mid(n.get("db")).y).toBeCloseTo(mid(n.get("web")).y, 0);
    expect((n.get("api") as Box).x).toBe((n.get("web") as Box).x + (n.get("web") as Box).w + 60);
  });

  it("says which name and which word it does not know, on its line", () => {
    expect(read("node a\nnode b\nkeep a x in-a-row").errors).toEqual([{ line: 3, message: 'keep names "x", which is not a box, a group or a placement here' }]);
    expect(read("node a\nnode b\nkeep a b in-row").errors[0]?.message).toMatch(/^"in-row" is not a keep rule: a keep line ends in in-a-row/);
    expect(read("node a\nnode b\nkeep a b left-of").errors[0]?.message).toBe("write it with one name each side: keep a left-of b");
    expect(read("node a\nnode b\nkeep a in-a-row").errors[0]?.message).toBe("write two or more names, then the rule: keep a b in-a-row");
    expect(read("node a\nnode b\nkeep a b same-size gap=4").errors[0]?.message).toBe("gap= goes with in-a-row, in-a-column, left-of, right-of, beside, above and below, not same-size");
    expect(read("node a\ngroup g {\n  node b\n}\nkeep a g same-size").errors[0]?.message).toBe('same-size works on boxes, and "g" is a group');
    expect(read("node a\nkeep a a in-a-row").errors[0]?.message).toBe('keep names "a" twice');
  });

  it("names both lines of two rules that pull against each other, and keeps the first", () => {
    const clash = read("node a\nnode b\nnode c\nkeep a b in-a-row\nkeep c b in-a-row");
    expect(clash.errors).toEqual([{ line: 5, message: 'this rule and the one on line 4 both set where "b" goes up and down: keep one of them' }]);
    expect(clash.diagram.keeps.map((k) => k.line)).toEqual([4]);
    const loop = read("node a\nnode b\nkeep a left-of b\nkeep b left-of a");
    expect(loop.errors[0]).toEqual({ line: 4, message: 'this rule and the one on line 3 pull against each other: "a" and "b" would each follow the other. Keep one of them' });
    // Across and up and down are different things: a row and a gap beside it go together.
    expect(read("node a\nnode b\nkeep a b in-a-row\nkeep a left-of b gap=30").errors).toEqual([]);
  });

  it("brings a block's own rules into each placement, under the placement's name", () => {
    const d = clean(['block pump {', "  node motor", "  node valve", "  keep motor valve in-a-row", "}", "use pump as p1 at 0,0", "use pump as p2 at 0,200", "keep p1 p2 in-a-column"].join("\n"));
    expect(d.keeps.map((k) => [k.ids.join(" "), k.line])).toEqual([
      ["p1 p2", 8],
      ["p1.motor p1.valve", 6],
      ["p2.motor p2.valve", 7],
    ]);
  });
});

describe("flow keep rules: the solver", () => {
  it("puts the middles of a row on one line, and spaces it with gap=", () => {
    const n = boxes(['node a "A" at 0,0', 'node b "Tall\\nbox" at 200,90', 'node c "C" at 400,-30', "keep a b c in-a-row"].join("\n"));
    expect(mid(n.get("b")).y).toBeCloseTo(mid(n.get("a")).y, 0);
    expect(mid(n.get("c")).y).toBeCloseTo(mid(n.get("a")).y, 0);
    const g = boxes(['node a at 0,0', 'node b at 500,0', 'node c at 900,50', "keep a b c in-a-row gap=30"].join("\n"));
    const [a, b, c] = ["a", "b", "c"].map((id) => g.get(id) as Box) as [Box, Box, Box];
    expect(b.x - (a.x + a.w)).toBe(30);
    expect(c.x - (b.x + b.w)).toBe(30);
  });

  it("lines up a column, keeps a gap beside and below, sizes and centres", () => {
    const col = boxes(["node a at 0,0", 'node b "Wider box" at 37,100', "keep a b in-a-column"].join("\n"));
    expect(mid(col.get("b")).x).toBeCloseTo(mid(col.get("a")).x, 0);
    // left-of without gap= is at least 40 away, and leaves a farther box alone.
    const near = boxes(["node a at 0,0", "node b at 10,0", "keep a left-of b"].join("\n"));
    expect((near.get("b") as Box).x - ((near.get("a") as Box).x + (near.get("a") as Box).w)).toBe(40);
    const far = boxes(["node a at 0,0", "node b at 600,0", "keep a left-of b"].join("\n"));
    expect((far.get("b") as Box).x - (far.get("a") as Box).x).toBe(600);
    const below = boxes(["node a at 0,0", "node b at 0,0", "keep a above b gap=20"].join("\n"));
    expect((below.get("b") as Box).y - ((below.get("a") as Box).y + (below.get("a") as Box).h)).toBe(20);
    const size = boxes(['node a "A much longer name" at 0,0', "node b at 300,0", "node c at 0,200", "keep a b same-size", "keep a c same-height"].join("\n"));
    expect([(size.get("b") as Box).w, (size.get("b") as Box).h]).toEqual([(size.get("a") as Box).w, (size.get("a") as Box).h]);
    expect((size.get("c") as Box).h).toBe((size.get("a") as Box).h);
    expect((size.get("c") as Box).w).not.toBe((size.get("a") as Box).w);
    const c = boxes(['node a "Big box" at 0,0 size 200x120', "node b at 500,500", "keep a centred-on b"].join("\n"));
    expect(mid(c.get("b"))).toEqual(mid(c.get("a")));
  });

  it("follows a chain of rules to the end in its few passes", () => {
    const n = boxes(["node a at 0,0", "node b at 300,77", "node c at 0,300", "keep a b in-a-row", "keep b above c gap=10"].join("\n"));
    expect(mid(n.get("b")).y).toBeCloseTo(mid(n.get("a")).y, 0);
    expect((n.get("c") as Box).y).toBe((n.get("b") as Box).y + (n.get("b") as Box).h + 10);
  });

  it("moves a group with everything in it, and placements of a block too", () => {
    const g = layoutFlow(clean(["node a at 0,0", "group g {", "  node b at 300,300", "  node c at 380,300", "}", "keep a left-of g gap=20"].join("\n")));
    const a = g.nodes.get("a") as Box;
    const gb = g.groups.get("g") as Box;
    expect(gb.x - (a.x + a.w)).toBe(20);
    expect((g.nodes.get("c") as Box).x - (g.nodes.get("b") as Box).x).toBe(80);
    const p = layoutFlow(clean(["block pump {", "  node motor at 0,0", "  node valve at 100,37", "  keep motor valve in-a-row", "}", "use pump as p1 at 0,0", "use pump as p2 at 300,90", "keep p1 p2 in-a-row"].join("\n")));
    expect(mid(p.nodes.get("p1.valve")).y).toBeCloseTo(mid(p.nodes.get("p1.motor")).y, 0);
    expect(mid(p.groups.get("p2")).y).toBeCloseTo(mid(p.groups.get("p1")).y, 0);
  });

  it("holds the positions a state gives to the rules too", () => {
    // The state moves b out of the row, and a down: b comes back into a's row.
    const d = clean(["node a at 0,0", "node b at 200,0", "node c at 0,300", "keep a b in-a-row", "state low {", "  a at 0,150", "  b at 200,40", "}"].join("\n"));
    const n = layoutFlow(applyState(d, "low")).nodes;
    expect(mid(n.get("b")).y).toBeCloseTo(mid(n.get("a")).y, 0);
    expect((n.get("c") as Box).y - (n.get("b") as Box).y).toBe(150);
  });

  it("knows what moves together and draws a guide for each rule", () => {
    const d = clean(["node a at 0,0", "node b at 200,0", "node c at 400,0", "node e at 0,300", "group g {", "  node f at 300,300", "}", "keep a b in-a-row", "keep b g in-a-row", "keep a e same-size"].join("\n"));
    expect(tiedTo(d, ["a"]).sort()).toEqual(["b", "f"]);
    expect(tiedTo(d, ["c"])).toEqual([]);
    expect(ties(d.keeps[0]!)).toEqual([{ id: "b", from: "a", prop: "y" }]);
    const lay = layoutFlow(d);
    const at = (id: string) => lay.nodes.get(id) ?? lay.groups.get(id);
    for (const k of d.keeps) expect(guidePath(k, at)).toMatch(/^M/);
    expect(guidePath(d.keeps[0]!, () => undefined)).toBe("");
    expect(keepWords(d.keeps[0]!)).toBe("a and b in a row");
  });
});

describe("flow keep rules: text operations", () => {
  it("adds a rule after the last one, once, and takes it away by its line", () => {
    const t = "node a\nnode b\nnode c\nkeep a b in-a-row\nstep \"S\": a";
    const added = addKeep(t, ["a", "c"], "left-of", 30);
    expect(added).toBe("node a\nnode b\nnode c\nkeep a b in-a-row\nkeep a left-of c gap=30\nstep \"S\": a");
    expect(addKeep(added, ["a", "c"], "left-of", 30)).toBe(added);
    expect(addKeep("node a\r\nnode b", ["a", "b"], "same-size")).toBe("node a\r\nnode b\r\nkeep a b same-size");
    expect(removeKeep(added, 5)).toBe(t);
    // Not a keep line: nothing changes.
    expect(removeKeep(added, 1)).toBe(added);
    expect(writtenKeeps(parseFlow(added).diagram, added).map((k) => k.line)).toEqual([4, 5]);
  });

  it("takes a deleted node out of the rules, and a rule left with one name goes", () => {
    const t = "node a\nnode b\nnode c\nkeep a b c in-a-row gap=20\nkeep a left-of c";
    expect(removeNode(t, "c")).toBe("node a\nnode b\nkeep a b in-a-row gap=20");
  });

  it("turns middles and spreads into rules, from the top or the left", () => {
    const bs = new Map([
      ["b", { x: 200, y: 0, w: 80, h: 40 }],
      ["a", { x: 0, y: 0, w: 80, h: 40 }],
      ["c", { x: 420, y: 0, w: 80, h: 40 }],
    ]);
    expect(keepOfArrange(bs, "middle")).toEqual({ ids: ["a", "b", "c"], rule: "in-a-row" });
    expect(keepOfArrange(bs, "across")).toEqual({ ids: ["a", "b", "c"], rule: "in-a-row", gap: 130 });
    expect(keepOfArrange(bs, "center")?.rule).toBe("in-a-column");
    expect(keepOfArrange(bs, "left")).toBeNull();
  });
});

// ------------------------------------------------------------------ the editor

const FENCE = "```";
function host(body: string) {
  const state = { text: `# T\n\n${FENCE}flow\n${body}\n${FENCE}\n` };
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const edits: EditHost = {
    read: async () => state.text,
    propose: async (_el, req) => {
      const c = req.changes[0]!;
      const b = enc.encode(state.text);
      state.text = dec.decode(b.slice(0, c.from)) + c.insert + dec.decode(b.slice(c.to));
      return true;
    },
  };
  const block = () => state.text.slice(state.text.indexOf(`${FENCE}flow\n`) + 8, state.text.lastIndexOf(`\n${FENCE}`));
  return { state, edits, block };
}
function mount(body: string, edits: EditHost): HTMLElement {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "flow");
  el.textContent = body;
  document.body.append(el);
  const ctx: HydrateContext = { name: "flow", root: document, warnOnce: () => undefined, edits };
  void createFlowClient().hydrate(el, ctx);
  return el;
}
const q = (el: ParentNode, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const view = (el: ParentNode) => (el.querySelector(".selfp-fle-stage svg")?.getAttribute("viewBox") ?? "0 0 0 0").split(" ").map(Number);
function centre(el: HTMLElement, id: string) {
  const g = q(el, `flow-node-${id}`)!;
  const [vx, vy] = view(el);
  return { clientX: Number(g.getAttribute("data-cx")) - (vx ?? 0), clientY: Number(g.getAttribute("data-cy")) - (vy ?? 0) };
}
const pointer = (type: string, at: { clientX: number; clientY: number }, extra: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, button: 0, ...at, ...extra });
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};
const pick = (el: HTMLElement, id: string, shiftKey = false) => {
  q(el, `flow-node-${id}`)!.dispatchEvent(pointer("pointerdown", centre(el, id), { shiftKey }));
  document.dispatchEvent(pointer("pointerup", centre(el, id)));
};

describe("flow keep rules: the editor", () => {
  it("lines up and keeps it, lists the rule with a remove button, and shows its guide", async () => {
    const body = ["node a at 0,0", "node b at 200,40", "node c at 400,90"].join("\n");
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    pick(el, "a");
    pick(el, "b", true);
    pick(el, "c", true);
    const keep = q(el, "flow-tool-keep") as HTMLButtonElement;
    expect(keep.getAttribute("aria-pressed")).toBe("false");
    keep.click();
    expect(keep.getAttribute("aria-pressed")).toBe("true");
    q(el, "flow-tool-align-middle")!.click();
    await settle();
    expect(h.block().split("\n").at(-1)).toBe("keep a b c in-a-row");
    // The rule is in the strip, and its guide on the canvas, while its boxes are selected.
    const chip = q(el, "flow-keep-1") as HTMLButtonElement;
    expect(chip.getAttribute("aria-label")).toBe("Stop keeping a, b and c in a row");
    expect(q(el, "flow-guide-1")?.getAttribute("d")).toMatch(/^M[-\d.]+,[-\d.]+H[-\d.]+$/);
    chip.click();
    await settle();
    expect(h.block()).not.toContain("keep");
  });

  it("moves the things a rule ties to the one dragged", async () => {
    const body = ["node a at 0,0", "node b at 200,0", "node c at 0,200", "keep a b in-a-row"].join("\n");
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    const c0 = centre(el, "b");
    q(el, "flow-node-b")!.dispatchEvent(pointer("pointerdown", c0));
    document.dispatchEvent(pointer("pointermove", { clientX: c0.clientX + 40, clientY: c0.clientY + 60 }));
    // While dragging, a goes with b.
    const live = centre(el, "a");
    expect(live.clientY).toBeCloseTo(centre(el, "b").clientY, 0);
    document.dispatchEvent(pointer("pointerup", { clientX: c0.clientX + 40, clientY: c0.clientY + 60 }));
    await settle();
    const lines = h.block().split("\n");
    expect(lines).toContain("node a at 40,60");
    expect(lines).toContain("node b at 240,60");
    expect(lines).toContain("node c at 0,200");
  });
});
