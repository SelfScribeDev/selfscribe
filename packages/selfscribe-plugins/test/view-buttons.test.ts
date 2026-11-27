// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// A button in each record of a view (D267): `button Watered runs watered`. Over the real
// engine's output, the buttons added to the payload here as the engine passes them through
// (`view.buttons`, checked by the engine's own test and fixture 160).

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { createViewClient } from "../src/client/view/view.js";
import type { Payload, ViewOptions } from "../src/client/view/model.js";

beforeAll(async () => {
  await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
});
afterEach(() => document.body.replaceChildren());

class FakeHost implements EditHost {
  requests: EditRequest[] = [];
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.requests.push(req);
    this.text = apply(this.text, req.changes);
    return true;
  }
}

const flush = async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};

const JOBS = "title, status:choice(todo|doing|done), owner, due:date, total:number, tax:number = total / 10\nPaint, doing, Ada, 2026-09-10, 1200\nSails, todo, Bo, 2026-09-12, 300";
const doc = (view: string) => `~~~ selfscribe\nuse data\n~~~\n\`\`\`data jobs as hidden\n${JOBS}\n\`\`\`\n\nview: jobs ${view}\n`;
const BUTTONS: [string, string][] = [
  ["Watered", "watered"],
  ["Mark as done", "flow:finish"],
];

/** Draws the view of `text` with `extra` added to its options; `static` draws it as an export does. */
async function mount(text: string, extra: Partial<ViewOptions> = { buttons: BUTTONS }, opts: { host?: EditHost; still?: boolean } = {}): Promise<HTMLElement> {
  const parsed = parse(text, { path: "doc.self", resolver: () => null });
  let html = "";
  try {
    html = render_html(parsed).html;
  } finally {
    parsed.free();
  }
  const box = document.createElement("div");
  if (opts.still) box.setAttribute("data-self-static", "");
  box.innerHTML = html;
  document.body.replaceChildren(box);
  const el = box.querySelector<HTMLElement>("[data-self-plugin=view]") as HTMLElement;
  const script = el.querySelector("script.self-view-data") as HTMLElement;
  const p = JSON.parse(script.textContent ?? "") as Payload;
  Object.assign(p.view, extra);
  script.textContent = JSON.stringify(p);
  await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, ...(opts.host ? { edits: opts.host } : {}) });
  return el;
}

const runs = (root: ParentNode) => Array.from(root.querySelectorAll<HTMLButtonElement>("button.v-run"));
const record = (b: Element) => JSON.parse(b.getAttribute("data-self-record") ?? "null") as [string, string][];

