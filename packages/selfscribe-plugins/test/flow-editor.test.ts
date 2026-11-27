// @vitest-environment happy-dom
// `flow` edited by hand: entering and leaving, selecting, moving, joining, renaming, undo,
// tidying, and the editor carrying over when the engine draws the new text.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditHost, EditRequest, HydrateContext } from "selfscribe/client";
import { createFlowClient } from "../src/client/flow.js";
import { VIEW, edgeSpeed, editorFor, fileChange, forgetEditors, freeSpot, overArea, viewFor } from "../src/client/flow-editor.js";
import { parseFlow } from "../src/client/flow-parse.js";
import { nodeSize, type Box } from "../src/client/flow-layout.js";
import { linksChanged, live, type LinkedView } from "../src/client/view/links.js";
import type { Column, Payload, Row } from "../src/client/view/model.js";

afterEach(() => {
  document.body.innerHTML = "";
  forgetEditors();
});

const FENCE = "```";

/** A host holding a document with the block in it; it applies what is proposed. */
function host(body: string, before = "# Ferry\n\n", after = "\nThe end.\n") {
  const state = { text: `${before}${FENCE}flow\n${body}\n${FENCE}\n${after}`, refuse: false, asked: [] as EditRequest[] };
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const edits: EditHost = {
    read: async () => state.text,
    propose: async (_el, req) => {
      state.asked.push(req);
      if (state.refuse) return false;
      const bytes = enc.encode(state.text);
      const c = req.changes[0]!;
      if (dec.decode(bytes.slice(c.from, c.to)) !== c.expect) return false;
      if (c.from < req.within[0] || c.to > req.within[1]) return false;
      state.text = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
      return true;
    },
  };
  /** The block's text now. */
  const block = () => state.text.slice(state.text.indexOf(`${FENCE}flow\n`) + 8, state.text.lastIndexOf(`\n${FENCE}`));
  return { state, edits, block };
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};

/** Draws a flow block the way the engine does, and hydrates it with `edits`. */
function mount(body: string, edits?: EditHost, wrap?: HTMLElement): HTMLElement {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "flow");
  el.textContent = body;
  (wrap ?? document.body).append(el);
  if (wrap && !wrap.isConnected) document.body.append(wrap);
  const ctx: HydrateContext = { name: "flow", root: document, warnOnce: () => undefined, ...(edits ? { edits } : {}) };
  createFlowClient().hydrate(el, ctx);
  return el;
}
const q = (el: ParentNode, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const view = (el: ParentNode) => (el.querySelector(".selfp-fle-stage svg")?.getAttribute("viewBox") ?? "0 0 0 0").split(" ").map(Number);
/** The middle of a node, as client coordinates on the (unscaled, unpanned) canvas. */
function centre(el: HTMLElement, id: string) {
  const g = q(el, `flow-node-${id}`)!;
  const [vx, vy] = view(el);
  return { clientX: Number(g.getAttribute("data-cx")) - (vx ?? 0), clientY: Number(g.getAttribute("data-cy")) - (vy ?? 0) };
}
const pointer = (type: string, at: { clientX: number; clientY: number }, extra: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, button: 0, ...at, ...extra });

const body = ['node web "Browser" :person', 'node api "API"', 'node db "Orders" :database', "web -> api -> db moving", 'step "Asks": web api'].join("\n");

