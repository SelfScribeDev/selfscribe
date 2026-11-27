// @vitest-environment happy-dom
// `who`: tasks against people, with each person's part in each task.

import { describe, expect, it } from "vitest";
import { createWhoClient, parseWho, readParts } from "../src/client/who.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createWhoClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const menu = "# Launching the spring menu\n| Ana | Ben | Chloe | Dev\nWrite the dishes: does | signs off | asked | told\nPrice the menu: Ana asked | Ben does, signs off | - | told\n> Print the cards: R | A | | I";

describe("who", () => {
  it("reads letters and plain words into parts, in R A C I order", () => {
    expect(readParts("R")).toEqual({ parts: ["R"], unread: "" });
    expect(readParts("signs off, does")).toEqual({ parts: ["R", "A"], unread: "" });
    expect(readParts("a/r")).toEqual({ parts: ["R", "A"], unread: "" });
    expect(readParts("Approves and consulted")).toEqual({ parts: ["A", "C"], unread: "" });
    expect(readParts("owns")).toEqual({ parts: ["R"], unread: "" });
    expect(readParts("informed")).toEqual({ parts: ["I"], unread: "" });
    expect(readParts("-")).toEqual({ parts: [], unread: "" });
    expect(readParts("does Maybe later")).toEqual({ parts: ["R"], unread: "Maybe later" });
  });

  it("reads the people and each task's parts, by place or by name", () => {
    const w = parseWho(menu);
    expect(w.problems).toEqual([]);
    expect(w.title).toBe("Launching the spring menu");
    expect(w.people).toEqual(["Ana", "Ben", "Chloe", "Dev"]);
    expect(w.rows.map((r) => r.parts)).toEqual([
      [["R"], ["A"], ["C"], ["I"]],
      [["C"], ["R", "A"], [], ["I"]],
      [["R"], ["A"], [], ["I"]],
    ]);
    expect(w.rows.map((r) => r.lit)).toEqual([false, false, true]);
    // A cell that starts with a name goes to that person wherever it stands.
    expect(parseWho("| Ana | Ben\nBake: Ben does | Ana signs off").rows[0]?.parts).toEqual([["A"], ["R"]]);
    expect(parseWho("| Ann | Anna\nBake: Anna does").rows[0]?.parts).toEqual([[], ["R"]]);
  });

  it("flags a task no one does and a task more than one person signs off", () => {
    const w = parseWho("| Ana | Ben | Chloe\nOrder flour: signs off | told\nHire a baker: does | signs off | approves\nClean up: does | A");
    expect(w.rows.map((r) => r.flags)).toEqual([["no one does it"], ["2 people sign it off"], []]);
  });

  it("says what it cannot read in plain words, and keeps the rest", () => {
    const w = parseWho("Bake: does\n| Ana | Ben\nno colon\nBake: does | maybe\nIce: R | A | C");
    expect(w.problems.map((p) => p.line)).toEqual([1, 3, 4, 5]);
    expect(w.problems[0]?.message).toContain("name the people first");
    expect(w.problems[1]?.message).toContain('"no colon" has no colon');
    expect(w.problems[2]?.message).toBe('"maybe" is not a part: write R, A, C or I, or does, signs off, asked or told');
    expect(w.problems[3]?.message).toBe('"Ice" has 3 cells for 2 people');
    expect(w.rows.map((r) => r.task)).toEqual(["Bake", "Ice"]);
    expect(w.rows[1]?.parts).toEqual([["R"], ["A"]]);
  });

  it("draws a grid of badges, flags under the task, and a legend of the letters used", () => {
    const el = draw(`${menu}\nTaste the dishes: asked | told`);
    expect(el.classList.contains("selfp-who")).toBe(true);
    expect(texts(el, "thead th")).toEqual(["Ana", "Ben", "Chloe", "Dev"]);
    expect(texts(el, "tbody .selfp-wh-task")).toEqual(["Write the dishes", "Price the menu", "Print the cards", "Taste the dishes"]);
    const second = el.querySelectorAll("tbody tr")[1] as Element;
    expect(Array.from(second.querySelectorAll("td")).map((td) => td.textContent)).toEqual(["C", "RA", "", "I"]);
    expect(second.querySelector(".selfp-wh-badge")?.getAttribute("aria-label")).toBe("asked before");
    const tones = new Set(Array.from(el.querySelectorAll<HTMLElement>("tbody .selfp-wh-badge")).map((b) => b.style.getPropertyValue("--wh-c")));
    expect(tones.size).toBe(4);
    expect(el.querySelectorAll("tr.is-flagged")).toHaveLength(1);
    expect(el.querySelector("tr.is-flagged .selfp-wh-flag")?.textContent).toBe("no one does it");
    expect(el.querySelectorAll("tr.is-lit")).toHaveLength(1);
    expect(texts(el, ".selfp-wh-legend li")).toEqual(["R does the work", "A signs it off", "C asked before", "I told after"]);
    expect(el.querySelector(".selfp-wh-legend .selfp-wh-badge")?.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector(".selfp-wh-wrap")?.getAttribute("tabindex")).toBe("0");
  });

  it("leaves text with no people or no tasks alone", () => {
    expect(draw("Bake: does").classList.contains("selfp-who")).toBe(false);
    expect(draw("| Ana | Ben").classList.contains("selfp-who")).toBe(false);
    const one = draw("| Ana\nBake: R\nIce: Q");
    expect(one.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 3: "Q" is not a part/);
    expect(texts(one, ".selfp-wh-legend li")).toEqual(["R does the work"]);
  });
});
