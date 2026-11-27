// @vitest-environment happy-dom
// `flow` with `set keep=`: what the reader clicks (switches, the machine's state, the step) is
// kept as rows of a data block of the same document, with the smallest change each time.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EditHost, EditRequest } from "selfscribe/client";
import { parseFlow } from "../src/client/flow-parse.js";
import { createFlowClient } from "../src/client/flow.js";
import { forgetEditors } from "../src/client/flow-editor.js";
import { createKeepBlock, findDataBlock, forgetKept, keeperFor, keepTiming, keptValues, setKept, slotsOf } from "../src/client/flow-keep.js";

const enc = new TextEncoder();
const dec = new TextDecoder();
const bytes = (t: string) => enc.encode(t).length;

/** Applies a proposal's changes (UTF-8 offsets) to `text`, as the host does, checking each `expect`. */
function applied(text: string, req: Pick<EditRequest, "changes" | "within">): string {
  const b = enc.encode(text);
  let out = "";
  let pos = 0;
  for (const c of [...req.changes].sort((x, y) => x.from - y.from)) {
    expect(c.from >= req.within[0] && c.to <= req.within[1], "inside within").toBe(true);
    expect(dec.decode(b.slice(c.from, c.to))).toBe(c.expect);
    out += dec.decode(b.slice(pos, c.from)) + c.insert;
    pos = c.to;
  }
  return out + dec.decode(b.slice(pos));
}