describe("flow editor: entering and leaving", () => {
  it("offers Edit only where the text can be changed", () => {
    expect(q(mount(body), "flow-edit")).toBeNull();
    const still = document.createElement("div");
    still.setAttribute("data-self-static", "");
    const { edits } = host(body);
    const copy = mount(body, edits, still);
    expect(q(copy, "flow-edit")).toBeNull();
    expect(copy.querySelector(".selfp-fle")).toBeNull();
    const live = mount(body, edits);
    expect(q(live, "flow-edit")?.getAttribute("aria-label")).toBe("Edit this diagram");
    // The reader's features are still there.
    expect(live.querySelector(".selfp-fl-steps")).not.toBeNull();
  });

  it("opens a canvas in place without touching the text, and closes with Done or Escape", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    expect(q(el, "flow-canvas")).not.toBeNull();
    expect(q(el, "flow-done")).not.toBeNull();
    expect(q(el, "flow-node-api")?.getAttribute("tabindex")).toBe("0");
    expect(q(el, `flow-link-${"l1"}`)).not.toBeNull();
    // While editing the step bar and the moving dots step aside.
    expect(el.querySelector(".selfp-fl-steps")).toBeNull();
    expect(el.querySelector(".selfp-fle-stage svg")?.classList.contains("is-editing")).toBe(true);
    await settle();
    expect(h.state.asked).toHaveLength(0);
    q(el, "flow-done")!.click();
    expect(q(el, "flow-canvas")).toBeNull();
    expect(q(el, "flow-edit")).not.toBeNull();
    q(el, "flow-edit")!.click();
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(q(el, "flow-canvas")).toBeNull();
  });

  it("gives each circuit part an unseen box to click, so a click in its middle picks it (D256)", async () => {
    const bays = 'block cell "Bay {i}" {\n  node lamp "Lamp {row}-{col}" :lamp\n}\nnode power "Power" :battery at 0,200\nrepeat cell as c 3x2 at 0,0 gap 20 joined\npower -> c1.lamp';
    const el = mount(bays, host(bays).edits);
    q(el, "flow-edit")!.click();
    await settle();
    const hits = (id: string) => Array.from(q(el, `flow-node-${id}`)!.children).filter((c) => c.classList.contains("selfp-fl-hit"));
    const hit = hits("c2.lamp")[0];
    expect(hit?.getAttribute("fill")).toBe("transparent");
    expect(Number(hit?.getAttribute("height"))).toBeGreaterThan(30);
    // Only one, however often the drawing is decorated.
    expect(hits("power")).toHaveLength(1);
    // A box that is not a part has its own body to click.
    const plain = mount(body, host(body).edits);
    q(plain, "flow-edit")!.click();
    expect(q(plain, "flow-node-api")!.querySelector(".selfp-fl-hit")).toBeNull();
  });

  it("opens on a double-click on the empty canvas", () => {
    const el = mount(body, host(body).edits);
    el.querySelector(".selfp-fl-canvas")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(q(el, "flow-canvas")).not.toBeNull();
  });

  it("names its tools", () => {
    const el = mount(body, host(body).edits);
    q(el, "flow-edit")!.click();
    for (const t of ["tool-undo", "tool-redo", "tool-tidy", "tool-direction", "zoombar-in", "zoombar-out", "zoombar-fit", "zoombar-level", "tool-add-step", "tool-circuit"]) {
      const b = q(el, `flow-${t}`);
      expect(b?.tagName, t).toBe("BUTTON");
      expect(b?.getAttribute("aria-label"), t).toBeTruthy();
      expect(b?.getAttribute("title"), t).toBeTruthy();
    }
    for (const s of ["rect", "round", "decision", "database", "person", "document", "cloud", "note"]) expect(q(el, `flow-shape-${s}`)?.tagName, s).toBe("BUTTON");
    q(el, "flow-tool-circuit")!.click();
    expect(q(el, "flow-shape-battery")).not.toBeNull();
    expect(q(el, "flow-tool-circuit")?.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("flow editor: selecting", () => {
  it("selects with a click, adds with Shift, and lets go with Escape", async () => {
    const el = mount(body, host(body).edits);
    q(el, "flow-edit")!.click();
    const canvas = q(el, "flow-canvas")!;
    q(el, "flow-node-api")!.dispatchEvent(pointer("pointerdown", centre(el, "api")));
    document.dispatchEvent(pointer("pointerup", centre(el, "api")));
    expect(q(el, "flow-node-api")?.classList.contains("is-selected")).toBe(true);
    expect(q(el, "flow-node-api")?.getAttribute("aria-pressed")).toBe("true");
    expect(q(el, "flow-inspector")).not.toBeNull();
    expect(q(el, "flow-handle-api-e")).not.toBeNull();
    q(el, "flow-node-db")!.dispatchEvent(pointer("pointerdown", centre(el, "db"), { shiftKey: true }));
    expect(el.querySelectorAll(".selfp-fl-node.is-selected")).toHaveLength(2);
    // Several selected: the strip offers what they share.
    const strip = q(el, "flow-inspector")!;
    expect(strip.querySelector(".selfp-fle-name")?.textContent).toBe("2 selected");
    expect(q(el, "flow-prop-shape")).toBeNull();
    expect(q(el, "flow-color-green")).not.toBeNull();
    expect(q(el, "flow-prop-delete")).not.toBeNull();
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(el.querySelectorAll(".is-selected")).toHaveLength(0);
    expect(q(el, "flow-canvas")).not.toBeNull();
    // The strip slides away, then is gone.
    expect(q(el, "flow-inspector") === null || q(el, "flow-inspector")!.classList.contains("is-closing")).toBe(true);
    await new Promise((r) => setTimeout(r, 160));
    expect(q(el, "flow-inspector")).toBeNull();
  });

  it("selects what a box drawn on the canvas touches", () => {
    const el = mount(body, host(body).edits);
    q(el, "flow-edit")!.click();
    const a = centre(el, "web");
    const b = centre(el, "api");
    // From outside the diagram's corner to past the middle of the second node.
    q(el, "flow-canvas")!.dispatchEvent(pointer("pointerdown", { clientX: -5, clientY: -5 }));
    document.dispatchEvent(pointer("pointermove", { clientX: Math.max(a.clientX, b.clientX) + 1, clientY: Math.max(a.clientY, b.clientY) + 1 }));
    expect(el.querySelector(".selfp-fle-marquee")).not.toBeNull();
    document.dispatchEvent(pointer("pointerup", { clientX: Math.max(a.clientX, b.clientX) + 1, clientY: Math.max(a.clientY, b.clientY) + 1 }));
    const picked = Array.from(el.querySelectorAll(".selfp-fl-node.is-selected")).map((n) => n.getAttribute("data-id"));
    expect(picked).toContain("web");
    expect(picked).toContain("api");
  });
});

describe("flow editor: writing", () => {
  it("writes at X,Y for every node when one is dragged, on the grid", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    const c = centre(el, "db");
    q(el, "flow-node-db")!.dispatchEvent(pointer("pointerdown", c));
    document.dispatchEvent(pointer("pointermove", { clientX: c.clientX + 33, clientY: c.clientY + 4 }));
    // The link follows while dragging: the canvas shows the move before the text has it.
    expect(h.block()).toBe(body);
    document.dispatchEvent(pointer("pointerup", { clientX: c.clientX + 33, clientY: c.clientY + 4 }));
    await settle();
    const lines = h.block().split("\n");
    expect(lines.slice(0, 3).every((l) => / at -?\d+,-?\d+$/.test(l))).toBe(true);
    const at = (id: string) => (new RegExp(`node ${id} .* at (-?\\d+),(-?\\d+)`).exec(h.block()) ?? []).slice(1).map(Number);
    const [x, y] = at("db");
    expect((x ?? 1) % 10).toBe(0);
    expect((y ?? 1) % 10).toBe(0);
    // Untouched lines stay as they were, and the change is one proposal inside the block.
    expect(lines.slice(3)).toEqual(body.split("\n").slice(3));
    expect(h.state.asked).toHaveLength(1);
    expect(h.state.asked[0]?.label).toBe("Move node");
    expect(h.state.text.startsWith("# Ferry\n\n```flow\n")).toBe(true);
    expect(h.state.text.endsWith("\n```\n\nThe end.\n")).toBe(true);
  });

  it("keeps a dragged node under the pointer even when the whole drawing shifts", () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    const c = centre(el, "web");
    q(el, "flow-node-web")!.dispatchEvent(pointer("pointerdown", c));
    // Far to the left and above everything: the layout moves the rest to make room.
    const to = { clientX: c.clientX - 400, clientY: c.clientY - 300 };
    document.dispatchEvent(pointer("pointermove", to, { altKey: true }));
    const g = q(el, "flow-node-web")!;
    const [vx, vy] = view(el);
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec((el.querySelector(".selfp-fle-stage") as HTMLElement).style.transform) ?? [];
    const sx = (Number(g.getAttribute("data-cx")) - (vx ?? 0)) + Number(m[1]);
    const sy = (Number(g.getAttribute("data-cy")) - (vy ?? 0)) + Number(m[2]);
    expect(Math.abs(sx - to.clientX)).toBeLessThan(1.5);
    expect(Math.abs(sy - to.clientY)).toBeLessThan(1.5);
    document.dispatchEvent(pointer("pointerup", to, { altKey: true }));
  });

  it("adds a shape where it is dropped", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-note")!.dispatchEvent(pointer("pointerdown", { clientX: 0, clientY: 0 }));
    q(el, "flow-canvas")!.dispatchEvent(pointer("pointerup", { clientX: 200, clientY: 120 }));
    await settle();
    expect(h.block()).toMatch(/\nnode note "Note" :note at -?\d+,-?\d+\n/);
  });

  it("nudges with the arrow keys, by 10 or by 1 with Shift", async () => {
    const h = host("node a at 100,50\nnode b at 300,50");
    const el = mount(h.block(), h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-a")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    q(el, "flow-node-a")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await settle();
    expect(h.block()).toBe("node a at 110,50\nnode b at 300,50");
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", shiftKey: true, bubbles: true }));
    await settle();
    expect(h.block()).toBe("node a at 110,49\nnode b at 300,50");
  });

  it("joins two nodes by dragging from a handle, and makes a new node on empty canvas", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-db")!.dispatchEvent(pointer("pointerdown", centre(el, "db")));
    document.dispatchEvent(pointer("pointerup", centre(el, "db")));
    const handle = q(el, "flow-handle-db-e")!;
    handle.dispatchEvent(pointer("pointerdown", centre(el, "db")));
    document.dispatchEvent(pointer("pointermove", centre(el, "web")));
    expect(el.querySelector(".selfp-fle-preview")).not.toBeNull();
    expect(el.querySelector(".selfp-fle-target")).not.toBeNull();
    document.dispatchEvent(pointer("pointerup", centre(el, "web")));
    await settle();
    expect(h.block().split("\n")).toContain("db -> web");
    expect(h.state.asked.at(-1)?.label).toBe("Add link");
    // To nowhere: a new node there, joined, with its name to type.
    q(el, "flow-node-web")!.dispatchEvent(pointer("pointerdown", centre(el, "web")));
    document.dispatchEvent(pointer("pointerup", centre(el, "web")));
    q(el, "flow-handle-web-w")!.dispatchEvent(pointer("pointerdown", centre(el, "web")));
    document.dispatchEvent(pointer("pointerup", { clientX: -400, clientY: -300 }));
    await settle();
    expect(h.block()).toMatch(/\nnode n1 at -?\d+,-?\d+\n/);
    expect(h.block().split("\n")).toContain("web -> n1");
    const input = q(el, "flow-text") as HTMLInputElement;
    expect(input).not.toBeNull();
    input.value = "Bookings desk";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(h.block()).toMatch(/\nnode n1 "Bookings desk" at -?\d+,-?\d+\n/);
  });

  it("renames in place: a node, a link, with Enter to keep and Escape to drop", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-api")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    let input = q(el, "flow-text") as HTMLInputElement;
    expect(input.value).toBe("API");
    input.value = "Booking service";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(h.block().split("\n")[1]).toBe('node api "Booking service"');
    q(el, "flow-link-l2")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    input = q(el, "flow-text") as HTMLInputElement;
    input.value = "reads";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    // The chain splits so that link alone has the words.
    expect(h.block()).toContain('web -> api moving\napi -> db "reads" moving');
    const n = h.state.asked.length;
    q(el, "flow-node-db")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    input = q(el, "flow-text") as HTMLInputElement;
    input.value = "Something else";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();
    expect(h.state.asked).toHaveLength(n);
    expect(q(el, "flow-text")).toBeNull();
    expect(q(el, "flow-canvas")).not.toBeNull();
  });

  it("removes what is selected with Delete, keeping the rest of a chain", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-link-l1")!.dispatchEvent(pointer("pointerdown", { clientX: 0, clientY: 0 }));
    document.dispatchEvent(pointer("pointerup", { clientX: 0, clientY: 0 }));
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    await settle();
    expect(h.block().split("\n")[3]).toBe("api -> db moving");
    q(el, "flow-node-api")!.dispatchEvent(pointer("pointerdown", centre(el, "api")));
    document.dispatchEvent(pointer("pointerup", centre(el, "api")));
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
    await settle();
    expect(h.block()).toBe('node web "Browser" :person\nnode db "Orders" :database\nstep "Asks": web');
  });

  it("adds shapes from the strip, and parts from the circuit list", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-decision")!.click();
    await settle();
    expect(h.block().split("\n")[3]).toBe('node decision "Decision" :decision');
    expect(q(el, "flow-node-decision")?.classList.contains("is-selected")).toBe(true);
    q(el, "flow-tool-circuit")!.click();
    q(el, "flow-shape-battery")!.click();
    await settle();
    expect(h.block().split("\n")[4]).toBe("node battery :battery");
  });

  it("changes a node and a link from the inspector", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-api")!.dispatchEvent(pointer("pointerdown", centre(el, "api")));
    document.dispatchEvent(pointer("pointerup", centre(el, "api")));
    const shape = q(el, "flow-prop-shape") as HTMLSelectElement;
    expect(shape.value).toBe("rect");
    shape.value = "decision";
    shape.dispatchEvent(new Event("change"));
    await settle();
    expect(h.block().split("\n")[1]).toBe('node api "API" :decision');
    // The strip is a row of the toolbar, not something over the diagram.
    expect(q(el, "flow-inspector")?.closest(".selfp-fle-bar")).not.toBeNull();
    expect(q(el, "flow-canvas")?.querySelector("[data-testid='flow-inspector']")).toBeNull();
    expect(q(el, "flow-inspector")?.querySelector(".selfp-fle-name")?.textContent).toBe("API");
    // Delete is the strip's last control; the group button says what it does.
    expect(q(el, "flow-inspector")?.lastElementChild?.getAttribute("data-testid")).toBe("flow-prop-delete");
    expect(q(el, "flow-tool-group")?.textContent).toBe("Group");
    expect(el.querySelector(".selfp-fle-status")?.hasAttribute("hidden")).toBe(true);
    expect(q(el, "flow-color-none")?.getAttribute("aria-pressed")).toBe("true");
    q(el, "flow-color-green")!.click();
    await settle();
    expect(h.block().split("\n")[1]).toBe('node api "API" :decision color=green');
    expect(q(el, "flow-color-green")?.getAttribute("aria-pressed")).toBe("true");
    q(el, "flow-color-none")!.click();
    await settle();
    expect(h.block().split("\n")[1]).toBe('node api "API" :decision');
    q(el, "flow-color-green")!.click();
    await settle();
    q(el, "flow-link-l1")!.dispatchEvent(pointer("pointerdown", { clientX: 0, clientY: 0 }));
    document.dispatchEvent(pointer("pointerup", { clientX: 0, clientY: 0 }));
    for (const p of ["from-end", "to-end", "color", "moving", "dashed", "reverse", "delete"]) expect(q(el, `flow-prop-${p}`), p).not.toBeNull();
    (q(el, "flow-prop-moving") as HTMLInputElement).click();
    await settle();
    expect(h.block()).toContain("web -> api\napi -> db moving");
    q(el, "flow-link-l1")!.dispatchEvent(pointer("pointerdown", { clientX: 0, clientY: 0 }));
    document.dispatchEvent(pointer("pointerup", { clientX: 0, clientY: 0 }));
    q(el, "flow-prop-reverse")!.click();
    await settle();
    expect(h.block()).toContain("api -> web\napi -> db moving");
  });

  it("offers Start here when the diagram is or could be a machine", async () => {
    const m = 'node idle\nnode hot\nidle -> hot "heat"';
    const h = host(m);
    const el = mount(m, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-idle")!.dispatchEvent(pointer("pointerdown", centre(el, "idle")));
    document.dispatchEvent(pointer("pointerup", centre(el, "idle")));
    (q(el, "flow-prop-start") as HTMLInputElement).click();
    await settle();
    expect(h.block()).toBe('set start=idle\nnode idle\nnode hot\nidle -> hot "heat"');
  });

  it("undoes and redoes its own changes, and tidies", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    expect((q(el, "flow-tool-undo") as HTMLButtonElement).disabled).toBe(true);
    const c = centre(el, "web");
    q(el, "flow-node-web")!.dispatchEvent(pointer("pointerdown", c));
    document.dispatchEvent(pointer("pointermove", { clientX: c.clientX + 60, clientY: c.clientY }));
    document.dispatchEvent(pointer("pointerup", { clientX: c.clientX + 60, clientY: c.clientY }));
    await settle();
    const moved = h.block();
    expect(moved).toContain(" at ");
    q(el, "flow-tool-undo")!.click();
    await settle();
    expect(h.block()).toBe(body);
    expect(h.state.asked.at(-1)?.label).toBe("Undo diagram edit");
    q(el, "flow-tool-redo")!.click();
    await settle();
    expect(h.block()).toBe(moved);
    q(el, "flow-tool-tidy")!.click();
    await settle();
    expect(h.block()).toBe(body);
    q(el, "flow-tool-direction")!.click();
    await settle();
    expect(h.block().split("\n")[0]).toBe("set direction=LR");
  });

  it("adds a step from the selection and names it in place", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-db")!.dispatchEvent(pointer("pointerdown", centre(el, "db")));
    document.dispatchEvent(pointer("pointerup", centre(el, "db")));
    q(el, "flow-tool-add-step")!.click();
    await settle();
    expect(h.block().split("\n").at(-1)).toBe('step "Step 2": db');
    const input = q(el, "flow-text") as HTMLInputElement;
    input.value = "The orders are read";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(h.block().split("\n").at(-1)).toBe('step "The orders are read": db');
    q(el, "flow-step-1-earlier")!.click();
    await settle();
    expect(h.block().split("\n").slice(-2)).toEqual(['step "The orders are read": db', 'step "Asks": web api']);
    q(el, "flow-step-0-remove")!.click();
    await settle();
    expect(h.block()).toBe(body);
  });

  it("says so, and puts the drawing back, when the host refuses", async () => {
    const h = host(body);
    h.state.refuse = true;
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    expect(q(el, "flow-node-n1")).not.toBeNull();
    await settle();
    expect(q(el, "flow-node-n1")).toBeNull();
    const status = el.querySelector(".selfp-fle-status") as HTMLElement;
    expect(status.textContent).toMatch(/^Not changed/);
    // Its own line under the toolbar, not in it, with the whole message as a tooltip.
    expect(status.hidden).toBe(false);
    expect(status.title).toBe(status.textContent);
    expect(status.closest(".selfp-fle-bar")).toBeNull();
    expect(status.getAttribute("role")).toBe("status");
    expect((q(el, "flow-tool-undo") as HTMLButtonElement).disabled).toBe(true);
  });
});

