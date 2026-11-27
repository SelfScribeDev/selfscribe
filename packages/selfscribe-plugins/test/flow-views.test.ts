// @vitest-environment happy-dom
// `flow` views (named windows onto a diagram) and showing a diagram, or a view of it, in another block.

import { afterEach, describe, expect, it } from "vitest";
import type { EditHost, HydrateContext } from "selfscribe/client";
import { parseFlow } from "../src/client/flow-parse.js";
import { addView, removeView, renameView, setView } from "../src/client/flow-edit.js";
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
const errs = (text: string) => parseFlow(text).errors.map((e) => `${e.line} ${e.message}`);

const orders = ['diagram orders "Orders"', 'node cart "Cart" at 0,0', 'node pay "Pay" at 200,0', 'node ship "Ship" at 400,0', "cart -> pay -> ship", 'step "Pay": pay', 'view checkout "Checkout" at -10,-10 size 330x80 step=1', "view all at -20,-20 size 560x120"].join("\n");

function mount(body: string, host: FlowHost = {}, edits?: EditHost, root?: HTMLElement): HTMLElement {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "flow");
  el.textContent = body;
  (root ?? document.body).append(el);
  if (root && !root.isConnected) document.body.append(root);
  const ctx: HydrateContext = { name: "flow", root: document, warnOnce: () => undefined, ...(edits ? { edits } : {}) };
  createFlowClient(host).hydrate(el, ctx);
  return el;
}
const q = (el: ParentNode, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

describe("flow views: the words", () => {
  it("reads views, a diagram's name, hidden and from", () => {
    const d = parseFlow(`${orders}\nset hidden=on`).diagram;
    expect(d.name).toBe("orders");
    expect(d.title).toBe("Orders");
    expect(d.hidden).toBe(true);
    expect(d.views).toEqual([
      { name: "checkout", title: "Checkout", x: -10, y: -10, w: 330, h: 80, step: 1, line: 7 },
      { name: "all", title: "", x: -20, y: -20, w: 560, h: 120, line: 8 },
    ]);
    expect(parseFlow("from orders.flow").diagram.source).toEqual({ file: "orders.flow", line: 1 });
    expect(parseFlow("from parts/orders.flow view checkout\nset moving=on").diagram.source).toEqual({ file: "parts/orders.flow", view: "checkout", line: 1 });
    expect(parseFlow("from orders view checkout").diagram.source).toEqual({ name: "orders", view: "checkout", line: 1 });
  });

  it("says what is wrong with a view, with its line", () => {
    expect(errs("node a\nview v at 0,0")).toEqual(['2 view "v" needs at X,Y and size WxH']);
    expect(errs("node a\nview v at 0,0 size 10x10\nview v at 0,0 size 10x10")).toEqual(['3 there is already a view called "v"']);
    expect(errs("node a\nview v at 0,0 size 100x100 start=ghost")).toEqual(['2 no node called "ghost"']);
    expect(errs("node a\nview v at 0,0 size 100x100 step=3")).toEqual(["2 there is no step 3: this diagram has no steps"]);
    expect(errs("from orders.flow view")).toEqual(["1 view needs a name: from orders.flow view checkout"]);
    expect(errs('from "x"')).toEqual(["1 from names a diagram: from orders.flow view checkout"]);
  });

  it("adds, moves, renames and removes views in the text", () => {
    const a = addView("node a\nnode b", "Top half", { x: 0.4, y: 10, w: 300, h: 120.6 });
    expect(a.name).toBe("top-half");
    expect(a.text).toBe('node a\nnode b\nview top-half "Top half" at 0,10 size 300x121');
    const b = setView(a.text, "top-half", { x: 20, y: 30, w: 400, h: 200 });
    expect(b.split("\n")[2]).toBe('view top-half "Top half" at 20,30 size 400x200');
    expect(renameView(b, "top-half", "The top")).toContain('view top-half "The top" at 20,30');
    expect(renameView(b, "top-half", "", "upper")).toContain("view upper at 20,30");
    expect(removeView(b, "top-half")).toBe("node a\nnode b");
    expect(addView(a.text, "Top half", { x: 0, y: 0, w: 50, h: 50 }).name).toBe("top-half2");
  });
});

describe("flow views: showing a diagram elsewhere", () => {
  it("shows a named diagram on the same page, cropped to its view", async () => {
    mount(orders);
    const el = mount("from orders view checkout");
    await settle();
    const svg = el.querySelector("svg.selfp-fl-svg")!;
    expect(svg.classList.contains("is-cropped")).toBe(true);
    const [x, y, w, h] = (svg.getAttribute("viewBox") ?? "").split(" ").map(Number);
    expect([w, h]).toEqual([330, 80]);
    expect(typeof x).toBe("number");
    expect(typeof y).toBe("number");
    expect(svg.getAttribute("aria-label")).toBe("Checkout");
    // The view's step: the steps start at 1, and the reader's features work in it.
    expect(el.querySelector(".selfp-fl-step-count")?.textContent).toBe("Step 1 of 1");
  });

  it("finds the named diagram by the text it kept, even when each block has its own root", async () => {
    const src = mount(orders);
    // Drawn: the element holds the drawing now, not its text.
    expect(src.textContent).not.toContain("diagram orders");
    const box = document.createElement("section");
    document.body.append(box);
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "flow");
    el.textContent = "from orders view checkout";
    box.append(el);
    createFlowClient({}).hydrate(el, { name: "flow", root: box, warnOnce: () => undefined });
    await settle();
    expect(el.querySelector(".selfp-card-error")).toBeNull();
    expect(el.querySelector("svg.is-cropped")).not.toBeNull();
  });

  it("finds a diagram that is not drawn at all in the document's text", async () => {
    const page = ["# Booking", "", "```flow", "from orders view all", "```", "", "Far below:", "", "~~~~ flow", orders, "set hidden=on", "~~~~", ""].join("\n");
    const edits: EditHost = { read: async () => page, propose: async () => false };
    const el = mount("from orders view all", {}, edits);
    await settle();
    expect(el.querySelector(".selfp-card-error")).toBeNull();
    expect(el.querySelectorAll(".selfp-fl-node")).toHaveLength(3);
    // And says what there is when the name is wrong.
    const bad = mount("from order view all", {}, edits);
    await settle();
    expect(bad.querySelector(".selfp-card-error")?.textContent).toContain('there is no diagram called "order" on this page. The diagrams with names here are orders.');
  });

  it("reads a file through the host, draws it again when it changes, and opens it", async () => {
    let text = orders;
    let listener: ((key: string) => void) | null = null;
    const opened: string[] = [];
    const host: FlowHost = {
      readFile: async (_el, path) => (path === "orders.flow" ? { key: "shop/orders.flow", text } : null),
      onDocumentChange: (fn) => {
        listener = fn;
        return () => (listener = null);
      },
      openDocument: (key) => opened.push(key),
    };
    const el = mount("from orders.flow view all\nset colors=plain", host);
    expect(el.querySelector(".selfp-fl-showing-wait")).not.toBeNull();
    await settle();
    expect(el.querySelectorAll(".selfp-fl-node")).toHaveLength(3);
    expect(el.querySelector("svg.selfp-fl-svg")?.classList.contains("is-plain")).toBe(true);
    text = `${orders}\nnode extra at 0,40`;
    (listener as unknown as (k: string) => void)("shop/orders.flow");
    await settle();
    expect(el.querySelectorAll(".selfp-fl-node")).toHaveLength(4);
    const open = q(el, "flow-open")!;
    expect(open.getAttribute("title")).toMatch(/nothing of its own to edit/);
    open.click();
    expect(opened).toEqual(["shop/orders.flow"]);
  });

  it("says which file or view is missing, and lists the views there are", async () => {
    const host: FlowHost = { readFile: async (_el, path) => (path === "orders.flow" ? { key: "orders.flow", text: orders } : null) };
    const a = mount("from nowhere.flow", host);
    const b = mount("\nfrom orders.flow view basket", host);
    const c = mount("from missing view x");
    const d = mount("from orders.flow");
    await settle();
    expect(a.querySelector(".selfp-card-error")?.textContent).toContain('Line 1: there is no file called "nowhere.flow" next to this document.');
    expect(b.querySelector(".selfp-card-error")?.textContent).toContain('Line 2: orders.flow has no view called "basket". Its views are checkout and all.');
    expect(c.querySelector(".selfp-card-error")?.textContent).toContain('there is no diagram called "missing" on this page');
    expect(d.querySelector(".selfp-card-error")?.textContent).toContain("diagrams from other files show in the app");
  });

  it("offers no editor on a showing, even where the text can be changed", async () => {
    mount(orders);
    const edits: EditHost = { read: async () => "", propose: async () => false };
    const el = mount("from orders view checkout", {}, edits);
    await settle();
    expect(q(el, "flow-edit")).toBeNull();
    expect(q(el, "flow-open")).not.toBeNull();
  });

  it("draws a hidden diagram nowhere but its views; in an editor, says so", async () => {
    const reader = mount(`${orders}\nset hidden=on`);
    expect(reader.childNodes).toHaveLength(0);
    const edits: EditHost = { read: async () => "", propose: async () => false };
    const editor = mount(`${orders}\nset hidden=on`, {}, edits);
    expect(editor.textContent).toContain("Diagram orders: shown through its views.");
    expect(q(editor, "flow-edit")).not.toBeNull();
    // Its views still show.
    const el = mount("from orders view all");
    await settle();
    expect(el.querySelectorAll(".selfp-fl-node")).toHaveLength(3);
  });
});