beforeEach(() => {
  keepTiming.writeMs = 0;
});
afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
  keepTiming.writeMs = 450;
});
const settle = async (ms = 0) => {
  if (ms) await new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

// ------------------------------------------------------------------ the text

describe("flow keep: the data block's text", () => {
  const doc = ["# Panel", "", "```data panel as hidden", "name, value, note", 'kettle.power, closed, "the ""main"" one"', "kettle.state, idle", "```", "", "After."].join("\n");

  it("finds a block by name and reads its rows, quoted fields too", () => {
    const b = findDataBlock(doc, "panel");
    expect(b?.header).toBe(true);
    expect(b?.sep).toBe(", ");
    expect([...keptValues(b!)]).toEqual([
      ["kettle.power", "closed"],
      ["kettle.state", "idle"],
    ]);
    expect(findDataBlock(doc, "other")).toBeNull();
    // A field reads as the engine reads it (client/csv.ts).
    const quoted = findDataBlock('```data panel\nname, value\nk, "a ""b"" c"\n```\n', "panel");
    expect([...keptValues(quoted!)]).toEqual([["k", 'a "b" c']]);
  });

  it("does not take a block written inside another fence for it", () => {
    const t = ["````", "```data panel", "name, value", "```", "````"].join("\n");
    expect(findDataBlock(t, "panel")).toBeNull();
  });

  it("changes one value cell, leaving the rest of the line and document alone", () => {
    const e = setKept(doc, "panel", "kettle.power", "open")!;
    expect(e.label).toBe("Edit cell");
    const at = doc.indexOf("closed");
    expect(e.changes).toEqual([{ from: bytes(doc.slice(0, at)), to: bytes(doc.slice(0, at + 6)), insert: "open", expect: "closed" }]);
    expect(applied(doc, e)).toBe(doc.replace("kettle.power, closed,", "kettle.power, open,"));
    // The block's body, in bytes.
    const b = findDataBlock(doc, "panel")!;
    expect(e.within).toEqual([bytes(doc.slice(0, b.bodyFrom)), bytes(doc.slice(0, b.bodyTo))]);
    expect(setKept(doc, "panel", "kettle.power", "closed")).toBeNull();
  });

  it("adds a record after the last one on first use", () => {
    const e = setKept(doc, "panel", "kettle.step", "2")!;
    expect(e.label).toBe("Add record");
    expect(e.changes[0]!.expect).toBe("");
    expect(applied(doc, e)).toBe(doc.replace("kettle.state, idle\n", "kettle.state, idle\nkettle.step, 2\n"));
    // An empty block: after its header.
    const empty = "```data panel\nname,value\n```\n";
    expect(applied(empty, setKept(empty, "panel", "sw", "open")!)).toBe("```data panel\nname,value\nsw,open\n```\n");
  });

  it("keeps the document's CRLF line ends and counts bytes past non-ASCII text", () => {
    const crlf = "Café ☕\r\n```data panel\r\nname, value\r\nsw, open\r\n```\r\n";
    const e = setKept(crlf, "panel", "sw", "closed")!;
    expect(applied(crlf, e)).toBe(crlf.replace("sw, open", "sw, closed"));
    const add = setKept(crlf, "panel", "lamp", "closed")!;
    expect(applied(crlf, add)).toBe(crlf.replace("sw, open\r\n", "sw, open\r\nlamp, closed\r\n"));
  });

  it("gives a record with only its key a value, and quotes a value that needs it", () => {
    const t = "```data panel\nname, value\nsw\n```";
    expect(applied(t, setKept(t, "panel", "sw", "closed")!)).toBe("```data panel\nname, value\nsw, closed\n```");
    expect(applied(t, setKept(t, "panel", "note", "a, b")!)).toContain('note, "a, b"\n');
  });

  it("refuses a block without the name, value header", () => {
    const t = "```data panel\nkey, val\n```";
    expect(findDataBlock(t, "panel")?.header).toBe(false);
    expect(setKept(t, "panel", "sw", "open")).toBeNull();
  });

  it("forgets the rows of one diagram only", () => {
    const shared = "```data panel\nname, value\na.sw, closed\nb.sw, open\na.state, on\n```\n";
    const e = forgetKept(shared, "panel", (k) => k.startsWith("a."))!;
    expect(e.label).toBe("Delete record");
    expect(applied(shared, e)).toBe("```data panel\nname, value\nb.sw, open\n```\n");
  });

  it("adds the empty block after the diagram's own block", () => {
    const t = "Top\n\n```flow\nset keep=panel\nnode a\n```\nAfter.\n";
    const e = createKeepBlock(t, t.indexOf("node a") + 6, "panel")!;
    expect(applied(t, e)).toBe("Top\n\n```flow\nset keep=panel\nnode a\n```\n\n```data panel as hidden\nname, value\n```\nAfter.\n");
    const end = "```flow\nnode a\n```";
    expect(applied(end, createKeepBlock(end, 10, "panel")!)).toBe("```flow\nnode a\n```\n\n```data panel as hidden\nname, value\n```");
  });

  it("reads set keep= and says what is wrong with a bad one", () => {
    const r = parseFlow("node a\nset keep=panel");
    expect(r.diagram.keep).toBe("panel");
    expect(r.diagram.keepLine).toBe(2);
    expect(parseFlow("node a\nset keep=pa/nel").errors[0]).toEqual({ line: 2, message: "keep names a data block of this document, like set keep=panel" });
  });

  it("keeps switches, the machine and the step, under the diagram's name", () => {
    const d = parseFlow('diagram k\nset start=idle\nnode idle "Idle"\nnode on "On"\nnode sw :switch\nnode b :button\nidle -> on "go"\nstep "One": idle\nstep "Two": on').diagram;
    const slots = slotsOf(d, { machine: true, step: 1 });
    expect(slots.map((s) => [s.key, s.written])).toEqual([
      ["k.sw", "open"],
      ["k.state", "idle"],
      ["k.step", "1"],
    ]);
    expect(slots[1]!.ok("on")).toBe(true);
    expect(slots[1]!.ok("sw")).toBe(false);
    expect(slots[2]!.ok("3")).toBe(false);
  });
});

// ------------------------------------------------------------------ the reader

/** A document host: the text, every proposal made, and a way to refuse. */
function host(text: string) {
  const state = { text, proposals: [] as EditRequest[], refuse: false };
  const edits: EditHost = {
    read: async () => state.text,
    propose: async (_el, req) => {
      if (state.refuse) return false;
      state.proposals.push(req);
      state.text = applied(state.text, req);
      return true;
    },
  };
  return { state, edits };
}

/** The flow block bodies of a document, in order. */
const flowBodies = (text: string) => [...text.matchAll(/```flow\n([\s\S]*?)\n```/g)].map((m) => m[1] ?? "");

async function mount(edits: EditHost, body: string, where: ParentNode = document.body) {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "flow");
  el.textContent = body;
  where.appendChild(el);
  await createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined, edits });
  await settle();
  return el;
}