/** A `.flow` file's tab: the page root marked as a file, the block holding the whole file. */
function fileTab(text: string) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const state = { text, asked: [] as EditRequest[] };
  const edits: EditHost = {
    read: async () => state.text,
    propose: async (_el, req) => {
      state.asked.push(req);
      const bytes = enc.encode(state.text);
      const c = req.changes[0]!;
      if (dec.decode(bytes.slice(c.from, c.to)) !== c.expect) return false;
      state.text = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
      return true;
    },
  };
  const page = document.createElement("div");
  page.setAttribute("data-self-flow-file", "");
  const el = mount(text, edits, page);
  return { state, el };
}

describe("flow editor: writing a .flow file", () => {
  for (const [name, start] of [
    ["\\r\\n line ends and a last line end", 'node a "A"\r\nnode b "B"\r\na -> b\r\n'],
    ["\\n line ends and no last line end", 'node a "A"\nnode b "B"\na -> b'],
  ] as const) {
    it(`writes again and again into a file with ${name}`, async () => {
      // The page holds the file's text with \n line ends and no last one, as the app gives it.
      const shown = start.replace(/\r\n/g, "\n").replace(/\n$/, "");
      const enc = new TextEncoder();
      const dec = new TextDecoder();
      const state = { text: start as string, asked: [] as EditRequest[] };
      const edits: EditHost = {
        read: async () => state.text,
        propose: async (_el, req) => {
          state.asked.push(req);
          const c = req.changes[0]!;
          const bytes = enc.encode(state.text);
          if (dec.decode(bytes.slice(c.from, c.to)) !== c.expect) return false;
          if (req.within[0] !== 0 || req.within[1] !== bytes.length) return false;
          state.text = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
          return true;
        },
      };
      const page = document.createElement("div");
      page.setAttribute("data-self-flow-file", "");
      const el = mount(shown, edits, page);
      q(el, "flow-lib-database")!.click();
      await settle();
      q(el, "flow-lib-cloud")!.click();
      await settle();
      q(el, "flow-lib-note")!.click();
      await settle();
      expect(state.asked).toHaveLength(3);
      expect(el.querySelector(".selfp-fle-status")?.textContent ?? "").not.toMatch(/Not changed/);
      const eol = start.includes("\r\n") ? "\r\n" : "\n";
      const lines = state.text.split(eol);
      expect(lines.slice(0, 5)).toEqual(['node a "A"', 'node b "B"', 'node database "Database" :database', 'node cloud "Cloud" :cloud', 'node note "Note" :note']);
      expect(state.text.endsWith(eol)).toBe(start.endsWith(eol));
      if (eol === "\n") expect(state.text).not.toContain("\r");
    });
  }

  it("puts the full editor over the visible page area, cut to the window", () => {
    // A page area as tall as its window, below a toolbar, beside a side panel.
    expect(overArea({ left: 260, top: 80, right: 1400, bottom: 900, width: 1140, height: 820 }, { w: 1400, h: 900 })).toEqual({ left: 260, top: 80, width: 1140, height: 820 });
    // Taller than the window (a column as tall as the document): only what is on screen.
    expect(overArea({ left: 348, top: -400, right: 1090, bottom: 2000, width: 742, height: 2400 }, { w: 1400, h: 900 })).toEqual({ left: 348, top: 0, width: 742, height: 900 });
    // No area, or too small to work in: the whole window.
    expect(overArea(null, { w: 1400, h: 900 })).toBeNull();
    expect(overArea({ left: 0, top: 850, right: 1400, bottom: 1000, width: 1400, height: 150 }, { w: 1400, h: 900 })).toBeNull();
  });

  it("makes the smallest change to the whole file", () => {
    expect(fileChange("a\r\nb\r\n", "a\nb\nc")).toEqual({ from: 6, to: 6, insert: "c\r\n", expect: "" });
    expect(fileChange("a\nb", "a\nb")).toBeNull();
    expect(fileChange("", "node x")).toEqual({ from: 0, to: 0, insert: "node x", expect: "" });
  });

  it("finds an inline block again after writes in quick succession", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-cloud")!.click();
    q(el, "flow-shape-note")!.click();
    q(el, "flow-shape-person")!.click();
    await settle();
    await settle();
    expect(h.state.asked).toHaveLength(3);
    expect(h.block().split("\n").slice(3, 6)).toEqual(['node cloud "Cloud" :cloud', 'node note "Note" :note', 'node person "Person" :person']);
  });
});