describe("a button in each record (D267)", () => {
  it("puts a column of buttons at the end of a table, each carrying its action and its record", async () => {
    const el = await mount(doc("as table columns title, owner"));
    const head = Array.from(el.querySelectorAll(".v-table thead th"));
    expect(head[2]?.classList.contains("v-runs-head")).toBe(true);
    const rows = Array.from(el.querySelectorAll(".v-table tbody tr"));
    expect(rows).toHaveLength(2);
    for (const tr of rows) {
      const cells = tr.querySelectorAll("td");
      // title, owner, the buttons, then the delete button.
      expect(cells[2]?.classList.contains("v-runs-cell")).toBe(true);
      expect(runs(tr).map((b) => [b.textContent, b.getAttribute("data-self-action")])).toEqual([
        ["Watered", "watered"],
        ["Mark as done", "flow:finish"],
      ]);
    }
    const first = runs(rows[0] as Element)[0] as HTMLButtonElement;
    expect(first.getAttribute("type")).toBe("button");
    expect(first.getAttribute("aria-label")).toBe("Watered: Paint");
    // Every cell of the record, the columns not shown and the calculated one too.
    const rec = record(first);
    expect(rec.slice(0, 5)).toEqual([
      ["title", "Paint"],
      ["status", "doing"],
      ["owner", "Ada"],
      ["due", "2026-09-10"],
      ["total", "1200"],
    ]);
    expect(rec[5]?.[0]).toBe("tax");
    expect(Number(rec[5]?.[1])).toBe(120);
    expect(record(runs(rows[1] as Element)[0] as Element)[0]).toEqual(["title", "Sails"]);
  });

  it("draws no buttons, and no column for them, without the option", async () => {
    const el = await mount(doc("as table"), {});
    expect(runs(el)).toHaveLength(0);
    expect(el.querySelector(".v-runs-head, .v-runs-cell")).toBeNull();
  });

  it("puts them at the foot of each card, and a press does not open the record", async () => {
    const el = await mount(doc("as cards"));
    const cards = Array.from(el.querySelectorAll<HTMLElement>(".v-card"));
    expect(cards).toHaveLength(2);
    for (const c of cards) expect(runs(c).map((b) => b.textContent)).toEqual(["Watered", "Mark as done"]);
    (runs(cards[0] as Element)[0] as HTMLElement).click();
    (runs(cards[0] as Element)[0] as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(el.querySelector(".v-sheet")).toBeNull();
    // The card itself still opens.
    (cards[0] as HTMLElement).click();
    expect(el.querySelector(".v-sheet")).not.toBeNull();
  });

  it("puts them on a board's cards, where a press starts no drag", async () => {
    const el = await mount(doc("as board by status"));
    const cards = Array.from(el.querySelectorAll<HTMLElement>("[data-testid=view-board] .v-card"));
    expect(cards).toHaveLength(2);
    expect(cards.every((c) => runs(c).length === 2)).toBe(true);
    const b = runs(cards[0] as Element)[0] as HTMLElement;
    let reached = false;
    cards[0]?.addEventListener("pointerdown", () => (reached = true));
    b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(reached).toBe(false);
  });

  it("puts them at the end of each line of a list", async () => {
    const el = await mount(doc("as list"));
    const lines = Array.from(el.querySelectorAll(".v-list li"));
    expect(lines).toHaveLength(2);
    for (const li of lines) {
      expect(li.classList.contains("has-runs")).toBe(true);
      expect(runs(li)).toHaveLength(2);
    }
    expect(record(runs(lines[1] as Element)[0] as Element)[0]).toEqual(["title", "Sails"]);
  });

  it("draws none on a calendar, or in a static copy", async () => {
    expect(runs(await mount(doc("as calendar by due")))).toHaveLength(0);
    const still = await mount(doc("as table"), { buttons: BUTTONS }, { still: true });
    expect(runs(still)).toHaveLength(0);
    expect(still.querySelector(".v-runs-head")).toBeNull();
  });

  it("gives the record as it is when pressed: a cell typed since the row was drawn goes along", async () => {
    const text = doc("as table columns title, owner, total");
    const host = new FakeHost(text);
    const el = await mount(text, { buttons: BUTTONS }, { host });
    const td = el.querySelector('tbody td[data-row="0"][data-col="4"]') as HTMLElement;
    td.click();
    const input = td.querySelector("input") as HTMLInputElement;
    input.value = "1500";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    expect(host.text).toContain("Paint, doing, Ada, 2026-09-10, 1500\n");
    const b = runs(el.querySelector('tbody tr:has(td[data-row="0"])') as Element)[0] as HTMLButtonElement;
    b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    expect(record(b)[4]).toEqual(["total", "1500"]);
    // The keyboard's press reads it too.
    b.setAttribute("data-self-record", "[]");
    b.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(record(b)[4]).toEqual(["total", "1500"]);
  });

  it("keeps the buttons when Save view writes the view's line", async () => {
    const text = doc("as table");
    const host = new FakeHost(text);
    const el = await mount(text, { buttons: BUTTONS }, { host });
    (el.querySelector(".v-table thead th") as HTMLElement).click();
    (Array.from(el.querySelectorAll(".v-bar button")).find((b) => b.textContent === "Save view") as HTMLElement).click();
    await flush();
    expect(host.text).toContain('view: jobs button Watered runs watered, button "Mark as done" runs flow:finish sort "title"\n');
  });
});