const node = (el: Element, id: string) => el.querySelector(`.selfp-fl-node[data-id="${id}"]`) as HTMLElement;
const click = (el: Element) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));

const panelDoc = (rows: string[], flow = ["diagram kettle", "set keep=panel", 'node power "Power" :switch', 'node light "Light" :switch-closed']) =>
  ["# Kettle", "", "```flow", ...flow, "```", "", "```data panel as hidden", "name, value, note", ...rows, "```", ""].join("\n");

describe("flow keep: the reader", () => {
  it("starts from the kept values and ignores stale rows", async () => {
    const t = panelDoc(["kettle.power, closed, on", "kettle.light, open", "kettle.gone, closed", "kettle.power2, banana"]);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    expect(node(el, "power").classList.contains("is-closed")).toBe(true);
    expect(node(el, "light").classList.contains("is-closed")).toBe(false);
    await settle(5);
    expect(state.proposals).toEqual([]);
  });

  it("writes a flip as Edit cell, exactly, with the extra column left alone", async () => {
    const t = panelDoc(["kettle.power, closed, on the wall"]);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    click(node(el, "power"));
    await keeperFor(edits, "panel").settled();
    expect(state.proposals.length).toBe(1);
    const p = state.proposals[0]!;
    expect(p.label).toBe("Edit cell");
    expect(p.file).toBeNull();
    const at = t.indexOf("closed, on the wall");
    expect(p.changes).toEqual([{ from: bytes(t.slice(0, at)), to: bytes(t.slice(0, at)) + 6, insert: "open", expect: "closed" }]);
    expect(state.text).toBe(t.replace("kettle.power, closed,", "kettle.power, open,"));
  });

  it("writes a first use as Add record, and the switch says so as an event", async () => {
    const t = panelDoc([]);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    const seen: unknown[] = [];
    el.querySelector("svg")!.addEventListener("selfp-fl-switch", (e) => seen.push((e as CustomEvent).detail));
    click(node(el, "light"));
    await keeperFor(edits, "panel").settled();
    expect(seen).toEqual([{ id: "light", closed: false }]);
    expect(state.proposals.map((p) => p.label)).toEqual(["Add record"]);
    expect(state.text).toContain("name, value, note\nkettle.light, open\n```");
  });

  it("does not write again when the page draws the diagram again, and the new drawing is right at once", async () => {
    const t = panelDoc([]);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    const sw = node(el, "power");
    sw.focus();
    click(sw);
    await keeperFor(edits, "panel").settled();
    expect(state.proposals.length).toBe(1);
    // The page draws the block again (a new element, as a host that redraws would).
    el.remove();
    const again = document.createElement("pre");
    again.setAttribute("data-self-plugin", "flow");
    again.textContent = flowBodies(state.text)[0]!;
    document.body.appendChild(again);
    const done = createFlowClient().hydrate(again, { name: "flow", root: document, warnOnce: () => undefined, edits });
    // Drawn from memory straight away: no read to wait for, so no flicker.
    expect(done).toBeUndefined();
    expect(node(again, "power").classList.contains("is-closed")).toBe(true);
    // The focus goes back to the switch that was used.
    expect(document.activeElement).toBe(node(again, "power"));
    await settle(5);
    await keeperFor(edits, "panel").settled();
    expect(state.proposals.length).toBe(1);
  });

  it("keeps two diagrams in one block apart by their names, and two showings of one agree", async () => {
    const flowA = ["diagram a", "set keep=panel", "node sw :switch"];
    const flowB = ["diagram b", "set keep=panel", "node sw :switch"];
    const t = ["```flow", ...flowA, "```", "", "```flow", ...flowB, "```", "", "```flow", "from a", "```", "", "```data panel", "name,value", "```", ""].join("\n");
    const { edits, state } = host(t);
    const [ba, bb, bs] = flowBodies(t);
    const a = await mount(edits, ba!);
    const b = await mount(edits, bb!);
    const show = await mount(edits, bs!);
    await settle(5);
    expect(node(show, "sw")).not.toBeNull();
    click(node(a, "sw"));
    click(node(b, "sw"));
    // The showing of a follows at once; b is its own.
    expect(node(show, "sw").classList.contains("is-closed")).toBe(true);
    await keeperFor(edits, "panel").settled();
    expect(state.text).toContain("```data panel\nname,value\na.sw,closed\nb.sw,closed\n```");
    expect(state.proposals.map((p) => p.label)).toEqual(["Add record", "Add record"]);
    // Flipped back in the showing: the diagram itself follows, and one cell changes.
    click(node(show, "sw"));
    expect(node(a, "sw").classList.contains("is-closed")).toBe(false);
    expect(node(b, "sw").classList.contains("is-closed")).toBe(true);
    await keeperFor(edits, "panel").settled();
    expect(state.proposals.map((p) => p.label)).toEqual(["Add record", "Add record", "Edit cell"]);
    expect(state.text).toContain("a.sw,open\nb.sw,closed\n");
  });

  it("follows a change made to the block elsewhere when the reader comes back", async () => {
    const t = panelDoc(["kettle.power, open"]);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    expect(node(el, "power").classList.contains("is-closed")).toBe(false);
    // A table of the block changed it.
    state.text = state.text.replace("kettle.power, open", "kettle.power, closed");
    await keeperFor(edits, "panel").load(el);
    expect(node(el, "power").classList.contains("is-closed")).toBe(true);
    await settle(5);
    expect(state.proposals).toEqual([]);
  });

  it("runs the machine from its kept state, writes each move, and Reset writes the start back", async () => {
    const flow = ["set keep=panel", "set start=idle", 'node idle "Idle"', 'node boil "Boiling"', 'node done "Done"', 'idle -> boil "heat"', 'boil -> done "click"', 'done -> idle "pour"'];
    const t = panelDoc(["state, boil"], flow);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    expect(el.querySelector(".selfp-fl-m-state")?.textContent).toBe("Boiling");
    expect((el.querySelector(".selfp-fl-m-reset") as HTMLButtonElement).disabled).toBe(false);
    const ev = Array.from(el.querySelectorAll<HTMLButtonElement>(".selfp-fl-m-event")).find((b) => b.textContent === "click")!;
    ev.focus();
    ev.click();
    await settle(520);
    expect(el.querySelector(".selfp-fl-m-state")?.textContent).toBe("Done");
    await keeperFor(edits, "panel").settled();
    expect(state.text).toContain("\nstate, done\n");
    expect(state.proposals.map((p) => p.label)).toEqual(["Edit cell"]);
    (el.querySelector(".selfp-fl-m-reset") as HTMLButtonElement).click();
    await keeperFor(edits, "panel").settled();
    expect(state.text).toContain("\nstate, idle\n");
    expect(state.proposals.length).toBe(2);
  });

  it("keeps the step shown", async () => {
    const flow = ["set keep=panel", "node a", "node b", "a -> b", 'step "A": a', 'step "B": b'];
    const t = panelDoc(["step, 2"], flow);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    expect(el.querySelector(".selfp-fl-step-count")?.textContent).toBe("Step 2 of 2");
    (el.querySelector(".selfp-fl-step-btn.is-prev") as HTMLButtonElement).click();
    await keeperFor(edits, "panel").settled();
    expect(state.text).toContain("\nstep, 1\n");
    expect(state.proposals.map((p) => p.label)).toEqual(["Edit cell"]);
  });

  it("says a missing block is missing, shows the lines, and creates it", async () => {
    const t = ["Intro", "", "```flow", "set keep=panel", "node sw :switch", "```", "After.", ""].join("\n");
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    const card = el.querySelector(".selfp-card-error");
    expect(card?.textContent).toContain('Line 1: there is no data block called "panel"');
    expect(card?.textContent).toContain("```data panel as hidden");
    // Clicked meanwhile: kept in the view, and written once the block is there.
    click(node(el, "sw"));
    await keeperFor(edits, "panel").settled();
    expect(state.proposals).toEqual([]);
    expect(node(el, "sw").classList.contains("is-closed")).toBe(true);
    (el.querySelector('[data-testid="flow-keep-create"]') as HTMLButtonElement).click();
    await settle(5);
    await keeperFor(edits, "panel").settled();
    expect(state.text).toBe(["Intro", "", "```flow", "set keep=panel", "node sw :switch", "```", "", "```data panel as hidden", "name, value", "sw, closed", "```", "After.", ""].join("\n"));
    expect(state.proposals.map((p) => p.label)).toEqual(["Add data block", "Add record"]);
    expect(el.querySelector(".selfp-card-error")).toBeNull();
  });

  it("keeps nothing without a host to write to, or in print", async () => {
    const t = panelDoc(["kettle.power, closed"]);
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = flowBodies(t)[0]!;
    document.body.appendChild(el);
    await createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined });
    expect(node(el, "power").classList.contains("is-closed")).toBe(false);
    expect(el.querySelector(".selfp-card-error")).toBeNull();
  });

  it("works through CRLF documents", async () => {
    const t = panelDoc(["kettle.power, closed"]).replace(/\n/g, "\r\n");
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t.replace(/\r\n/g, "\n"))[0]!);
    expect(node(el, "power").classList.contains("is-closed")).toBe(true);
    click(node(el, "light"));
    await keeperFor(edits, "panel").settled();
    expect(state.text).toBe(t.replace("kettle.power, closed\r\n", "kettle.power, closed\r\nkettle.light, open\r\n"));
  });
});

