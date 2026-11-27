// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// A board's lanes, limits, folds, tones, order and moves (D249), over the real engine's output.
// The new view words are added to the payload here, as the engine writes them (its own tests,
// `a_board_has_lanes_limits_and_a_tone`, check that it does).

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { askMoves, byRank, edgeSpeed, limitOf, limitsText, rankBetween, rankColumn, slotAt, MOVES_EVENT, type MovesQuestion } from "../src/client/view/board.js";
import { createViewClient } from "../src/client/view/view.js";
import type { Column, Payload, Row, ViewOptions } from "../src/client/view/model.js";

beforeAll(async () => {
  await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
});

class FakeHost implements EditHost {
  requests: EditRequest[] = [];
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.requests.push(req);
    for (const c of req.changes) if (c.from < req.within[0] || c.to > req.within[1]) return false;
    this.text = apply(this.text, req.changes);
    return true;
  }
}

/** The view drawn from `text`, with `extra` view words added to its payload. */
async function mount(text: string, extra: Partial<ViewOptions> = {}, host?: EditHost): Promise<HTMLElement> {
  const doc = parse(text, { path: "doc.self", resolver: () => null });
  let html = "";
  try {
    html = render_html(doc).html;
  } finally {
    doc.free();
  }
  const box = document.createElement("div");
  box.innerHTML = html;
  document.body.replaceChildren(box);
  const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
  const script = el.querySelector("script.self-view-data") as HTMLElement;
  const p = JSON.parse(script.textContent ?? "") as Payload;
  Object.assign(p.view, extra);
  script.textContent = JSON.stringify(p);
  await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, ...(host ? { edits: host } : {}) });
  return el;
}

const flush = async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};
const alt = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true }));
const card = (el: HTMLElement, title: string) => Array.from(el.querySelectorAll<HTMLElement>(".v-card")).find((c) => c.querySelector(".v-card-title")?.textContent === title) as HTMLElement;
const doc = (body: string, view = "as board by status") => `~~~ selfscribe\nuse data\n~~~\n\`\`\`data tasks ${view}\n${body}\n\`\`\`\n`;
const TASKS = "title, status:choice(todo|doing|done), who\nSpec, doing, Ada\nTests, todo, Bo\nDocs, todo, Ada";

afterEach(() => {
  document.body.replaceChildren();
});

describe("a board's rules", () => {
  const col = (name: string, type: Column["type"] = "number"): Column => ({ name, type });

  it("finds the column that holds the order", () => {
    expect(rankColumn([col("title", "text"), col("rank")])).toBe(1);
    expect(rankColumn([col("Order")])).toBe(0);
    expect(rankColumn([col("rank", "text")])).toBe(-1);
    expect(rankColumn([{ name: "rank", type: "number", calc: "a + 1" }])).toBe(-1);
  });

  it("gives a card dropped between two others a number between theirs", () => {
    expect(rankBetween("1", "5")).toBe("2");
    expect(rankBetween("2", "3")).toBe("2.5");
    expect(rankBetween("2", null)).toBe("3");
    expect(rankBetween(null, "4")).toBe("3");
    expect(rankBetween(null, null)).toBe("1");
    expect(rankBetween("3", "3")).toBeNull();
    expect(rankBetween("", "")).toBe("1");
  });

  it("orders cards by rank, those without one last in their own order", () => {
    const rows: Row[] = [
      ["a", ""],
      ["b", "2"],
      ["c", "1"],
      ["d", ""],
    ].map((cells, index) => ({ index, start: 0, end: 0, cells }));
    expect(byRank(rows, 1).map((r) => r.cells[0])).toEqual(["c", "b", "a", "d"]);
  });

  it("reads a column's limit, its own before every column's", () => {
    const limits: [string | null, number][] = [
      [null, 5],
      ["Doing", 2],
    ];
    expect(limitOf(limits, "doing")).toBe(2);
    expect(limitOf(limits, "todo")).toBe(5);
    expect(limitOf([["doing", 2]], "todo")).toBeNull();
    expect(limitOf(undefined, "todo")).toBeNull();
    expect(limitsText([[null, 5], ["in review", 1]], (v) => (/\s/.test(v) ? `"${v}"` : v))).toBe('limit 5, "in review" 1');
  });

  it("finds where a drop lands and how fast an edge scrolls", () => {
    const cards = [
      { top: 0, height: 40 },
      { top: 50, height: 40 },
    ];
    expect(slotAt(cards, 10)).toBe(0);
    expect(slotAt(cards, 30)).toBe(1);
    expect(slotAt(cards, 200)).toBe(2);
    expect(edgeSpeed(500, 0, 1000)).toBe(0);
    expect(edgeSpeed(10, 0, 1000)).toBeLessThan(0);
    expect(edgeSpeed(995, 0, 1000)).toBeGreaterThan(0);
    // Too narrow to have edges that scroll.
    expect(edgeSpeed(10, 0, 100)).toBe(0);
  });

  it("asks the host about moves, and allows every move when nobody answers", async () => {
    const el = document.createElement("div");
    document.body.append(el);
    expect((await askMoves(el, { name: "t", file: null, column: "status", was: "doing", values: ["done"], record: {} })).size).toBe(0);
    const answer = (e: Event) => (e as CustomEvent<MovesQuestion>).detail.reply(Promise.resolve({ Done: "From doing it can go to review", todo: null }));
    document.addEventListener(MOVES_EVENT, answer);
    try {
      const m = await askMoves(el, { name: "t", file: null, column: "status", was: "doing", values: ["done", "todo"], record: {} });
      expect([...m]).toEqual([["done", "From doing it can go to review"]]);
    } finally {
      document.removeEventListener(MOVES_EVENT, answer);
    }
  });
});

