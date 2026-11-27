// @vitest-environment happy-dom
// `trail`: steps down a line, branches indented, side columns lined up; or messages between lanes.

import { afterEach, describe, expect, it } from "vitest";
import { TEXTS } from "../src/catalog-texts.js";
import { createTrailClient, parseTrail, railOf } from "../src/client/trail.js";

afterEach(() => {
  document.body.innerHTML = "";
});

const order = ["Basket checked out | customer", "Card accepted? | card issuer", "  yes: Order number sent by email | shop", "  no: Ask for another card", "Packed at the warehouse | | same day", "Handed to the courier | warehouse team | ≤4h", "Left at the door | courier | 1 day"].join("\n");

async function draw(text: string): Promise<HTMLElement> {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "trail");
  el.textContent = text;
  document.body.appendChild(el);
  await createTrailClient().hydrate(el, { name: "trail", root: document, warnOnce: () => undefined });
  return el;
}

describe("a trail's text", () => {
  it("is steps, with branches by their indent, a branch's name, side columns and decisions", () => {
    const t = parseTrail(order);
    expect(t.problems).toEqual([]);
    expect(t.rows.map((r) => [r.depth, r.tag, r.text, r.extras.join("/"), r.decision])).toEqual([
      [0, "", "Basket checked out", "customer", false],
      [0, "", "Card accepted?", "card issuer", true],
      [1, "yes", "Order number sent by email", "shop", false],
      [1, "no", "Ask for another card", "", false],
      [0, "", "Packed at the warehouse", "/same day", false],
      [0, "", "Handed to the courier", "warehouse team/≤4h", false],
      [0, "", "Left at the door", "courier/1 day", false],
    ]);
  });

  it("takes any indent (spaces or tabs), deeper branches, and never jumps two levels at once", () => {
    const t = parseTrail("a\n    b\n        c\n    d\ne\n\t\t\tf");
    expect(t.rows.map((r) => r.depth)).toEqual([0, 1, 2, 1, 0, 1]);
    // A colon on the main line is part of the step, not a branch's name.
    expect(parseTrail("Note: read this\n  else: skip").rows.map((r) => [r.tag, r.text])).toEqual([
      ["", "Note: read this"],
      ["else", "skip"],
    ]);
  });

  it("marks steps done, now, to do and failed", () => {
    const t = parseTrail("[x] Paid\n[>] Packed\n[ ] Sent\n[!] Refused\nPlain");
    expect(t.rows.map((r) => [r.mark, r.text])).toEqual([
      ["done", "Paid"],
      ["now", "Packed"],
      ["todo", "Sent"],
      ["fail", "Refused"],
      [null, "Plain"],
    ]);
  });

  it("reads messages between lanes, replies dashed, and says when a lane is not one", () => {
    const t = parseTrail("lanes: Customer, Shop, Bank\nCustomer -> Shop: Pay £42.50 | card details\nBank --> shop: approved\nCustomer -> Nowhere: lost");
    expect(t.lanes).toEqual(["Customer", "Shop", "Bank"]);
    expect(t.rows.map((r) => [r.from, r.to, r.reply, r.text])).toEqual([
      [0, 1, false, "Pay £42.50"],
      [2, 1, true, "approved"],
    ]);
    expect(t.problems).toHaveLength(1);
    expect(t.problems[0]?.line).toBe(4);
    expect(t.problems[0]?.message).toContain("Customer, Shop, Bank");
  });
});