describe("flow editor: the full editor", () => {
  it("opens a .flow file's tab straight in the full editor, with no Done", () => {
    const { el } = fileTab(body);
    expect(q(el, "flow-canvas")).not.toBeNull();
    expect(q(el, "flow-library")).not.toBeNull();
    expect(q(el, "flow-outline")).not.toBeNull();
    expect(q(el, "flow-views")).not.toBeNull();
    expect(q(el, "flow-done")).toBeNull();
    expect(q(el, "flow-tool-back")).toBeNull();
    expect(q(el, "flow-tool-full")).toBeNull();
    expect(el.querySelector(".selfp-fle")?.classList.contains("is-file")).toBe(true);
    // Escape with nothing selected stays.
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(q(el, "flow-canvas")).not.toBeNull();
  });

  it("starts an empty file from a starter, writing real text", async () => {
    const { el, state } = fileTab("");
    expect(el.querySelector(".selfp-fle-empty h3")?.textContent).toBe("Start a diagram");
    for (const s of ["flowchart", "machine", "circuit", "blank"]) expect(q(el, `flow-starter-${s}`), s).not.toBeNull();
    q(el, "flow-starter-machine")!.click();
    await settle();
    expect(state.text.split("\n")[0]).toBe("set start=idle");
    expect(el.querySelector(".selfp-fle-empty")).toBeNull();
    expect(q(el, "flow-node-idle")).not.toBeNull();
  });

  it("starts an empty block in a page too", async () => {
    const h = host("");
    const el = mount("", h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-starter-circuit")!.click();
    await settle();
    expect(h.block()).toBe('node cell "9 V" :battery\nnode sw "Switch" :switch\nnode bulb "Lamp" :lamp\ncell -> sw -> bulb -> cell moving');
    expect(h.state.text).toContain("```flow\nnode cell");
    expect(h.state.text).toContain("moving\n```");
  });

  it("holds the page behind still while it is over it, and lets it go", () => {
    const scroller = document.createElement("div");
    scroller.style.overflowY = "auto";
    const el = mount(body, host(body).edits, scroller);
    scroller.scrollTop = 0;
    q(el, "flow-edit")!.click();
    q(el, "flow-tool-full")!.click();
    expect(scroller.style.overflow).toBe("hidden");
    q(el, "flow-tool-back")!.click();
    expect(scroller.style.overflow).toBe("");
  });

  it("grows from the page and goes back, keeping the selection", () => {
    const el = mount(body, host(body).edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-api")!.dispatchEvent(pointer("pointerdown", centre(el, "api")));
    document.dispatchEvent(pointer("pointerup", centre(el, "api")));
    q(el, "flow-tool-full")!.click();
    const wrap = el.querySelector(".selfp-fle")!;
    expect(wrap.classList.contains("is-over")).toBe(true);
    expect(q(el, "flow-library")).not.toBeNull();
    expect(q(el, "flow-node-api")?.classList.contains("is-selected")).toBe(true);
    expect(q(el, "flow-outline-api")?.classList.contains("is-selected")).toBe(true);
    q(el, "flow-tool-back")!.click();
    expect(el.querySelector(".selfp-fle")?.classList.contains("is-full")).toBe(false);
    expect(document.body.style.overflow).toBe("");
    expect(q(el, "flow-done")).not.toBeNull();
    expect(q(el, "flow-node-api")?.classList.contains("is-selected")).toBe(true);
    // Escape in the full editor, with nothing selected, goes back to the page too.
    q(el, "flow-tool-full")!.click();
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(el.querySelector(".selfp-fle")?.classList.contains("is-full")).toBe(false);
    expect(q(el, "flow-canvas")).not.toBeNull();
  });

  it("lists everything in the outline, and selects and renames from it", async () => {
    const { el, state } = fileTab('group g "Front" { web }\n' + body);
    const items = Array.from(q(el, "flow-outline")!.querySelectorAll("button")).map((b) => b.getAttribute("data-testid"));
    expect(items).toEqual(["flow-outline-g", "flow-outline-web", "flow-outline-api", "flow-outline-db", "flow-outline-l1", "flow-outline-l2"]);
    q(el, "flow-outline-db")!.click();
    expect(q(el, "flow-node-db")?.classList.contains("is-selected")).toBe(true);
    q(el, "flow-outline-api")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const input = q(el, "flow-text") as HTMLInputElement;
    input.value = "Bookings";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(state.text).toContain('node api "Bookings"');
    expect(q(el, "flow-outline-api")?.textContent).toBe("Bookings");
  });

  it("adds from the library, and the search narrows it", async () => {
    const { el, state } = fileTab(body);
    // Every entry has a picture: an icon, or a drawing of the shape or part itself.
    for (const b of Array.from(q(el, "flow-library")!.querySelectorAll(".selfp-fle-libitem"))) expect(b.querySelector("svg"), b.textContent ?? "").not.toBeNull();
    expect(q(el, "flow-lib-hexagon")?.querySelector("svg.is-shape path")).not.toBeNull();
    expect(q(el, "flow-lib-text")?.querySelector("svg.is-shape text")?.textContent).toBe("Aa");
    expect(q(el, "flow-lib-led")?.querySelectorAll("svg.is-shape path").length).toBeGreaterThan(1);
    const search = q(el, "flow-lib-search") as HTMLInputElement;
    search.value = "batt";
    search.dispatchEvent(new Event("input"));
    expect(q(el, "flow-lib-battery")?.hidden).toBe(false);
    expect(q(el, "flow-lib-decision")?.hidden).toBe(true);
    q(el, "flow-lib-battery")!.click();
    await settle();
    expect(state.text).toContain("node battery :battery");
  });

  it("folds the library and the panel, and remembers it", () => {
    const { el } = fileTab(body);
    const fold = q(el, "flow-library")!.querySelector(".selfp-fle-fold") as HTMLButtonElement;
    fold.click();
    expect(q(el, "flow-library")?.classList.contains("is-shut")).toBe(true);
    document.body.innerHTML = "";
    const again = fileTab(body).el;
    expect(q(again, "flow-library")?.classList.contains("is-shut")).toBe(true);
    (q(again, "flow-library")!.querySelector(".selfp-fle-fold") as HTMLButtonElement).click();
    expect(q(again, "flow-library")?.classList.contains("is-shut")).toBe(false);
  });
});

describe("flow editor: more for the page's editor", () => {
  const pinned = 'node a "A" at 0,0\nnode b "B" at 200,40\nnode c "C" at 90,200\na -> b';
  const pick = (el: HTMLElement, ...ids: string[]) => {
    ids.forEach((id, i) => {
      q(el, `flow-node-${id}`)!.dispatchEvent(pointer("pointerdown", centre(el, id), { shiftKey: i > 0 }));
      document.dispatchEvent(pointer("pointerup", centre(el, id)));
    });
  };

  it("copies, pastes and duplicates with the keys", async () => {
    const h = host(pinned);
    const el = mount(pinned, h.edits);
    q(el, "flow-edit")!.click();
    pick(el, "a", "b");
    const canvas = q(el, "flow-canvas")!;
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "d", ctrlKey: true, bubbles: true }));
    await settle();
    expect(h.block()).toContain('node a2 "A" at 30,30');
    expect(h.block()).toContain('node b2 "B" at 230,70');
    expect(h.block().split("\n").at(-1)).toBe("a2 -> b2");
    expect(q(el, "flow-node-a2")?.classList.contains("is-selected")).toBe(true);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "c", ctrlKey: true, bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true }));
    await settle();
    expect(h.block()).toContain('node a3 "A" at 60,60');
  });

  it("lines up and spreads a selection", async () => {
    const h = host(pinned);
    const el = mount(pinned, h.edits);
    q(el, "flow-edit")!.click();
    pick(el, "a", "b", "c");
    expect(q(el, "flow-tool-align-across")).not.toBeNull();
    q(el, "flow-tool-align-left")!.click();
    await settle();
    expect(h.block().split("\n").slice(0, 3)).toEqual(['node a "A" at 0,0', 'node b "B" at 0,40', 'node c "C" at 0,200']);
    q(el, "flow-tool-align-top")!.click();
    await settle();
    expect(h.block().split("\n").slice(0, 3).every((l) => l.endsWith(",0"))).toBe(true);
  });

  it("resizes a box by a corner, writing size", async () => {
    const h = host(pinned);
    const el = mount(pinned, h.edits);
    q(el, "flow-edit")!.click();
    pick(el, "a");
    const corner = q(el, "flow-resize-a-se")!;
    const [vx, vy] = view(el);
    const g = q(el, "flow-node-a")!;
    const box = g.getAttribute("transform") ?? "";
    expect(box).toContain("translate");
    corner.dispatchEvent(pointer("pointerdown", { clientX: 96 - (vx ?? 0), clientY: 42 - (vy ?? 0) }));
    document.dispatchEvent(pointer("pointermove", { clientX: 160 - (vx ?? 0), clientY: 70 - (vy ?? 0) }));
    document.dispatchEvent(pointer("pointerup", { clientX: 160 - (vx ?? 0), clientY: 70 - (vy ?? 0) }));
    await settle();
    expect(h.block().split("\n")[0]).toMatch(/^node a "A" at 0,0 size \d+0x\d+0$/);
    const m = /size (\d+)x(\d+)/.exec(h.block())!;
    expect(Number(m[1])).toBeGreaterThan(130);
  });

  it("groups and ungroups from the strip", async () => {
    const h = host(pinned);
    const el = mount(pinned, h.edits);
    q(el, "flow-edit")!.click();
    pick(el, "a", "b");
    q(el, "flow-tool-group")!.click();
    await settle();
    expect(h.block()).toContain('group group "Group" { a b }');
    const input = q(el, "flow-text") as HTMLInputElement;
    input.value = "Front";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(h.block()).toContain('group group "Front" { a b }');
    q(el, "flow-tool-ungroup")!.click();
    await settle();
    expect(h.block()).toBe(pinned);
  });

  it("opens a menu with a right-click, and its actions work", async () => {
    const h = host(pinned);
    const el = mount(pinned, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-c")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, ...centre(el, "c") }));
    const menu = q(el, "flow-menu")!;
    expect(menu.getAttribute("role")).toBe("menu");
    const items = Array.from(menu.querySelectorAll("button")).map((b) => b.getAttribute("data-testid"));
    expect(items).toEqual(["flow-menu-rename", "flow-menu-copy", "flow-menu-duplicate", "flow-menu-group", "flow-menu-make-block", "flow-menu-delete"]);
    expect(q(el, "flow-node-c")?.classList.contains("is-selected")).toBe(true);
    q(el, "flow-menu-delete")!.click();
    await settle();
    expect(h.block()).toBe('node a "A" at 0,0\nnode b "B" at 200,40\na -> b');
    expect(q(el, "flow-menu")).toBeNull();
  });

  it("shows the keys with ?, and Tab goes from box to box in written order", () => {
    const el = mount(pinned, host(pinned).edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "?", bubbles: true }));
    expect(q(el, "flow-help")?.textContent).toContain("Keys and gestures");
    q(el, "flow-help")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(q(el, "flow-help")).toBeNull();
    q(el, "flow-node-a")!.focus();
    q(el, "flow-node-a")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement?.getAttribute("data-testid")).toBe("flow-node-b");
    q(el, "flow-node-b")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
    expect(document.activeElement?.getAttribute("data-testid")).toBe("flow-node-a");
  });
});