describe("a board", () => {
  it("puts cards in lanes by group, with the heads once above them", async () => {
    const el = await mount(doc(TASKS), { group: "who" });
    const lanes = Array.from(el.querySelectorAll(".v-lane"));
    expect(lanes.map((l) => l.getAttribute("data-lane"))).toEqual(["Ada", "Bo"]);
    expect(el.querySelectorAll(".v-board-heads .v-col-head").length).toBe(3);
    const ada = lanes[0] as HTMLElement;
    expect(Array.from(ada.querySelectorAll(".v-col[data-value=todo] .v-card-title")).map((t) => t.textContent)).toEqual(["Docs"]);
    expect(Array.from(ada.querySelectorAll(".v-col[data-value=doing] .v-card-title")).map((t) => t.textContent)).toEqual(["Spec"]);
  });

  it("shows a column's count against its limit and marks it when over", async () => {
    const el = await mount(doc(TASKS), { limits: [[null, 5], ["todo", 1]] });
    const todo = el.querySelector(".v-col[data-value=todo] .v-col-head") as HTMLElement;
    expect(todo.querySelector(".v-count")?.textContent).toBe("2/1");
    expect(todo.classList.contains("is-over")).toBe(true);
    const doing = el.querySelector(".v-col[data-value=doing] .v-col-head") as HTMLElement;
    expect(doing.querySelector(".v-count")?.textContent).toBe("1/5");
    expect(doing.classList.contains("is-over")).toBe(false);
    // "2/1" is said in words, to a pointer and to a screen reader.
    expect(todo.querySelector(".v-count")?.getAttribute("aria-label")).toBe("2 cards, limit 1: 1 over");
    expect(todo.querySelector(".v-count")?.getAttribute("title")).toBe("2 cards, limit 1: 1 over");
    expect(doing.querySelector(".v-count")?.getAttribute("aria-label")).toBe("1 card, limit 5");
    // The fold button says what it does to which column.
    expect(todo.querySelector(".v-col-fold")?.getAttribute("aria-label")).toBe("Fold todo");
  });

  it("folds a column shut and keeps it folded when drawn again", async () => {
    const text = doc(TASKS.replace("who", "owner"));
    let el = await mount(text);
    (el.querySelector(".v-col[data-value=done] .v-col-fold") as HTMLElement).click();
    expect(el.querySelector(".v-col[data-value=done]")?.classList.contains("is-folded")).toBe(true);
    el = await mount(text);
    const done = el.querySelector(".v-col[data-value=done]") as HTMLElement;
    expect(done.classList.contains("is-folded")).toBe(true);
    expect(done.querySelector(".v-col-fold")?.getAttribute("aria-expanded")).toBe("false");
    (done.querySelector(".v-col-fold") as HTMLElement).click();
    expect(el.querySelector(".v-col[data-value=done]")?.classList.contains("is-folded")).toBe(false);
  });

  it("colours cards by the tone column", async () => {
    const el = await mount(doc("title, status:choice(todo|done), risk:choice(low|blocked)\nA, todo, blocked\nB, todo,"), { tone: "risk" });
    expect(card(el, "A").classList.contains("has-tone")).toBe(true);
    expect(card(el, "A").style.getPropertyValue("--v-tone")).toContain("danger");
    expect(card(el, "B").classList.contains("has-tone")).toBe(false);
  });

  it("moves a card up its column by moving its line, as one change", async () => {
    const text = doc(TASKS);
    const host = new FakeHost(text);
    const el = await mount(text, {}, host);
    alt(card(el, "Docs"), "ArrowUp");
    await flush();
    expect(host.requests.length).toBe(1);
    expect(host.requests[0]?.label).toBe("Move card");
    expect(host.text).toContain("Spec, doing, Ada\nDocs, todo, Ada\nTests, todo, Bo\n");
  });

  it("moves a card down its column by its rank when the table has one", async () => {
    const text = doc("title, status:choice(todo|done), rank:number\nA, todo, 2\nB, todo, 1\nC, todo, 3");
    const host = new FakeHost(text);
    const el = await mount(text, {}, host);
    expect(Array.from(el.querySelectorAll(".v-col[data-value=todo] .v-card-title")).map((t) => t.textContent)).toEqual(["B", "A", "C"]);
    alt(card(el, "B"), "ArrowDown");
    await flush();
    expect(host.requests.length).toBe(1);
    expect(host.text).toContain("B, todo, 2.5");
  });

  it("refuses a move the flow does not allow, with why, and writes nothing", async () => {
    const text = doc(TASKS);
    const host = new FakeHost(text);
    const el = await mount(text, {}, host);
    const seen: MovesQuestion[] = [];
    const answer = (e: Event) => {
      const q = (e as CustomEvent<MovesQuestion>).detail;
      seen.push(q);
      q.reply({ done: "From “Doing” it can go to “Review”" });
    };
    document.addEventListener(MOVES_EVENT, answer);
    try {
      alt(card(el, "Spec"), "ArrowRight");
      await flush();
      expect(host.requests.length).toBe(0);
      expect(seen[0]).toMatchObject({ name: "tasks", column: "status", was: "doing", values: ["done"] });
      expect(el.querySelector(".v-status")?.textContent).toBe("Spec stays doing: From “Doing” it can go to “Review”.");
      alt(card(el, "Spec"), "ArrowLeft");
      await flush();
      expect(host.requests.length).toBe(1);
      expect(host.text).toContain("Spec, todo, Ada");
    } finally {
      document.removeEventListener(MOVES_EVENT, answer);
    }
  });

  it("drags a card with the pointer into another lane and column, as one change", async () => {
    const text = doc(TASKS);
    const host = new FakeHost(text);
    const el = await mount(text, { group: "who" }, host);
    const target = el.querySelector(".v-lane[data-lane=Bo] .v-col[data-value=done]") as HTMLElement;
    const was = document.elementFromPoint;
    document.elementFromPoint = () => target;
    try {
      const spec = card(el, "Spec");
      spec.dispatchEvent(new PointerEvent("pointerdown", { button: 0, clientX: 10, clientY: 10, pointerType: "mouse", bubbles: true }));
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 40, clientY: 12, pointerType: "mouse" }));
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 60, clientY: 14, pointerType: "mouse" }));
      expect(el.querySelector(".v-ghost")).not.toBeNull();
      expect(target.classList.contains("is-over")).toBe(true);
      expect(target.querySelector(".v-drop-line")).not.toBeNull();
      window.dispatchEvent(new PointerEvent("pointerup", { clientX: 60, clientY: 14, pointerType: "mouse" }));
      await flush();
      expect(el.querySelector(".v-ghost")).toBeNull();
      expect(host.requests.length).toBe(1);
      expect(host.text).toContain("Spec, done, Bo");
    } finally {
      document.elementFromPoint = was;
    }
  });

  it("does not start a drag on a quick swipe of a finger", async () => {
    const text = doc(TASKS);
    const host = new FakeHost(text);
    const el = await mount(text, {}, host);
    const spec = card(el, "Spec");
    spec.dispatchEvent(new PointerEvent("pointerdown", { button: 0, clientX: 10, clientY: 10, pointerType: "touch", bubbles: true }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 10, clientY: 60, pointerType: "touch" }));
    await new Promise((r) => setTimeout(r, 350));
    expect(el.querySelector(".v-ghost")).toBeNull();
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 10, clientY: 60, pointerType: "touch" }));
    expect(host.requests.length).toBe(0);
  });
});
