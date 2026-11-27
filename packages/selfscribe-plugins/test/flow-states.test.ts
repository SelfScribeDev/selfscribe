// @vitest-environment happy-dom
// `flow` states: named sets of differences, shown by `set state=`, a view, a step or the
// machine, gliding from one to the next; and edited by writing into the state's lines.

import { afterEach, describe, expect, it } from "vitest";
import type { EditHost } from "selfscribe/client";
import { parseFlow } from "../src/client/flow-parse.js";
import { addState, clearStateValue, intoState, moveNodes, removeLink, removeNode, removeState, renameState, setNodeColor, setStateValue } from "../src/client/flow-edit.js";
import { applyState, glideAt, glidePlan, stateAtStep } from "../src/client/flow-state.js";
import { createFlowClient } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};
const clean = (text: string) => {
  const r = parseFlow(text);
  expect(r.errors, text).toEqual([]);
  return r.diagram;
};

const shop = [
  'node lamp "Lamp" :lamp at 0,0',
  'node door "Door" at 100,0',
  'node guard "Guard" :person at 200,0',
  'node sw "Switch" :switch at 0,80',
  'node sign "Open" at 100,80',
  "door -> guard",
  'state night "At night" {',
  "  lamp color=yellow",
  "  door at 120,40",
  "  guard hidden",
  "  sw closed",
  '  sign "Closed"',
  "}",
].join("\n");

describe("flow states: the words", () => {
  it("reads a state, one thing a line", () => {
    const d = clean(shop);
    expect(d.states).toEqual([
      {
        name: "night",
        title: "At night",
        line: 7,
        end: 13,
        items: [
          { id: "lamp", line: 8, color: "yellow" },
          { id: "door", line: 9, x: 120, y: 40 },
          { id: "guard", line: 10, hidden: true },
          { id: "sw", line: 11, closed: true },
          { id: "sign", line: 12, text: "Closed" },
        ],
      },
    ]);
  });

  it("is used by set, views, steps and nothing else", () => {
    const d = clean(`${shop}\nset state=night\nview v at 0,0 size 200x100 state=night\nstep "Night falls": state=night\nstep state=night`);
    expect(d.state).toBe("night");
    expect(d.views[0]?.state).toBe("night");
    expect(d.steps.map((s) => [s.text, s.state])).toEqual([["Night falls", "night"], ["", "night"]]);
  });

  it("says what is wrong, with its line", () => {
    const errs = (t: string) => parseFlow(t).errors.map((e) => `${e.line} ${e.message}`);
    expect(errs('node a\nstate s {\n  ghost color=red\n}')).toEqual(['3 no node called "ghost" for state "s"']);
    expect(errs("node a\nstate s {\n  a wobble\n}")).toEqual(['3 unexpected "wobble": a state line can say at X,Y, size WxH, color=…, motion=…, hidden, shown, open, closed or "text"']);
    expect(errs("node a\nset state=day")).toEqual(['2 there is no state called "day"']);
    expect(errs(`${shop}\nstep "x": state=day`)).toEqual(['14 there is no state called "day": the states here are night']);
    expect(errs("node a\nstate s {\n  a hidden")).toEqual(['2 state "s" is not closed with }']);
  });
});

