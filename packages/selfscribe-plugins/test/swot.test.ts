// @vitest-environment happy-dom
// `swot`: strengths, weaknesses, opportunities and threats in a two by two.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSwotClient, parseSwot, pointOf } from "../src/client/swot.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createSwotClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const points = (src: string) => parseSwot(src).panels.map((p) => p.points.map((q) => q.text));

const bakery =
  "# The bakery on Mill Street\nStrengths\nA loyal local customer base\nThe only bakery open before seven\nWeaknesses\nOne oven, no spare\nOpportunities\n> The new estate, 400 homes\nThreats\nA supermarket bakery counter | opening in June\n=> Open the second oven before the estate fills.";

describe("swot", () => {
  it("reads the four headings, their points, a note, the lit point and the conclusion", () => {
    const sw = parseSwot(bakery);
    expect(sw.problems).toEqual([]);
    expect(sw.title).toBe("The bakery on Mill Street");
    expect(sw.panels.map((p) => [p.name, p.hint, p.given])).toEqual([
      ["Strengths", "inside, helps", true],
      ["Weaknesses", "inside, hurts", true],
      ["Opportunities", "outside, helps", true],
      ["Threats", "outside, hurts", true],
    ]);
    expect(points(bakery)).toEqual([["A loyal local customer base", "The only bakery open before seven"], ["One oven, no spare"], ["The new estate, 400 homes"], ["A supermarket bakery counter"]]);
    expect(sw.panels[2]?.points[0]?.lit).toBe(true);
    expect(sw.panels[3]?.points[0]?.note).toBe("opening in June");
    expect(sw.conclusion).toEqual(["Open the second oven before the estate fills."]);
  });

  it("takes headings in any case, singular or plural, with a colon, in any order, and points split by semicolons", () => {
    expect(points("THREATS:\nRain\nopportunity\nSun\nWeakness:  one oven ;no parking; \nstrength: open early")).toEqual([["open early"], ["one oven", "no parking"], ["Sun"], ["Rain"]]);
    // A heading met twice gathers both lists; a word that only starts like a heading is a point.
    expect(points("Strengths\nA\nThreats\nThreats from staff\nStrengths\nB")).toEqual([["A", "B"], [], [], ["Threats from staff"]]);
  });

  it("reads a point with a bullet, a lit mark either side of it, and odd spacing", () => {
    expect(pointOf("- Open early", 1)).toEqual({ text: "Open early", note: "", lit: false, line: 1 });
    expect(pointOf("> - Open early |  before seven ", 2)).toEqual({ text: "Open early", note: "before seven", lit: true, line: 2 });
    expect(pointOf("* > Open early", 3)?.lit).toBe(true);
    expect(pointOf("  ", 4)).toBeNull();
  });

  it("says a line before any heading is out of place, and still reads the rest", () => {
    const sw = parseSwot("Our position\nStrengths\nPrice");
    expect(sw.problems).toEqual([{ line: 1, message: '"Our position" comes before any heading: start with Strengths, Weaknesses, Opportunities or Threats on a line of its own, and put the points under it' }]);
    expect(sw.panels[0]?.points.map((p) => p.text)).toEqual(["Price"]);
    expect(sw.panels.map((p) => p.given)).toEqual([true, false, false, false]);
  });

  it("draws four panels in the usual order, each with its heading, hint and list", () => {
    const el = draw(bakery);
    expect(el.classList.contains("selfp-swot")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("The bakery on Mill Street");
    const panels = Array.from(el.querySelectorAll(".selfp-sw-panel"));
    expect(panels.map((p) => p.className)).toEqual(["selfp-sw-panel is-s", "selfp-sw-panel is-w", "selfp-sw-panel is-o", "selfp-sw-panel is-t"]);
    expect(texts(el, ".selfp-sw-name")).toEqual(["Strengths", "Weaknesses", "Opportunities", "Threats"]);
    expect(texts(el, ".selfp-sw-hint")).toEqual(["inside, helps", "inside, hurts", "outside, helps", "outside, hurts"]);
    expect(panels[0]?.getAttribute("aria-label")).toBe("Strengths, inside, helps: 2 points");
    expect(panels[2]?.getAttribute("style")).toBe("--sw-c:#2f6fde");
    expect(panels[0]?.querySelectorAll("li")).toHaveLength(2);
    expect(el.querySelector("li.is-lit")?.textContent).toBe("The new estate, 400 homes");
    expect(texts(el, ".selfp-sw-note")).toEqual(["opening in June"]);
    expect(texts(el, ".selfp-sw-so")).toEqual(["Open the second oven before the estate fills."]);
    expect(el.querySelector(".selfp-problem")).toBeNull();
  });

  it("draws a missing heading as an empty panel, and shows a problem with a count", () => {
    const el = draw("Before\nAlso before\nStrengths: open early\nThreats");
    const panels = Array.from(el.querySelectorAll(".selfp-sw-panel"));
    expect(panels.map((p) => p.classList.contains("is-empty"))).toEqual([false, true, true, false]);
    expect(texts(el, ".selfp-sw-none")).toEqual(["none given", "none given", "none given"]);
    expect(panels[1]?.getAttribute("aria-label")).toBe("Weaknesses, inside, hurts: none given");
    expect(el.querySelector(".selfp-sw-so")).toBeNull();
    expect(el.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 1: "Before" comes before any heading.*\(1 more\)$/);
  });

  it("leaves text with no heading alone", () => {
    const plain = draw("Milk\nEggs\nStrong flour");
    expect(plain.classList.contains("selfp-swot")).toBe(false);
    expect(plain.textContent).toBe("Milk\nEggs\nStrong flour");
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/swot.json", "utf8")) as { examples: { body: string }[] };
    const read = meta.examples.map((e) => parseSwot(e.body));
    for (const sw of read) expect(sw.problems).toEqual([]);
    expect(read.map((sw) => sw.panels.map((p) => p.points.length))).toEqual([[2, 2, 2, 2], [2, 2, 1, 1], [1, 1, 0, 1]]);
  });
});
