// @vitest-environment happy-dom
// `seasons`: what happens in which months of a year.

import { describe, expect, it } from "vitest";
import { createSeasonsClient, drawSeasons, monthsSaid, parseSeasons, readMonths, runsOf } from "../src/client/seasons.js";

const tomatoes = "# Tomatoes\nSow indoors: Feb to Apr\nPlant out: May to Jun\n> Harvest: Jul to Oct | earlier under glass\nFair weather: all year";
const on = (s: string) => readMonths(s).months.flatMap((v, i) => (v ? [i] : []));
const drawn = (text: string, month = 6) => {
  const el = document.createElement("pre");
  drawSeasons(document, el, parseSeasons(text, month));
  return el;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("seasons", () => {
  it("reads each thing's months, a lit row, a note and a title", () => {
    const se = parseSeasons(tomatoes, 10);
    expect(se.problems).toEqual([]);
    expect(se.title).toBe("Tomatoes");
    expect(se.current).toBe(10);
    expect(se.rows.map((r) => [r.name, r.months.filter(Boolean).length, r.lit, r.note])).toEqual([
      ["Sow indoors", 3, false, ""],
      ["Plant out", 2, false, ""],
      ["Harvest", 4, true, "earlier under glass"],
      ["Fair weather", 12, false, ""],
    ]);
  });

  it("takes months short or long in any case, ranges that wrap, lists and all year", () => {
    expect(on("feb TO april")).toEqual([1, 2, 3]);
    expect(on("Nov to Feb")).toEqual([0, 1, 10, 11]);
    expect(on("Mar to Apr, Sep")).toEqual([2, 3, 8]);
    expect(on("Mar-Apr and Sept")).toEqual([2, 3, 8]);
    expect(on("June – August")).toEqual([5, 6, 7]);
    expect(on("All year")).toHaveLength(12);
    expect(on("year-round")).toHaveLength(12);
    expect(readMonths("Mar to Smarch").bad).toBe("Smarch");
    expect(readMonths("Mar to May to Jul").bad).toBe("Mar to May to Jul");
  });

  it("says a row's months in words, keeping a run across the year end whole", () => {
    expect(runsOf([true, true, false, false, false, false, false, false, false, false, true, true])).toEqual([[10, 1]]);
    expect(monthsSaid(readMonths("Nov to Feb").months)).toBe("November to February");
    expect(monthsSaid(readMonths("Mar to Apr, Sep").months)).toBe("March to April, September");
    expect(monthsSaid(readMonths("all year").months)).toBe("all year");
    // In a year from April, January to March come last.
    expect(monthsSaid(readMonths("Jan to Mar, May").months, 3)).toBe("May, January to March");
  });

  it("starts the year at another month with a line that says from", () => {
    const se = parseSeasons("from Apr\nBudget set: Feb to Mar\nAudit: May", 0);
    expect(se.start).toBe(3);
    const el = drawn("# The council's year\nfrom April\nBudget set: Feb to Mar\nAudit: May", 0);
    expect(texts(el, ".selfp-ss-heads span").join("")).toBe("AMJJASONDJFM");
    expect(el.querySelector(".selfp-ss-heads .is-new")?.getAttribute("title")).toBe("January");
    // Budget set fills the last two columns.
    const budget = Array.from(el.querySelectorAll(".selfp-ss-row")[0]?.querySelectorAll(".selfp-ss-m") ?? []).map((c) => c.classList.contains("is-on"));
    expect(budget.lastIndexOf(false)).toBe(9);
    expect(el.querySelector(".selfp-ss-grid")?.getAttribute("aria-label")).toBe("The council's year, the year starting in April");
  });

  it("says in plain words what it could not read, and draws the rest", () => {
    const se = parseSeasons("Sow: Feb to Apr\nPrune: Jnauary\njust a sentence", 0);
    expect(se.rows.map((r) => r.name)).toEqual(["Sow"]);
    expect(se.problems).toEqual([
      { line: 2, message: '"Jnauary" is not a month: write  Prune: Mar to May, or all year' },
      { line: 3, message: 'write each line as  What: Mar to May  ("just a sentence" has no months after a colon)' },
    ]);
    const el = drawn("Sow: Feb to Apr\nPrune: Jnauary\njust a sentence");
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 2: "Jnauary" is not a month: write  Prune: Mar to May, or all year. (1 more)');
  });

  it("draws a row a thing with its months filled as runs, and marks this month quietly", () => {
    const el = drawn(tomatoes, 6);
    expect(texts(el, ".selfp-ss-heads span").join("")).toBe("JFMAMJJASOND");
    expect(texts(el, ".selfp-ss-name")).toEqual(["Sow indoors", "Plant out", "Harvest", "Fair weather"]);
    expect(texts(el, ".selfp-ss-note")).toEqual(["", "", "earlier under glass", ""]);
    const rows = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ss-row"));
    expect(rows.every((r) => r.querySelectorAll(".selfp-ss-m").length === 12)).toBe(true);
    const sow = Array.from(rows[0]?.querySelectorAll(".selfp-ss-m") ?? []);
    expect(sow.map((c) => (c.classList.contains("is-on") ? 1 : 0)).join("")).toBe("011100000000");
    expect([sow[1]?.classList.contains("is-a"), sow[3]?.classList.contains("is-z"), sow[2]?.classList.contains("is-a")]).toEqual([true, true, false]);
    expect(el.querySelectorAll(".selfp-ss-m.is-now")).toHaveLength(4);
    expect(el.querySelector(".selfp-ss-heads .is-now")?.textContent).toBe("J");
    expect(el.querySelector(".selfp-ss-grid.has-lit .is-lit")?.getAttribute("aria-label")).toBe("Harvest: July to October. earlier under glass");
    expect(rows.map((r) => r.style.getPropertyValue("--ss-c"))).toEqual(["#2f6fde", "#1f9d6b", "#d9822b", "#8b5cf6"]);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Tomatoes");
  });

  it("leaves text with no months alone", () => {
    const pre = document.createElement("pre");
    pre.textContent = "Shopping: eggs, milk\nand bread";
    void createSeasonsClient().hydrate(pre, {} as never);
    expect(pre.classList.contains("selfp-seasons")).toBe(false);
    expect(pre.textContent).toBe("Shopping: eggs, milk\nand bread");
    const good = document.createElement("pre");
    good.textContent = tomatoes;
    void createSeasonsClient().hydrate(good, {} as never);
    expect(good.querySelectorAll(".selfp-ss-row")).toHaveLength(4);
  });
});