describe("flow states: applied", () => {
  it("moves, hides, colours, renames and flips", () => {
    const d = applyState(clean(shop), "night");
    expect(d.nodes.map((n) => n.id)).toEqual(["lamp", "door", "sw", "sign"]);
    expect(d.nodes.find((n) => n.id === "lamp")?.color).toBe("yellow");
    expect(d.nodes.find((n) => n.id === "door")).toMatchObject({ x: 120, y: 40 });
    expect(d.nodes.find((n) => n.id === "sw")?.shape).toBe("switch-closed");
    expect(d.nodes.find((n) => n.id === "sign")?.text).toBe("Closed");
    // A hidden thing takes its links with it; the diagram as written is untouched.
    expect(d.links).toHaveLength(0);
    expect(applyState(clean(shop), null).nodes).toHaveLength(5);
  });

  it("changes a link written as the link is: colour, dash, motion, words and hidden", () => {
    const text = [
      'node web "Web"',
      'node api "API"',
      'node db "Orders" :database',
      'node log "Log"',
      'web -> api "asks"',
      "api -> db",
      "db -> log moving",
      "state busy {",
      '  web -> api color=red dashed moving "asks again"',
      "  db -> api dash=dotted moving=fast",
      "  db -> log still",
      "  api -> db -> log color=green",
      "}",
      "state quiet {",
      "  api -- db hidden",
      "}",
    ].join("\n");
    const d = clean(text);
    expect(d.states[0]?.links?.map((l) => [l.from, l.to, l.ids.join(" ")])).toEqual([
      ["web", "api", "l1"],
      ["db", "api", "l2"],
      ["db", "log", "l3"],
      ["api", "db", "l2"],
      ["db", "log", "l3"],
    ]);
    const busy = applyState(d, "busy");
    const link = (x: typeof busy, id: string) => x.links.find((L) => L.id === id);
    expect(link(busy, "l1")).toMatchObject({ color: "red", dash: "dashed", moving: "on", text: "asks again" });
    // Written the other way round, it finds the link all the same; a later line adds to it.
    expect(link(busy, "l2")).toMatchObject({ dash: "dotted", moving: "fast", color: "green" });
    expect(link(busy, "l3")).toMatchObject({ moving: "off", color: "green" });
    // Hidden: gone in that state, the boxes stay; the diagram as written is untouched.
    const quiet = applyState(d, "quiet");
    expect(quiet.links.map((L) => L.id)).toEqual(["l1", "l3"]);
    expect(quiet.nodes).toHaveLength(4);
    expect(d.links.find((L) => L.id === "l1")).toMatchObject({ dash: "solid", text: "asks" });
  });

  it("draws a link as its state has it, and says when the link is not there", async () => {
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = 'node a "A"\nnode b "B"\na -> b\nset state=s\nstate s {\n  a -> b color=orange dashed moving\n}';
    document.body.appendChild(el);
    await createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
    await settle();
    const line = el.querySelector(".selfp-fl-link") as Element;
    expect(line.classList.contains("is-dashed")).toBe(true);
    expect(line.classList.contains("is-moving")).toBe(true);
    expect(line.classList.contains("selfp-fl-orange")).toBe(true);
    const errs = (t: string) => parseFlow(t).errors.map((e) => `${e.line} ${e.message}`);
    expect(errs("node a\nnode b\nnode c\na -> b\nstate s {\n  a -> c red\n}")).toEqual([
      '6 unexpected "red": a link in a state can say color=…, dashed, dotted, solid, moving (or moving=slow, fast), still, hidden, shown or "text"',
      '6 state "s" changes the link between "a" and "c", and there is no link between them: write it in the diagram first, like a -> c',
    ]);
    expect(errs("node a\nnode b\na -> b\nstate s {\n  a -> ghost hidden\n}")).toEqual(['5 no node called "ghost" for state "s"']);
    expect(errs("node a\nnode b\na -> b\nstate s {\n  a -> b color=blue\n}")[0]).toContain("is not a colour here: use accent, green");
  });

  it("loses the state lines of a box or a link taken away in the editor", () => {
    const text = 'node a\nnode b\nnode c\na -> b\nb -> c\nstate s {\n  c color=red\n  a -> b dashed\n  b -> c hidden\n}';
    const noC = removeNode(text, "c");
    expect(noC).toContain("  a -> b dashed");
    expect(noC).not.toContain("c color=red");
    expect(noC).not.toContain("b -> c hidden");
    clean(noC);
    const noLink = removeLink(text, clean(text).links[0]!.id);
    expect(noLink).not.toContain("a -> b dashed");
    expect(noLink).toContain("  b -> c hidden");
    clean(noLink);
  });

  it("knows the state of each step", () => {
    const d = clean(`${shop}\nstep "Day": door\nstep "Night": state=night\nstep "Still night": sign`);
    expect([1, 2, 3].map((k) => stateAtStep(d, k))).toEqual([null, "night", "night"]);
  });

  it("glides the boxes that moved, eased, and no others", () => {
    const plan = glidePlan(
      new Map([
        ["a", { x: 0, y: 0 }],
        ["b", { x: 10, y: 10 }],
      ]),
      new Map([
        ["a", { x: 100, y: 40 }],
        ["b", { x: 10, y: 10 }],
        ["c", { x: 5, y: 5 }],
      ]),
    );
    expect(plan).toEqual([{ id: "a", from: { x: 0, y: 0 }, to: { x: 100, y: 40 } }]);
    const g = plan[0]!;
    expect(glideAt(g, 0)).toEqual({ x: 0, y: 0 });
    expect(glideAt(g, 0.5)).toEqual({ x: 50, y: 20 });
    expect(glideAt(g, 1)).toEqual({ x: 100, y: 40 });
    expect(glideAt(g, 0.25).x).toBeLessThan(25);
  });
});