describe("flow editor: placing new nodes", () => {
  const boxes = (text: string) => {
    const d = parseFlow(text).diagram;
    return new Map(d.nodes.map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0, ...nodeSize(n) }]));
  };
  const apart = (a: Box, b: Box, m: number) => a.x + a.w + m <= b.x || b.x + b.w + m <= a.x || a.y + a.h + m <= b.y || b.y + b.h + m <= a.y;

  it("puts a shape from the strip in a free place, and opens its name", async () => {
    const pinned = 'node a "Kettle" at 28,12\nnode b "Cup" at 12,147\nnode c "Tea" at 210,360\na -> b\nb -> c';
    const h = host(pinned);
    const el = mount(pinned, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-decision")!.click();
    await settle();
    const all = boxes(h.block());
    const fresh = all.get("decision")!;
    expect(fresh).toBeDefined();
    for (const id of ["a", "b", "c"]) expect(apart(fresh, all.get(id)!, 20), id).toBe(true);
    expect(fresh.x % 10).toBe(0);
    expect(fresh.y % 10).toBe(0);
    expect(q(el, "flow-node-decision")?.classList.contains("is-selected")).toBe(true);
    expect((q(el, "flow-text") as HTMLInputElement).value).toBe("Decision");
  });

  it("finds the nearest free grid place, right before left and the same row first", () => {
    const taken = [{ x: 0, y: 0, w: 100, h: 40 }];
    expect(freeSpot({ x: 300, y: 300 }, { w: 96, h: 42 }, taken)).toEqual({ x: 300, y: 300 });
    // The nearest free place: below this wide, low box is nearer than beside it.
    expect(freeSpot({ x: 0, y: 0 }, { w: 96, h: 42 }, taken)).toEqual({ x: 0, y: 70 });
    // As near above as below: below wins.
    expect(freeSpot({ x: 0, y: 30 }, { w: 96, h: 42 }, [{ x: 0, y: 0, w: 100, h: 100 }])).toEqual({ x: 0, y: 130 });
    // As near to the right as to the left: right wins.
    expect(freeSpot({ x: 0, y: 0 }, { w: 40, h: 40 }, [{ x: -500, y: -500, w: 1000, h: 470 }, { x: -500, y: 70, w: 1000, h: 470 }, { x: -20, y: -30, w: 80, h: 60 }])).toEqual({ x: 90, y: 0 });
    // Hemmed in left and right: it goes down before it goes up.
    const row = [{ x: -400, y: -10, w: 900, h: 60 }];
    const q2 = freeSpot({ x: 0, y: 0 }, { w: 96, h: 42 }, row);
    expect(q2.y).toBeGreaterThan(0);
    expect(apart({ ...q2, w: 96, h: 42 }, row[0]!, 24)).toBe(true);
  });
});

describe("flow editor: the view after a change", () => {
  const base = { cw: 600, ch: 300, zoom: 1, pan: { x: 20, y: 20 }, manual: false };

  it("grows and shrinks the canvas to the drawing, between its bounds", () => {
    expect(viewFor({ ...base, w: 400, h: 500 }).height).toBe(548);
    expect(viewFor({ ...base, w: 400, h: 100 }).height).toBe(VIEW.min);
    expect(viewFor({ ...base, w: 400, h: 2000 }).height).toBe(VIEW.max);
  });

  it("pans as little as it can to show the whole drawing", () => {
    // Fits as it is: nothing moves.
    expect(viewFor({ ...base, w: 400, h: 200 }).pan).toEqual({ x: 20, y: 20 });
    // Its right edge is past the canvas: the smallest shift left.
    const r = viewFor({ ...base, pan: { x: 300, y: 20 }, w: 400, h: 200 });
    expect(r.zoom).toBe(1);
    expect(r.pan).toEqual({ x: 600 - 16 - 400, y: 20 });
  });

  it("zooms out to fit, centred, when it cannot fit", () => {
    const r = viewFor({ ...base, w: 1200, h: 200 });
    expect(r.zoom).toBeCloseTo((600 - 32) / 1200, 5);
    expect(r.pan.x).toBeCloseTo(16, 5);
    expect(r.pan.y).toBeCloseTo((r.height - 200 * r.zoom) / 2, 5);
  });

  it("takes in view frames that reach past the drawing", () => {
    // The box to show starts 100 to the left of the picture's corner (a view frame).
    const r = viewFor({ ...base, w: 1300, h: 200, x0: -100, y0: -24 });
    expect(r.zoom).toBeCloseTo((600 - 32) / 1300, 5);
    expect(r.pan.x).toBeCloseTo(16 + 100 * r.zoom, 5);
    // Fits as it is: the smallest pan that brings the frame's left edge in.
    const s = viewFor({ ...base, pan: { x: 0, y: 40 }, w: 400, h: 200, x0: -50, y0: 0 });
    expect(s.pan).toEqual({ x: 66, y: 40 });
  });

  it("leaves a view set by hand alone, but brings the node just placed into it", () => {
    const own = { ...base, manual: true, zoom: 2, pan: { x: -500, y: -40 }, w: 1200, h: 900 };
    expect(viewFor(own)).toEqual({ zoom: 2, pan: { x: -500, y: -40 }, height: 300 });
    // A node at 600,400 in drawing units: 1200,800 on screen before the pan.
    const r = viewFor({ ...own, focus: { x: 600, y: 400, w: 100, h: 40 } });
    expect(r.zoom).toBe(2);
    expect(r.pan.x).toBe(600 - 16 - 1400);
    expect(r.pan.y).toBe(300 - 16 - 880);
  });

  it("stops following the drawing once the view is zoomed by hand, and Fit gives it back", () => {
    const el = mount(body, host(body).edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-zoombar-in")!.click();
    const t = (el.querySelector(".selfp-fle-stage") as HTMLElement).style.transform;
    expect(t).toContain("scale(1.25)");
    q(el, "flow-zoombar-fit")!.click();
    expect((el.querySelector(".selfp-fle-stage") as HTMLElement).style.transform).toContain("scale(1)");
  });

  it("creeps the view near the canvas's edge while dragging", () => {
    const r = { left: 0, top: 0, right: 600, bottom: 300, width: 600 };
    expect(edgeSpeed(r, { clientX: 300, clientY: 150 })).toEqual({ x: 0, y: 0 });
    expect(edgeSpeed(r, { clientX: 598, clientY: 150 }).x).toBeGreaterThan(7);
    expect(edgeSpeed(r, { clientX: 300, clientY: 2 }).y).toBeLessThan(-7);
    expect(edgeSpeed(r, { clientX: 590, clientY: 150 }).x).toBeLessThan(edgeSpeed(r, { clientX: 599, clientY: 150 }).x);
    expect(edgeSpeed({ ...r, width: 0 }, { clientX: 599, clientY: 150 })).toEqual({ x: 0, y: 0 });
  });
});

describe("flow editor: drawn again", () => {
  it("moves into the engine's new element with its state, without drawing afresh", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-api")!.dispatchEvent(pointer("pointerdown", centre(el, "api")));
    document.dispatchEvent(pointer("pointerup", centre(el, "api")));
    q(el, "flow-color-teal")!.click();
    await settle();
    const svg = el.querySelector(".selfp-fle-stage svg");
    // The engine draws the new text in a new element, and the old one goes.
    const next = mount(h.block(), h.edits);
    el.remove();
    expect(q(next, "flow-canvas")).not.toBeNull();
    expect(next.querySelector(".selfp-fle-stage svg")).toBe(svg);
    expect(q(next, "flow-node-api")?.classList.contains("is-selected")).toBe(true);
    // The undo stack came along: it writes from the new element.
    q(next, "flow-tool-undo")!.click();
    await settle();
    expect(h.block()).toBe(body);
    expect(q(next, "flow-node-api")?.classList.contains("is-selected")).toBe(true);
  });

  it("stays open when the text changed from elsewhere, and draws that text", () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    el.remove();
    const other = `${body}\nnode extra`;
    const next = mount(other, h.edits);
    expect(q(next, "flow-canvas")).not.toBeNull();
    expect(q(next, "flow-node-extra")).not.toBeNull();
  });

  it("is not there at all in an export, even with a host", () => {
    const box = document.createElement("div");
    box.setAttribute("data-self-static", "");
    const el = mount(body, host(body).edits, box);
    expect(el.querySelector("[data-testid^='flow-']")).toBeNull();
  });
});