describe("flow views: the example document", () => {
  it("reads cleanly, and every view it shows exists", async () => {
    const { readFileSync } = await import("node:fs");
    const text = readFileSync("../../examples/flow-studio.self", "utf8");
    // A block's first line may end with size words (```flow maxwidth:500px).
    const blocks = [...text.matchAll(/^```flow(?: [^\r\n]*)?\r?\n([\s\S]*?)```/gm)].map((m) => m[1] ?? "");
    expect(blocks.length).toBe(5);
    for (const b of blocks) expect(parseFlow(b).errors, b).toEqual([]);
    const views = parseFlow(blocks[0] ?? "").diagram.views.map((v) => v.name);
    for (const b of blocks.slice(1, 3)) expect(views).toContain(parseFlow(b).diagram.source?.view);
    // The screen between shows: a state, shown at the second step.
    expect(parseFlow(blocks[3] ?? "").diagram.steps[1]?.state).toBe("cleaning");
    // The screens: one block, placed three times, each with its own name.
    const screens = parseFlow(blocks[4] ?? "").diagram;
    expect(screens.uses.map((u) => u.id)).toEqual(["one", "two", "three"]);
    expect(screens.nodes.filter((n) => n.id.endsWith(".door")).map((n) => n.text)).toEqual(["Door to Screen One", "Door to Screen Two", "Door to Screen Three"]);
    // Drawn on one page, each showing finds its view.
    for (const b of blocks) mount(b.replace(/\n$/, ""));
    await settle();
    expect(document.querySelectorAll(".selfp-card-error")).toHaveLength(0);
    expect(document.querySelectorAll("svg.is-cropped")).toHaveLength(2);
  });
});