describe("flow keep: the example", () => {
  it("draws the example's kept diagram cleanly, keeping in its own block", async () => {
    const { readFileSync } = await import("node:fs");
    const text = readFileSync("../../examples/animated-diagrams.self", "utf8").replace(/\r\n/g, "\n");
    const kept = flowBodies(text).filter((b) => /^set keep=panel$/m.test(b));
    expect(kept.length).toBe(1);
    const r = parseFlow(kept[0]!);
    expect(r.errors, kept[0]).toEqual([]);
    expect(r.diagram.keep).toBe("panel");
    expect(keptValues(findDataBlock(text, "panel")!).get("van.isolator")).toBe("closed");
  });
});

describe("flow keep: the editor", () => {
  it("forgets this diagram's rows only", async () => {
    const t = panelDoc(["kettle.power, closed", "other.sw, open"]);
    const { edits, state } = host(t);
    const el = await mount(edits, flowBodies(t)[0]!);
    (el.querySelector('[data-testid="flow-edit"]') as HTMLButtonElement).click();
    const forget = el.querySelector('[data-testid="flow-keep-forget"]') as HTMLButtonElement;
    expect(forget?.textContent).toBe("Forget");
    forget.click();
    await settle(5);
    expect(state.text).toContain("name, value, note\nother.sw, open\n```");
    expect(state.proposals.map((p) => p.label)).toEqual(["Delete record"]);
    // Back on the page, it starts as written.
    (el.querySelector('[data-testid="flow-done"]') as HTMLButtonElement).click();
    expect(node(el, "power").classList.contains("is-closed")).toBe(false);
  });

  it("notes in a diagram file that it keeps only in a document", () => {
    const { edits } = host("set keep=panel\nnode sw :switch");
    const page = document.createElement("div");
    page.setAttribute("data-self-flow-file", "");
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = "set keep=panel\nnode sw :switch";
    page.append(el);
    document.body.append(page);
    void createFlowClient().hydrate(el, { name: "flow", root: document, warnOnce: () => undefined, edits });
    expect(el.querySelector('[data-testid="flow-keep-note"]')?.textContent).toContain("Line 1: kept only in a document");
    expect(el.querySelector('[data-testid="flow-keep-forget"]')).toBeNull();
  });
});