/**
 * A host that answers each write when the test says: `true` passes it to `inner`, `false`
 * refuses it, "throw" rejects the promise, "done" says yes to a write the test already made
 * with `apply`. `waiting` holds the writes not yet answered, oldest first.
 */
function gate(inner: EditHost) {
  type Answer = boolean | "throw" | "done";
  const waiting: { el: Element; req: EditRequest; answer: (a: Answer) => void }[] = [];
  const edits: EditHost = {
    read: inner.read,
    propose: (el, req) =>
      new Promise<boolean>((ok, fail) => {
        waiting.push({ el, req, answer: (a) => (a === "throw" ? fail(new Error("the host went away")) : ok(a === "done" ? true : a ? inner.propose(el, req) : false)) });
      }),
  };
  const answer = async (a: Answer) => {
    await settle();
    const w = waiting.shift();
    expect(w, "a write waiting for its answer").toBeDefined();
    w!.answer(a);
    await settle();
  };
  /** Makes the oldest waiting write in the host's text, without answering it yet. */
  const apply = async () => {
    await settle();
    const w = waiting[0];
    expect(w, "a write waiting for its answer").toBeDefined();
    expect(await inner.propose(w!.el, w!.req)).toBe(true);
  };
  return { edits, answer, apply, waiting };
}
const undoOff = (el: ParentNode) => (q(el, "flow-tool-undo") as HTMLButtonElement).disabled;
const said = (el: ParentNode) => el.querySelector(".selfp-fle-status")?.textContent ?? "";