describe("flow states: changing the text", () => {
  it("adds a state, writes and clears what it says", () => {
    const a = addState("node a\nnode b", "At night");
    expect(a).toEqual({ text: 'node a\nnode b\nstate at-night "At night" {\n}', name: "at-night" });
    let t = setStateValue(a.text, "at-night", "a", { color: "red" });
    expect(t.endsWith('state at-night "At night" {\n  a color=red\n}')).toBe(true);
    t = setStateValue(t, "at-night", "a", { at: { x: 10, y: 20 } });
    t = setStateValue(t, "at-night", "a", { color: "green" });
    expect(t).toContain("  a at 10,20 color=green\n");
    t = setStateValue(t, "at-night", "b", { hidden: true });
    t = setStateValue(t, "at-night", "b", { hidden: false });
    expect(t).toContain("  b shown\n");
    expect(clearStateValue(t, "at-night", "b", "hidden")).not.toContain("  b");
    expect(clearStateValue(t, "at-night", "a", "color")).toContain("  a at 10,20\n");
    clean(t);
  });

  it("renames a state everywhere it is named, and removes it with its uses", () => {
    const t = `${shop}\nset state=night direction=LR\nview v at 0,0 size 200x100 state=night\nstep "Night falls": state=night`;
    const r = renameState(t, "night", "dark");
    expect(r).toContain('state dark "At night" {');
    expect(r).toContain("set state=dark direction=LR");
    expect(r).toContain("view v at 0,0 size 200x100 state=dark");
    expect(r).toContain('step "Night falls": state=dark');
    clean(r);
    const x = removeState(t, "night");
    expect(x).not.toContain("state");
    expect(x).toContain("set direction=LR");
    expect(x).toContain('step "Night falls":');
    expect(removeState(`node a\nstate s {\n}\nset state=s`, "s")).toBe("node a");
  });

  it("writes a change into a state instead of the diagram, and drops what matches it", () => {
    const base = 'node a "A" at 0,0\nnode b "B" at 100,0\nstate s {\n  b color=red\n}';
    // A move and a colour, made as if to the diagram.
    const moved = setNodeColor(moveNodes(base, new Map([["a", { x: 40, y: 20 }]])), "a", "green");
    const t = intoState(base, moved, "s");
    expect(t).toBe('node a "A" at 0,0\nnode b "B" at 100,0\nstate s {\n  b color=red\n  a at 40,20 color=green\n}');
    // Moving it back where the diagram has it: the state no longer says it.
    const back = intoState(t, moveNodes(t, new Map([["a", { x: 0, y: 0 }]])), "s");
    expect(back).toContain("  a color=green\n");
  });
});

