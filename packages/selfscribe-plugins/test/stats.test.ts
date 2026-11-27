// @vitest-environment happy-dom
// `stats`: headline numbers as tiles, with their changes and trends.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { columnsFor, createStatsClient, parseStats, readChange, readTrend } from "../src/client/stats.js";

const quarter = "# The quarter in four numbers\nRevenue: £1.24M | +12% | against last quarter | 0.98 1.05 1.11 1.24\nNew customers: 318 | +41\nChurn: 2.1% | -0.4 good | lower is better\n> Cash in the bank: £860k | 14 months of runway";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createStatsClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("stats cells", () => {
  it("reads a change, its way and whether it is good news", () => {
    expect(readChange("+12%")).toEqual({ text: "12%", way: "up", mood: "good" });
    expect(readChange("-0.4 good")).toEqual({ text: "0.4", way: "down", mood: "good" });
    expect(readChange("−£640")).toEqual({ text: "£640", way: "down", mood: "bad" });
    expect(readChange("up 3 bad")).toEqual({ text: "3", way: "up", mood: "bad" });
    expect(readChange("+3 pts")).toMatchObject({ text: "3 pts", way: "up" });
    expect(readChange("±0")).toEqual({ text: "±0", way: "flat", mood: "neutral" });
    expect(readChange("flat")).toMatchObject({ way: "flat", mood: "neutral" });
    // A bare figure is a change only straight after the value, and only with no wordy unit.
    expect(readChange("41", true)).toEqual({ text: "41", way: "flat", mood: "neutral" });
    expect(readChange("41")).toBeNull();
    expect(readChange("14 months of runway", true)).toBeNull();
    expect(readChange("+12% on last year")).toBeNull();
    expect(readChange("- see appendix")).toBeNull();
  });

  it("reads a trend of three or more numbers, with thousands, commas and percentages", () => {
    expect(readTrend("3 4 6 5 8")).toEqual([3, 4, 6, 5, 8]);
    expect(readTrend("1,200 1,350 1,500")).toEqual([1200, 1350, 1500]);
    expect(readTrend("2.4%, 2.2%, 2.1%")).toEqual([2.4, 2.2, 2.1]);
    expect(readTrend("3,4,6")).toEqual([3, 4, 6]);
    expect(readTrend("12k 15k -2k")).toEqual([12000, 15000, -2000]);
    expect(readTrend("3 4")).toBeNull();
    expect(readTrend("3 4 apples")).toBeNull();
  });

  it("chooses 2 to 4 across so the last row is not one tile alone", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(columnsFor)).toEqual([1, 2, 3, 4, 3, 3, 4, 4, 3, 4, 4, 4]);
  });
});

describe("stats", () => {
  it("reads tiles with their value, change, trend, note and light", () => {
    const st = parseStats(quarter);
    expect(st.problems).toEqual([]);
    expect(st.title).toBe("The quarter in four numbers");
    expect(st.tiles.map((t) => [t.name, t.value, t.change?.way ?? null, t.change?.mood ?? null, t.note, t.lit])).toEqual([
      ["Revenue", "£1.24M", "up", "good", "against last quarter", false],
      ["New customers", "318", "up", "good", "", false],
      ["Churn", "2.1%", "down", "good", "lower is better", false],
      ["Cash in the bank", "£860k", null, null, "14 months of runway", true],
    ]);
    expect(st.tiles[0]?.trend).toEqual([0.98, 1.05, 1.11, 1.24]);
  });

  it("is forgiving: odd spacing, cells in any order, empty cells, and plain problems", () => {
    const st = parseStats("\n  Visitors  :12,400|  5 9 12  | +8% \nWait:  4 min | | -1 min good\nno colon here\nEmpty:\n=> A good month.");
    expect(st.tiles.map((t) => [t.name, t.value, t.change?.text, t.trend.length])).toEqual([["Visitors", "12,400", "8%", 3], ["Wait", "4 min", "1 min", 0]]);
    expect(st.verdict).toBe("A good month.");
    expect(st.problems.map((p) => p.line)).toEqual([4, 5]);
    expect(st.problems[0]?.message).toBe('write a number as  Revenue: £1.24M | +12%  ("no colon here" has no value after a colon)');
  });

  it("draws one tile a number, with the value large, the change marked and coloured, and the grid sized", () => {
    const el = draw(quarter);
    expect(el.classList.contains("selfp-stats")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("The quarter in four numbers");
    const grid = el.querySelector<HTMLElement>(".selfp-sts-grid") as HTMLElement;
    expect(grid.getAttribute("style")).toBe("--sts-c:4;--sts-p:2;--sts-v:26px");
    expect(texts(el, ".selfp-sts-value")).toEqual(["£1.24M", "318", "2.1%", "£860k"]);
    expect(texts(el, ".selfp-sts-change")).toEqual(["12%", "41", "0.4"]);
    expect(el.querySelectorAll(".selfp-sts-tile.is-good")).toHaveLength(3);
    expect(el.querySelector(".is-good .selfp-sts-change.is-down")).not.toBeNull();
    expect(el.querySelector(".selfp-sts-tile.is-lit .selfp-sts-name")?.textContent).toBe("Cash in the bank");
    // The trend's line runs the width of the tile, highest at the end.
    const line = el.querySelector(".selfp-sts-line")?.getAttribute("points");
    expect(line).toBe("0,21 33.33,16.15 66.67,12 100,3");
  });

  it("says each tile in words, and lights the odd last tile across a phone", () => {
    const el = draw(`${quarter}\nStaff: 42 | ±0`);
    const labels = Array.from(el.querySelectorAll(".selfp-sts-tile")).map((t) => t.getAttribute("aria-label"));
    expect(labels[0]).toBe("Revenue: £1.24M, up 12%, good. Trend: 0.98, 1.05, 1.11, 1.24. against last quarter");
    expect(labels[2]).toBe("Churn: 2.1%, down 0.4, good. lower is better");
    expect(labels[4]).toBe("Staff: 42, change ±0");
    expect(el.querySelector(".selfp-sts-grid")?.getAttribute("role")).toBe("list");
    expect(el.querySelectorAll(".selfp-sts-tile.is-odd-last")).toHaveLength(1);
    expect(el.querySelector(".selfp-sts-tile:last-child")?.classList.contains("is-odd-last")).toBe(true);
  });

  it("shrinks every value to fit the longest, and reserves two lines for long names", () => {
    const el = draw("Annual recurring revenue across all regions: £12,345,678\nDeals: 4");
    expect(el.querySelector(".selfp-sts-grid")?.getAttribute("style")).toContain("--sts-v:19px");
    expect(el.querySelector(".selfp-sts-grid")?.classList.contains("has-long")).toBe(true);
  });

  it("leaves text that is not headline numbers alone", () => {
    const plain = draw("Milk\nEggs\nBread");
    expect(plain.classList.contains("selfp-stats")).toBe(false);
    expect(plain.textContent).toBe("Milk\nEggs\nBread");
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/stats.json", "utf8")) as { examples: { body: string }[] };
    const counts = meta.examples.map((e) => {
      const st = parseStats(e.body);
      expect(st.problems).toEqual([]);
      return [st.tiles.length, st.tiles.filter((t) => t.trend.length).length, st.tiles.filter((t) => t.change).length];
    });
    expect(counts).toEqual([[4, 1, 3], [5, 2, 4], [4, 2, 3]]);
  });
});