describe("flow editor: refused writes", () => {
  it("goes back to the last accepted text when two queued writes are refused", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    q(el, "flow-shape-rect")!.click();
    expect(q(el, "flow-node-n1")).not.toBeNull();
    expect(q(el, "flow-node-n2")).not.toBeNull();
    await g.answer(false);
    await settle();
    // The write behind the refused one is dropped, never asked: it was made on top of it.
    expect(g.waiting).toHaveLength(0);
    expect(q(el, "flow-node-n1")).toBeNull();
    expect(q(el, "flow-node-n2")).toBeNull();
    expect(h.block()).toBe(body);
    expect(said(el)).toMatch(/^Not changed/);
    expect(undoOff(el)).toBe(true);
    expect((q(el, "flow-tool-redo") as HTMLButtonElement).disabled).toBe(true);
  });

  it("drops what was queued behind a refused write, and writes the next change from the accepted text", async () => {
    const start = 'node a "A"\nnode b "B"\na -> b';
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const state = { text: start, asked: [] as EditRequest[] };
    const inner: EditHost = {
      read: async () => state.text,
      propose: async (_el, req) => {
        state.asked.push(req);
        const c = req.changes[0]!;
        const bytes = enc.encode(state.text);
        if (dec.decode(bytes.slice(c.from, c.to)) !== c.expect) return false;
        state.text = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
        return true;
      },
    };
    const g = gate(inner);
    const page = document.createElement("div");
    page.setAttribute("data-self-flow-file", "");
    const el = mount(start, g.edits, page);
    q(el, "flow-lib-database")!.click();
    q(el, "flow-lib-cloud")!.click();
    await g.answer(false);
    await settle();
    // A file's tab writes the whole text: the cloud's write would carry the refused database in.
    expect(g.waiting).toHaveLength(0);
    expect(state.text).toBe(start);
    expect(q(el, "flow-node-database")).toBeNull();
    expect(q(el, "flow-node-cloud")).toBeNull();
    q(el, "flow-lib-note")!.click();
    await g.answer(true);
    expect(state.text).toContain('node note "Note" :note');
    expect(state.text).not.toMatch(/database|cloud/);
    expect(said(el)).not.toMatch(/Not changed/);
    q(el, "flow-tool-undo")!.click();
    await g.answer(true);
    expect(state.text).toBe(start);
    expect(undoOff(el)).toBe(true);
  });

  it("goes back when the write's promise is rejected", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    expect(q(el, "flow-node-n1")).not.toBeNull();
    await g.answer("throw");
    expect(q(el, "flow-node-n1")).toBeNull();
    expect(said(el)).toMatch(/^Not changed/);
    expect(undoOff(el)).toBe(true);
    // And the editor goes on writing.
    q(el, "flow-shape-rect")!.click();
    await g.answer(true);
    expect(h.block()).toMatch(/^node n1\b/m);
    expect(q(el, "flow-node-n1")).not.toBeNull();
  });

  it("undoes to the text before the last accepted change after a rollback", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    await g.answer(true);
    const accepted = h.block();
    expect(accepted).not.toBe(body);
    q(el, "flow-shape-rect")!.click();
    q(el, "flow-shape-rect")!.click();
    await g.answer(false);
    await settle();
    expect(g.waiting).toHaveLength(0);
    expect(h.block()).toBe(accepted);
    expect(q(el, "flow-node-n1")).not.toBeNull();
    expect(q(el, "flow-node-n2")).toBeNull();
    expect(q(el, "flow-node-n3")).toBeNull();
    // One step back, to the text before the accepted change; and redo returns to it.
    q(el, "flow-tool-undo")!.click();
    await g.answer(true);
    expect(h.block()).toBe(body);
    expect(undoOff(el)).toBe(true);
    q(el, "flow-tool-redo")!.click();
    await g.answer(true);
    expect(h.block()).toBe(accepted);
  });

  it("keeps an undo or redo step whose write is refused", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    await g.answer(true);
    const added = h.block();
    q(el, "flow-tool-undo")!.click();
    await g.answer(false);
    expect(q(el, "flow-node-n1")).not.toBeNull();
    expect(undoOff(el)).toBe(false);
    q(el, "flow-tool-undo")!.click();
    await g.answer(true);
    expect(h.block()).toBe(body);
    q(el, "flow-tool-redo")!.click();
    await g.answer(false);
    expect(q(el, "flow-node-n1")).toBeNull();
    expect((q(el, "flow-tool-redo") as HTMLButtonElement).disabled).toBe(false);
    q(el, "flow-tool-redo")!.click();
    await g.answer(true);
    expect(h.block()).toBe(added);
  });

  it("does not fold a nudge after an undo into the nudges before it", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-node-web")!.dispatchEvent(pointer("pointerdown", centre(el, "web")));
    document.dispatchEvent(pointer("pointerup", centre(el, "web")));
    const nudge = () => q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    nudge();
    await settle();
    q(el, "flow-tool-undo")!.click();
    await settle();
    expect(h.block()).toBe(body);
    nudge();
    await settle();
    expect(h.block()).not.toBe(body);
    // Its own step: undo takes it back.
    expect(undoOff(el)).toBe(false);
    q(el, "flow-tool-undo")!.click();
    await settle();
    expect(h.block()).toBe(body);
  });

  it("ends a drag begun on a text that is then refused, without writing it", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-tool-direction")!.click();
    const c = centre(el, "web");
    q(el, "flow-node-web")!.dispatchEvent(pointer("pointerdown", c));
    document.dispatchEvent(pointer("pointermove", { clientX: c.clientX + 60, clientY: c.clientY + 40 }));
    await g.answer(false);
    expect(said(el)).toMatch(/^Not changed/);
    // Its places were measured on the refused drawing: letting go writes nothing.
    document.dispatchEvent(pointer("pointerup", { clientX: c.clientX + 60, clientY: c.clientY + 40 }));
    await settle();
    expect(g.waiting).toHaveLength(0);
    expect(h.block()).toBe(body);
  });

  it("draws the reading again when a write is refused after Done", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    const nodes = () => el.querySelectorAll(".selfp-fl-node").length;
    const was = nodes();
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    q(el, "flow-done")!.click();
    expect(nodes()).toBe(was + 1);
    await g.answer(false);
    expect(nodes()).toBe(was);
    expect(q(el, "flow-edit")).not.toBeNull();
  });

  it("keeps showing its own writes when the engine draws one before its answer", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    q(el, "flow-shape-rect")!.click();
    // The host takes the first write and the engine draws it before the answer comes back.
    await g.apply();
    el.remove();
    const next = mount(h.block(), g.edits);
    expect(q(next, "flow-node-n1")).not.toBeNull();
    expect(q(next, "flow-node-n2")).not.toBeNull();
    await g.answer("done");
    await g.answer(true);
    expect(h.block()).toMatch(/^node n2\b/m);
    expect(q(next, "flow-node-n2")).not.toBeNull();
    // What is shown is what the document holds: undo writes from it.
    q(next, "flow-tool-undo")!.click();
    await g.answer(true);
    expect(q(next, "flow-node-n2")).toBeNull();
    expect(h.block()).toMatch(/^node n1\b/m);
    expect(h.block()).not.toMatch(/^node n2\b/m);
  });

  it("keeps an edit on its way when the engine draws the unchanged text again", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    await settle();
    // Something else in the document changed: every block is drawn again, this one as it was.
    el.remove();
    const next = mount(body, g.edits);
    expect(q(next, "flow-node-n1")).not.toBeNull();
    await g.answer(true);
    expect(h.block()).toMatch(/^node n1\b/m);
    expect(q(next, "flow-node-n1")).not.toBeNull();
    expect(undoOff(next)).toBe(false);
  });

  it("drops its unanswered writes when the text changes from elsewhere", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    await settle();
    // Changed from elsewhere while the write waits; the engine draws that text.
    const other = `${body}\nnode extra`;
    h.state.text = h.state.text.replace(body, other);
    el.remove();
    const next = mount(other, g.edits);
    expect(q(next, "flow-node-extra")).not.toBeNull();
    expect(q(next, "flow-node-n1")).toBeNull();
    expect(undoOff(next)).toBe(true);
    // The overtaken write's answer comes later; it does not make its text the accepted one.
    // (The host took it, so the document now holds both changes; the engine draws that next.)
    await g.answer(true);
    expect(h.block()).toMatch(/^node n1\b/m);
    // So a refusal, until then, goes back to the text drawn (with `extra`), not to the
    // overtaken write's text (without it).
    q(next, "flow-shape-cloud")!.click();
    await settle();
    await settle();
    expect(q(next, "flow-node-extra")).not.toBeNull();
    expect(said(next)).toMatch(/^Not changed/);
  });

  it("does not write a change overtaken from elsewhere while it was reading the file", async () => {
    for (const page of ["file", undefined] as const) {
      const h = host(body);
      let release!: () => void;
      const reading = new Promise<void>((r) => (release = r));
      const edits: EditHost = {
        read: async (el, file) => {
          await reading;
          return h.edits.read(el, file);
        },
        propose: h.edits.propose,
      };
      let wrap: HTMLElement | undefined;
      if (page) {
        wrap = document.createElement("div");
        wrap.setAttribute("data-self-flow-file", "");
      }
      const el = mount(body, edits, wrap);
      if (!page) q(el, "flow-edit")!.click();
      q(el, "flow-shape-rect")!.click();
      expect(q(el, "flow-node-n1"), page).not.toBeNull();
      await settle();
      // Changed from elsewhere while the write waits for the file; the engine draws that text.
      const other = `${body}\nnode extra`;
      h.state.text = h.state.text.replace(body, other);
      el.remove();
      wrap?.remove();
      const next = mount(other, edits, page ? wrap : undefined);
      expect(q(next, "flow-node-n1"), page).toBeNull();
      release();
      await settle();
      // Nothing is asked: the change was made on a text the block no longer has.
      expect(h.state.asked, page).toHaveLength(0);
      expect(h.block(), page).toBe(other);
      forgetEditors();
      document.body.innerHTML = "";
    }
  });

  it("does not take over a twin block with the text of a write drawn before its answer", async () => {
    const h = host(body);
    const g = gate(h.edits);
    const el = mount(body, g.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-shape-rect")!.click();
    // The host takes the write and the engine draws it before the answer comes back.
    await g.apply();
    el.remove();
    const next = mount(h.block(), g.edits);
    await g.answer("done");
    expect(q(next, "flow-node-n1")).not.toBeNull();
    // A second block with the same text (a copy pasted further down) is drawn: it is its own.
    const twin = mount(h.block(), g.edits);
    expect(q(next, "flow-node-n1")).not.toBeNull();
    expect(q(next, "flow-canvas")).not.toBeNull();
    expect(q(twin, "flow-edit")).not.toBeNull();
  });
});

describe("flow editor: Space to pan", () => {
  for (const [name, away] of [
    ["focus leaves the editor", (el: HTMLElement) => q(el, "flow-canvas")!.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }))],
    ["the window loses focus", () => window.dispatchEvent(new Event("blur"))],
  ] as const) {
    it(`forgets a held Space when ${name}`, async () => {
      const h = host(body);
      const el = mount(body, h.edits);
      q(el, "flow-edit")!.click();
      q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
      away(el);
      // The keyup went elsewhere: the next left click is a click, not a pan.
      const c = centre(el, "web");
      q(el, "flow-node-web")!.dispatchEvent(pointer("pointerdown", c));
      document.dispatchEvent(pointer("pointermove", { clientX: c.clientX + 60, clientY: c.clientY }));
      document.dispatchEvent(pointer("pointerup", { clientX: c.clientX + 60, clientY: c.clientY }));
      await settle();
      expect(h.block()).toContain(" at ");
    });
  }

  it("pans while Space is held", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    q(el, "flow-edit")!.click();
    q(el, "flow-canvas")!.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    const c = centre(el, "web");
    q(el, "flow-node-web")!.dispatchEvent(pointer("pointerdown", c));
    document.dispatchEvent(pointer("pointermove", { clientX: c.clientX + 60, clientY: c.clientY }));
    document.dispatchEvent(pointer("pointerup", { clientX: c.clientX + 60, clientY: c.clientY }));
    await settle();
    expect(h.block()).toBe(body);
  });

  it("takes off every window listener it puts on, however often it is drawn", () => {
    const on = vi.spyOn(window, "addEventListener");
    const off = vi.spyOn(window, "removeEventListener");
    // The spies take the type of `addEventListener`'s last overload (a worker's events, which
    // have no "blur"), so the calls are read as plain lists: an event name, then a listener.
    const blurs = (calls: readonly (readonly unknown[])[]) => calls.filter((c) => c[0] === "blur").map((c) => c[1]);
    try {
      const el = mount(body, host(body).edits);
      q(el, "flow-edit")!.click();
      q(el, "flow-tool-full")!.click();
      q(el, "flow-tool-back")!.click();
      q(el, "flow-done")!.click();
      expect(blurs(on.mock.calls).length).toBeGreaterThan(0);
      expect(new Set(blurs(off.mock.calls))).toEqual(new Set(blurs(on.mock.calls)));
      expect(blurs(off.mock.calls)).toHaveLength(blurs(on.mock.calls).length);
    } finally {
      on.mockRestore();
      off.mockRestore();
    }
  });
});