describe("a trail across", () => {
  it("reads across or horizontal before the first step, and says why lanes cannot go across", () => {
    expect(parseTrail(`across\n${order}`).across).toBe(true);
    expect(parseTrail(`  Horizontal \n${order}`).across).toBe(true);
    expect(parseTrail(order).across).toBe(false);
    // After the first step it is a step of its own.
    const late = parseTrail("Start\nacross");
    expect([late.across, late.rows.map((r) => r.text)]).toEqual([false, ["Start", "across"]]);
    const lanes = parseTrail("across\nlanes: Customer, Shop\nCustomer -> Shop: order");
    expect(lanes.across).toBe(false);
    expect(lanes.rows).toHaveLength(1);
    expect(lanes.problems).toEqual([{ line: 1, message: "messages between lanes are always drawn down the page, so take out the line across" }]);
  });

  it("draws a stop a main step, left to right, joined by a line, with branches and side notes under it", async () => {
    const el = await draw(`across\n${order}`);
    const wrap = el.querySelector(".selfp-trail-wrap.is-across") as HTMLElement;
    // The list down the page is kept beside it, for a narrow block.
    expect(Array.from(wrap.children).map((c) => c.className)).toEqual(["selfp-trail-list", "selfp-trail-across"]);
    const across = wrap.children[1] as HTMLElement;
    expect(across.getAttribute("aria-label")).toBe("5 steps, left to right");
    const stops = Array.from(across.children);
    expect(stops.map((s) => Array.from(s.children).find((c) => c.classList.contains("selfp-trail-text"))?.textContent)).toEqual(["Basket checked out", "Card accepted?", "Packed at the warehouse", "Handed to the courier", "Left at the door"]);
    // The line comes in to every stop but the first and goes out of every stop but the last.
    expect(stops.map((s) => Array.from(s.querySelectorAll(".selfp-trail-hline")).map((l) => l.className.split(" ")[1]).join("+"))).toEqual(["is-out", "is-in+is-out", "is-in+is-out", "is-in+is-out", "is-in"]);
    expect(stops[1]?.querySelector(".selfp-trail-dot.is-decision")).not.toBeNull();
    const forks = Array.from(stops[1]?.querySelectorAll(".selfp-trail-fork") ?? []);
    expect(forks.map((f) => f.getAttribute("aria-label"))).toEqual(["yes: Order number sent by email, shop", "no: Ask for another card"]);
    expect(forks[0]?.querySelector(".selfp-trail-tag")?.textContent).toBe("yes");
    expect(Array.from(stops[3]?.querySelectorAll(".selfp-trail-hextra") ?? []).map((x) => x.textContent)).toEqual(["warehouse team", "≤4h"]);
    // An empty side column leaves no empty line.
    expect(Array.from(stops[2]?.querySelectorAll(".selfp-trail-hextra") ?? []).map((x) => x.textContent)).toEqual(["same day"]);
  });

  it("carries signs, marks and deeper branches across, and a tick marks both drawings of a step", async () => {
    const el = await draw("across\n[🚀] Launch\n[x] Paid\nSigned in?\n  yes: Allowed?\n    no: Refuse");
    const stops = Array.from(el.querySelectorAll(".selfp-trail-stop"));
    expect(stops[0]?.querySelector(".selfp-trail-sign text")?.textContent).toBe("🚀");
    expect(stops[1]?.querySelector(".selfp-trail-dot.is-done")).not.toBeNull();
    expect(Array.from(el.querySelectorAll<HTMLElement>(".selfp-trail-fork")).map((f) => f.style.getPropertyValue("--trail-d"))).toEqual(["0", "1"]);
    const across = el.querySelectorAll<HTMLElement>(".selfp-trail-across .selfp-trail-text[role=button]")[4] as HTMLElement;
    across.click();
    expect(el.querySelectorAll(".is-ticked")).toHaveLength(2);
    expect(Array.from(el.querySelectorAll('[aria-label="Mark done: Refuse"]')).map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
  });
});

describe("a trail's rail", () => {
  it("runs the main line past a branch and bends into it", () => {
    const rail = railOf([{ depth: 0 }, { depth: 0 }, { depth: 1 }, { depth: 1 }, { depth: 0 }]);
    // The first step: nothing above, the line goes on.
    expect(rail[0]).toEqual({ pass: [], up: false, bend: false, down: true });
    // The decision: the line goes on to its branches.
    expect(rail[1]?.down).toBe(true);
    // The first branch bends in from the main line, which passes it; the second follows the first.
    expect(rail[2]).toEqual({ pass: [0], up: false, bend: true, down: true });
    expect(rail[3]).toEqual({ pass: [0], up: true, bend: false, down: false });
    // The last step ends the main line.
    expect(rail[4]).toEqual({ pass: [], up: true, bend: false, down: false });
  });

  it("ends a line where nothing follows on its level", () => {
    const rail = railOf([{ depth: 0 }, { depth: 1 }, { depth: 2 }]);
    expect(rail.map((c) => c.pass)).toEqual([[], [], []]);
    expect(rail.map((c) => c.down)).toEqual([true, true, false]);
  });
});

describe("a trail drawn", () => {
  it("is a list with a row a step, the columns lined up by one grid", async () => {
    const el = await draw(order);
    const list = el.querySelector(".selfp-trail-list") as HTMLElement;
    expect(list.getAttribute("role")).toBe("list");
    // The rail, the text and two side columns.
    expect(list.getAttribute("style")).toContain("auto auto auto");
    const rows = Array.from(el.querySelectorAll(".selfp-trail-row"));
    expect(rows).toHaveLength(7);
    expect(rows[2]?.getAttribute("aria-label")).toBe("yes: Order number sent by email, shop");
    expect(rows[2]?.querySelector(".selfp-trail-tag")?.textContent).toBe("yes");
    // Every row has every column, so they line up.
    expect(rows.every((r) => r.querySelectorAll(".selfp-trail-extra").length === 2)).toBe(true);
    expect(rows[1]?.querySelector(".selfp-trail-dot.is-decision")).not.toBeNull();
    // A column of amounts is set to the right; a column of who does it is not.
    expect(rows[5]?.querySelector(".selfp-trail-extra.is-number")?.textContent).toBe("≤4h");
    expect(rows[5]?.querySelectorAll(".selfp-trail-extra")[0]?.classList.contains("is-number")).toBe(false);
  });

  it("draws messages as arrows between lanes, with the lanes named above", async () => {
    const el = await draw("lanes: Customer, Shop, Bank\nCustomer -> Shop: order | card details\nBank --> Shop: approved");
    expect(Array.from(el.querySelectorAll(".selfp-trail-lanes span")).map((x) => x.textContent)).toEqual(["Customer", "Shop", "Bank"]);
    const rows = Array.from(el.querySelectorAll(".selfp-trail-row"));
    expect(rows[0]?.getAttribute("aria-label")).toBe("Customer to Shop: order, card details");
    expect(rows[1]?.querySelector(".selfp-trail-arrow.is-reply")).not.toBeNull();
    expect(rows[0]?.querySelectorAll(".selfp-trail-lane")).toHaveLength(3);
  });

  it("draws a sign or a number of the writer's own on the line in place of the dot", async () => {
    const el = await draw("[🚀] Launch | Monday\n[1] Count the stock\n[12] Close the books\n[x] Done\n[draft] Not a sign\nPlain");
    const rows = Array.from(el.querySelectorAll(".selfp-trail-row"));
    expect(rows[0]?.querySelector(".selfp-trail-sign text")?.textContent).toBe("🚀");
    expect(rows[0]?.querySelector(".selfp-trail-text")?.textContent).toBe("Launch");
    expect(rows[1]?.querySelector(".selfp-trail-sign.is-number text")?.textContent).toBe("1");
    expect(rows[2]?.querySelector(".selfp-trail-sign.is-number text")?.textContent).toBe("12");
    expect(rows[3]?.querySelector(".selfp-trail-sign")).toBeNull();
    // A word in brackets is the step's own text.
    expect(rows[4]?.querySelector(".selfp-trail-sign")).toBeNull();
    expect(rows[4]?.querySelector(".selfp-trail-text")?.textContent).toBe("[draft] Not a sign");
    expect(rows[5]?.querySelector("circle.selfp-trail-dot")).not.toBeNull();
  });

  it("lets a reader tick a step done by click, Enter or Space, in the page only", async () => {
    const el = await draw("[x] Paid\nPacked\n  yes: Sent | courier");
    const buttons = Array.from(el.querySelectorAll<HTMLElement>(".selfp-trail-text[role=button]"));
    expect(buttons.map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-pressed"), b.getAttribute("tabindex")])).toEqual([
      ["Mark done: Paid", "true", "0"],
      ["Mark done: Packed", "false", "0"],
      ["Mark done: Sent", "false", "0"],
    ]);
    const rows = Array.from(el.querySelectorAll(".selfp-trail-row"));
    buttons[1]?.click();
    expect(buttons[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(rows[1]?.classList.contains("is-ticked")).toBe(true);
    buttons[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(rows[1]?.classList.contains("is-ticked")).toBe(false);
    const space = new KeyboardEvent("keydown", { key: " ", cancelable: true });
    buttons[2]?.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    expect(rows[2]?.classList.contains("is-ticked")).toBe(true);
    buttons[2]?.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(buttons[2]?.getAttribute("aria-pressed")).toBe("true");
    // A step written done can be unticked by the reader; the text is never touched.
    buttons[0]?.click();
    expect([buttons[0]?.getAttribute("aria-pressed"), rows[0]?.classList.contains("is-unticked")]).toEqual(["false", true]);
    expect(el.textContent).toContain("Paid");
    // Messages between lanes are not steps to tick.
    const lanes = await draw("lanes: A, B\nA -> B: hello");
    expect(lanes.querySelector("[role=button]")).toBeNull();
  });

  it("keeps the reader's ticks off paper, and falls back to the list down the page when narrow", async () => {
    await draw("Paid");
    const css = document.getElementById("selfscribe-plugins-block-trail")?.textContent ?? "";
    expect(css).toMatch(/@media screen\{\.selfp-trail \.is-ticked/);
    expect(css).not.toMatch(/@media print\{[^\n]*is-ticked/);
    expect(css).toMatch(/@container \(max-width:520px\)\{\.selfp-trail \.selfp-trail-wrap\.is-across>\.selfp-trail-list\{display:grid\}/);
    expect(css).toMatch(/@media \(max-width:520px\)\{\.selfp-trail \.selfp-trail-wrap\.is-across>\.selfp-trail-list\{display:grid\}/);
    expect(css).toContain(":focus-visible{outline:2px solid var(--selfp-accent)");
  });

  it("leaves text that is no trail as it was, and names a line it cannot place", async () => {
    const empty = await draw("\n  \n");
    expect(empty.querySelector(".selfp-trail-list")).toBeNull();
    const bad = await draw("lanes: A, B\nA -> B: fine\nA to B");
    expect(bad.querySelector(".selfp-trail-problem")?.textContent).toContain("Line 3");
    expect(bad.querySelectorAll(".selfp-trail-row")).toHaveLength(1);
  });

  it("parses every catalogue example with no problems", () => {
    for (const ex of TEXTS.trail?.examples ?? []) {
      const body = ex.body.replace(/^```[^\n]*\n/, "").replace(/\n```\s*$/, "");
      expect(parseTrail(body).problems, ex.title).toEqual([]);
    }
  });
});