describe("flow views: in the editor", () => {
  function host(body: string) {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const state = { text: body };
    const edits: EditHost = {
      read: async () => state.text,
      propose: async (_el, req) => {
        const c = req.changes[0]!;
        const bytes = enc.encode(state.text);
        state.text = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
        return true;
      },
    };
    return { state, edits };
  }
  const file = (body: string) => {
    const h = host(body);
    const page = document.createElement("div");
    page.setAttribute("data-self-flow-file", "");
    return { ...h, el: mount(body, {}, h.edits, page) };
  };

  it("adds a view of what the canvas shows, names it in place, and lists it", async () => {
    const t = file('node a "A" at 0,0\nnode b "B" at 200,0');
    q(t.el, "flow-tool-add-view")!.click();
    await settle();
    expect(t.state.text).toMatch(/\nview view-1 "View 1" at -?\d+,-?\d+ size \d+x\d+$/);
    const input = q(t.el, "flow-text") as HTMLInputElement;
    input.value = "Both";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(t.state.text).toMatch(/\nview view-1 "Both" at/);
    expect(q(t.el, "flow-view-view-1")?.textContent).toContain("Both");
    expect(q(t.el, "flow-viewframe-view-1")).not.toBeNull();
  });

  it("moves a view by its frame and deletes it from the list", async () => {
    const t = file('node a "A" at 0,0\nview v "V" at 0,0 size 200x100');
    const frame = q(t.el, "flow-viewframe-v")!;
    const vb = (t.el.querySelector(".selfp-fle-stage svg")?.getAttribute("viewBox") ?? "0 0").split(" ").map(Number);
    const at = (x: number, y: number) => ({ clientX: x - (vb[0] ?? 0), clientY: y - (vb[1] ?? 0), bubbles: true, button: 0 });
    frame.dispatchEvent(new PointerEvent("pointerdown", at(12, 12)));
    document.dispatchEvent(new PointerEvent("pointermove", at(52, 32)));
    document.dispatchEvent(new PointerEvent("pointerup", at(52, 32)));
    await settle();
    expect(t.state.text.split("\n")[1]).toBe('view v "V" at 40,20 size 200x100');
    q(t.el, "flow-view-v-remove")!.click();
    await settle();
    expect(t.state.text).toBe('node a "A" at 0,0');
  });
});