describe("flow editor: steps placed and made from records (D251)", () => {
  const made: LinkedView[] = [];
  afterEach(() => {
    for (const v of made) live.delete(v);
    made.length = 0;
  });
  const frame = () => new Promise((r) => setTimeout(r, 40));
  const col = (name: string, type: Column["type"] = "text", choices?: string[]): Column => ({ name, type, ...(choices ? { choices } : {}) });

  /** The records `tasks` on the page, as a data view would offer them. */
  function tasks(): Row[] {
    const columns = [col("task"), col("status", "choice", ["todo", "doing", "done"]), col("after")];
    const p = { source: { name: "tasks", file: null, format: "csv", body: [0, 0], view: [0, 0] }, columns, records: [], view: {} } as unknown as Payload;
    const rows: Row[] = [
      ["Book the ferry", "done", ""],
      ["Pack the bags", "doing", "Book the ferry"],
      ["Catch the train", "todo", "Pack the bags"],
    ].map((cells, index) => ({ index, start: 0, end: 0, cells }));
    const el = document.createElement("div");
    document.body.append(el);
    const view: LinkedView = { p, rows, el, readonly: false, pickRecord() {}, showPick() {}, windowHook: null, write: async () => undefined, openSheet() {} };
    live.add(view);
    made.push(view);
    return rows;
  }

  it("writes a whole text from outside as one undo step, drawn at once with the editor closed", async () => {
    const h = host(body);
    const el = mount(body, h.edits);
    const ed = editorFor(el);
    expect(ed?.editing).toBe(false);
    const next = `${body}\nnode extra "Extra"`;
    const done = ed?.commitWhole(next, "Add a record as a step");
    expect(el.querySelector('.selfp-fl-node[data-id="extra"]')).not.toBeNull();
    expect(await done).toBe(true);
    expect(h.state.asked.map((r) => r.label)).toEqual(["Add a record as a step"]);
    expect(h.block()).toBe(next);
    ed?.undo();
    await settle();
    expect(h.block()).toBe(body);
  });

  it("draws the text before it again when the host refuses", async () => {
    const h = host(body);
    h.state.refuse = true;
    const el = mount(body, h.edits);
    expect(await editorFor(el)?.commitWhole(`${body}\nnode extra "Extra"`, "Add a record as a step")).toBe(false);
    expect(el.querySelector('.selfp-fl-node[data-id="extra"]')).toBeNull();
    expect(h.block()).toBe(body);
  });

  it("adds the records not drawn from the strip: one write into the block", async () => {
    tasks();
    const src = 'set data=tasks\nnode ferry "Book the ferry"';
    const h = host(src);
    const el = mount(src, h.edits);
    const add = el.querySelector<HTMLButtonElement>('[data-testid="flow-records-add"]');
    expect(add?.closest(".selfp-fl-record")?.querySelector(".selfp-fl-record-count")?.textContent).toBe("1 of 3 records drawn");
    add?.click();
    await settle();
    expect(h.state.asked.map((r) => r.label)).toEqual(["Add 2 records as steps"]);
    expect(h.block()).toBe(
      ['set data=tasks', 'node ferry "Book the ferry"', 'node pack-the-bags "Pack the bags" record="Pack the bags"', 'node catch-the-trai "Catch the train" record="Catch the train"', "ferry -> pack-the-bags", "pack-the-bags -> catch-the-trai"].join("\n"),
    );
    // Drawn at once, before the page draws the block again.
    expect(el.querySelector('.selfp-fl-node[data-id="catch-the-trai"]')).not.toBeNull();
  });

  it("draws lanes from a column of the records, never writing them, and moves a step with its record", async () => {
    const rows = tasks();
    const src = 'set data=tasks lane=status\nnode ferry "Book the ferry"\nnode bags "Pack" record="Pack the bags"\nnode sea "Cross the sea"';
    const h = host(src);
    const el = mount(src, h.edits);
    const lanes = () => [...el.querySelectorAll(".selfp-fl-group.is-lane")].map((g) => g.getAttribute("data-id"));
    expect(lanes()).toEqual(["lane-doing", "lane-done"]);
    (rows[1] as Row).cells[1] = "done";
    linksChanged();
    await frame();
    expect(lanes()).toEqual(["lane-done"]);
    expect(h.state.asked).toEqual([]);
    expect(h.block()).toBe(src);
  });
});

describe("flow editor: one part placed many times, and rules (D256)", () => {
  const CELL = 'block cell "Cell {i}" {\n  node a "A"\n}';
  const pick = (el: HTMLElement, id: string, shift = false) => {
    q(el, id)!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, shiftKey: shift }));
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0 }));
  };
  const said = (el: ParentNode) => el.querySelector(".selfp-fle-status")?.textContent ?? "";
  const set = (el: HTMLElement, id: string, value: string, change = true) => {
    const input = q(el, id) as HTMLInputElement;
    input.value = value;
    if (change) input.dispatchEvent(new Event("change"));
  };

  it("repeats a placement from its strip: one line in the text, one undo step", async () => {
    const t = fileTab(`${CELL}\nuse cell as p1 at 0,0`);
    pick(t.el, "flow-node-p1.a");
    set(t.el, "flow-repeat-across", "4", false);
    q(t.el, "flow-repeat-make")!.click();
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("repeat cell as p 4 across at 0,0 gap 20");
    expect(t.state.asked).toHaveLength(1);
    for (const id of ["p1", "p2", "p3", "p4"]) expect(q(t.el, `flow-group-${id}`)).not.toBeNull();
    expect(q(t.el, "flow-group-p1")?.classList.contains("is-selected")).toBe(true);
    expect(q(t.el, "flow-node-p3.a")?.getAttribute("aria-label")).toMatch(/^A\./);
    q(t.el, "flow-tool-undo")!.click();
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("use cell as p1 at 0,0");
  });

  it("changes the repeat line from any copy's strip, for every copy", async () => {
    const t = fileTab(`${CELL}\nrepeat cell as c 3 at 0,0 gap 20 n={i*2}`);
    pick(t.el, "flow-node-c2.a");
    expect(q(t.el, "flow-inspector")?.textContent).toContain("block cell · repeat c, 3 copies");
    expect((q(t.el, "flow-prop-value-n") as HTMLInputElement).value).toBe("{i*2}");
    set(t.el, "flow-repeat-down", "2");
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("repeat cell as c 3x2 at 0,0 gap 20 n={i*2}");
    expect(q(t.el, "flow-group-c6")).not.toBeNull();
    // Past the ceiling: nothing is written, and the status line says why.
    set(t.el, "flow-repeat-across", "300");
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("repeat cell as c 3x2 at 0,0 gap 20 n={i*2}");
    expect(said(t.el)).toBe("That would make 600 copies, and one line makes at most 500.");
  });

  it("adds copies with the handle at the end of the row, and takes them away", async () => {
    const t = fileTab(`${CELL}\nrepeat cell as c 3 at 0,0 gap 20`);
    pick(t.el, "flow-node-c1.a");
    const ed = editorFor(t.el) as unknown as { zoom: number; drawn: { lay: { groups: Map<string, Box> } } };
    const step = (ed.drawn.lay.groups.get("c1")?.w ?? 0) + 20;
    const drag = (dx: number) => {
      q(t.el, "flow-repeat-x")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 0, clientY: 0 }));
      document.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: Math.round(dx * ed.zoom), clientY: 0 }));
      document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, clientX: Math.round(dx * ed.zoom), clientY: 0 }));
    };
    expect(q(t.el, "flow-repeat-y")).toBeNull(); // a row grows across
    drag(step * 2);
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("repeat cell as c 5 across at 0,0 gap 20");
    pick(t.el, "flow-node-c1.a");
    drag(-step * 10);
    await settle();
    expect(t.state.text.split("\n").at(-1)).toBe("repeat cell as c 1 across at 0,0 gap 20");
  });

  it("keeps a copy (it has no line to take away), and says what to do instead", async () => {
    const t = fileTab(`${CELL}\nrepeat cell as c 3 at 0,0 gap 20`);
    pick(t.el, "flow-node-c2.a");
    await editorFor(t.el)?.remove();
    expect(t.state.text.split("\n").at(-1)).toBe("repeat cell as c 3 at 0,0 gap 20");
    expect(said(t.el)).toContain("The copies of repeat c come and go with how many it makes");
  });

  it("gives boxes the same width, and keeps it with “…and keep it”", async () => {
    const t = fileTab('node a "A" at 0,0 size 120x40\nnode b "B" at 200,0 size 60x30');
    pick(t.el, "flow-node-a");
    pick(t.el, "flow-node-b", true);
    q(t.el, "flow-prop-same-width")!.click();
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0 size 120x40\nnode b "B" at 200,0 size 120x30');
    // (Both are still picked.)
    q(t.el, "flow-tool-keep")!.click();
    q(t.el, "flow-prop-same-size")!.click();
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0 size 120x40\nnode b "B" at 200,0 size 120x40\nkeep a b same-size');
  });

  it("puts one thing beside another, middle to middle, and writes the rule in its own words", async () => {
    const t = fileTab('node a "A" at 0,0 size 100x40\nnode b "B" at 300,100 size 60x40');
    pick(t.el, "flow-node-a");
    pick(t.el, "flow-node-b", true);
    q(t.el, "flow-tool-keep")!.click();
    q(t.el, "flow-prop-beside")!.click();
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0 size 100x40\nnode b "B" at 300,0 size 60x40\nkeep b right-of a gap=200');
    pick(t.el, "flow-node-b");
    expect(q(t.el, "flow-inspector")?.textContent).toContain("Kept: B right of A, 200 apart");
  });
});