describe("flow states: the reader", () => {
  const mount = (body: string) => {
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = body;
    document.body.append(el);
    createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
    return el;
  };
  const at = (el: Element, id: string) => el.querySelector(`.selfp-fl-node[data-id="${id}"]`)?.getAttribute("transform");

  it("shows the diagram in its set state", () => {
    const el = mount(`${shop}\nset state=night`);
    expect(el.querySelector('[data-id="guard"]')).toBeNull();
    expect(el.querySelector('[data-id="sign"]')?.textContent).toContain("Closed");
  });

  it("moves into a step's state, and back", () => {
    const el = mount(`${shop}\nstep "Day": door\nstep "Night falls": state=night`);
    const day = at(el, "door");
    expect(el.querySelector('[data-id="guard"]')).not.toBeNull();
    (el.querySelector(".selfp-fl-step-btn.is-next") as HTMLButtonElement).click();
    expect(el.querySelector('[data-id="guard"]')).toBeNull();
    expect(at(el, "door")).not.toBe(day);
    // The step's own classes come back on the new boxes.
    expect(el.querySelector('[data-id="sign"]')?.classList.contains("is-later")).toBe(false);
    (el.querySelector(".selfp-fl-step-btn.is-prev") as HTMLButtonElement).click();
    expect(el.querySelector('[data-id="guard"]')).not.toBeNull();
  });

  it("shows a machine state's look while the machine is in it", async () => {
    const m = ['set start=idle', 'node idle "Idle"', 'node heating "Heating"', 'node coil "Coil" at 300,0', 'idle -> heating "on"', 'heating -> idle "off"', "state heating {", "  coil color=red", "}"].join("\n");
    const el = mount(m);
    expect(el.querySelector('[data-id="coil"]')?.classList.contains("selfp-fl-red")).toBe(false);
    (Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-m-event")).find((b) => b.textContent === "on") as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 520));
    expect(el.querySelector(".selfp-fl-m-state")?.textContent).toBe("Heating");
    expect(el.querySelector('[data-id="coil"]')?.classList.contains("selfp-fl-red")).toBe(true);
    // The machine's own marks are back on the new boxes.
    expect(el.querySelector('[data-id="heating"]')?.classList.contains("is-current")).toBe(true);
    (Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-m-event")).find((b) => b.textContent === "off") as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 520));
    expect(el.querySelector('[data-id="coil"]')?.classList.contains("selfp-fl-red")).toBe(false);
  });
});

describe("flow states: the editor", () => {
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

  it("adds a state, names it, edits it, and writes changes into it", async () => {
    const t = fileTab('node a "A" at 0,0\nnode b "B" at 100,0');
    q(t.el, "flow-tool-add-state")!.click();
    await settle();
    const input = q(t.el, "flow-text") as HTMLInputElement;
    input.value = "night";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0\nnode b "B" at 100,0\nstate night "State 1" {\n}');
    q(t.el, "flow-state-night")!.click();
    await settle();
    expect(q(t.el, "flow-state-editing")?.textContent).toBe("Editing state: State 1");
    // A colour from the strip goes into the state.
    q(t.el, "flow-node-a")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
    q(t.el, "flow-color-red")!.click();
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0\nnode b "B" at 100,0\nstate night "State 1" {\n  a color=red\n}');
    // Delete hides it there; the diagram keeps it.
    q(t.el, "flow-node-b")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
    q(t.el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    await settle();
    expect(t.state.text).toContain("  b hidden\n");
    expect(t.state.text).toContain('node b "B" at 100,0');
    expect(q(t.el, "flow-node-b")).toBeNull();
    expect(q(t.el, "flow-state-preview")).not.toBeNull();
    q(t.el, "flow-state-back")!.click();
    expect(q(t.el, "flow-state-editing")).toBeNull();
    expect(q(t.el, "flow-node-b")).not.toBeNull();
  });

  it("places the diagram first when it is laid out automatically", async () => {
    const t = fileTab("node a\nnode b\na -> b\nstate s {\n}");
    q(t.el, "flow-state-s")!.click();
    await settle();
    expect(t.state.text.split("\n").slice(0, 2).every((l) => / at -?\d+,-?\d+$/.test(l))).toBe(true);
    expect(q(t.el, "flow-state-editing")).not.toBeNull();
  });

  it("renames and deletes a state from the list", async () => {
    const t = fileTab(`${shop}\nset state=night`);
    q(t.el, "flow-state-night")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const input = q(t.el, "flow-text") as HTMLInputElement;
    input.value = "dark";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(t.state.text).toContain('state dark "At night" {');
    expect(t.state.text).toContain("set state=dark");
    q(t.el, "flow-state-dark-remove")!.click();
    await settle();
    expect(t.state.text).not.toContain("state");
  });
});
