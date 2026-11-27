// @vitest-environment happy-dom
// `through`: where an amount comes from and where it goes, as bands as wide as the amount.

import { describe, expect, it } from "vitest";
import { createThroughClient, layoutThrough, parseThrough, wrapName } from "../src/client/through.js";

const money = "# Where the month's money goes\nSalary -> Rent: £900\nSalary -> Food: 320\nSalary -> Savings: 300\nFreelance -> Savings: 400\n> Savings -> Holiday: 250";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createThroughClient().hydrate(pre, {} as never);
  return pre;
};

describe("through", () => {
  it("reads flows, places each thing a column on from what feeds it, and adds up what passes", () => {
    const t = parseThrough(money);
    expect(t.problems).toEqual([]);
    expect(t.title).toBe("Where the month's money goes");
    expect(t.nodes.map((n) => [n.name, n.col, n.into, n.out])).toEqual([
      ["Salary", 0, 0, 1520],
      ["Rent", 1, 900, 0],
      ["Food", 1, 320, 0],
      ["Savings", 1, 700, 250],
      ["Freelance", 0, 0, 400],
      ["Holiday", 2, 250, 0],
    ]);
    expect(t.links.map((l) => l.lit)).toEqual([false, false, false, false, true]);
  });

  it("is forgiving: arrows of any length, chains, the same pair twice, any case, and plain problems", () => {
    const t = parseThrough("Solar → Battery: 3 kWh\n  solar  --> battery :1\nBattery -> House -> Lights: 2\nGrid -> Grid: 4\nHouse -> Solar: 1\nWind: 5\nGrid -> House\nGrid -> House: none");
    expect(t.nodes.map((n) => n.name)).toEqual(["Solar", "Battery", "House", "Lights"]);
    expect(t.links.map((l) => [t.nodes[l.from]?.name, t.nodes[l.to]?.name, l.value])).toEqual([
      ["Solar", "Battery", 4],
      ["Battery", "House", 2],
      ["House", "Lights", 2],
    ]);
    expect(t.nodes.map((n) => n.col)).toEqual([0, 1, 2, 3]);
    expect(t.problems.map((p) => p.message)).toEqual([
      '"Grid -> Grid" goes nowhere: a flow needs two different ends',
      '"House -> Solar" runs back to where it started, and a loop cannot be drawn as a flow, so it is left out',
      'write a flow as  From -> To: 300  ("Wind: 5" has no arrow between two names)',
      '"Grid -> House" has no amount: write it as  Grid -> House: 300',
      'a band carries an amount above nought, and "none" is not one',
    ]);
    expect(t.style.post).toBe("kWh");
  });

  it("wraps a long name to two lines at most", () => {
    expect(wrapName("Rent")).toEqual(["Rent"]);
    expect(wrapName("Council tax and water rates for the flat")).toEqual(["Council tax and water", "rates for the flat"]);
    expect(wrapName("Supercalifragilisticexpialidocious")).toEqual(["Supercalifragilistice-", "xpialidocious"]);
    expect(wrapName("One two three four five six seven eight nine ten eleven")[1]).toMatch(/…$/);
  });

  it("lays out bars as tall as what passes, columns left to right, and keeps the written order where it can", () => {
    const t = parseThrough(money);
    const lay = layoutThrough(t);
    const [salary, rent, food, savings, freelance, holiday] = lay.nodes;
    expect(salary?.x).toBeLessThan(rent?.x ?? 0);
    expect(rent?.x).toBe(savings?.x);
    expect(holiday?.x).toBeGreaterThan(savings?.x ?? 0);
    // Heights follow the amounts.
    expect((salary?.h ?? 0) / (freelance?.h ?? 1)).toBeCloseTo(1520 / 400, 1);
    expect((rent?.h ?? 0) / (food?.h ?? 1)).toBeCloseTo(900 / 320, 1);
    // Top to bottom as written: Salary over Freelance, then Rent, Food, Savings.
    expect((salary?.y ?? 0) < (freelance?.y ?? 0)).toBe(true);
    expect([rent, food, savings].map((p) => p?.y)).toEqual([...[rent, food, savings].map((p) => p?.y)].sort((a, b) => (a ?? 0) - (b ?? 0)));
    // Sources are named on their left, everything else on its right; totals say in and out when they differ.
    expect(lay.nodes.map((p) => p.side)).toEqual(["left", "right", "right", "right", "left", "right"]);
    expect(savings?.said).toBe("£700 in, £250 out");
    expect(salary?.said).toBe("£1,520");
    // Every band starts at the right edge of its source and ends at the left edge of its target.
    expect(lay.bands[0]).toMatch(new RegExp(`^M${(salary?.x ?? 0) + 10} `));
    expect(lay.bands[0]).toContain(` ${rent?.x} `);
    expect(lay.width).toBeGreaterThanOrEqual(520);
    // No label runs off either side.
    expect((salary?.x ?? 0) - 7 - 6 * 7.4).toBeGreaterThanOrEqual(0);
    expect((holiday?.x ?? 0) + 10 + 7 + 7 * 7.4).toBeLessThanOrEqual(lay.width);
  });

  it("keeps labels in a column apart, however thin the bars", () => {
    const t = parseThrough("Budget -> Staff: 1000\nBudget -> Pens: 1\nBudget -> Paper: 1\nBudget -> Tea: 1");
    const ys = layoutThrough(t).nodes.slice(1).map((p) => p.y + p.h / 2);
    for (let i = 1; i < ys.length; i++) expect((ys[i] ?? 0) - (ys[i - 1] ?? 0)).toBeGreaterThanOrEqual(28);
  });

  it("draws a band a flow and a bar a thing, each named in words and reachable with Tab", () => {
    const el = draw(money);
    expect(el.classList.contains("selfp-through")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Where the month's money goes");
    const svg = el.querySelector("svg.selfp-thr-svg") as SVGElement;
    expect(svg.getAttribute("viewBox")).toMatch(/^0 0 \d+ \d+$/);
    expect(svg.classList.contains("has-lit")).toBe(true);
    const bands = Array.from(el.querySelectorAll(".selfp-thr-band"));
    expect(bands.map((b) => b.getAttribute("aria-label"))).toEqual(["Salary to Rent: £900", "Salary to Food: £320", "Salary to Savings: £300", "Freelance to Savings: £400", "Savings to Holiday: £250"]);
    expect(bands[4]?.classList.contains("is-lit")).toBe(true);
    const nodes = Array.from(el.querySelectorAll(".selfp-thr-node"));
    expect(nodes[3]?.getAttribute("aria-label")).toBe("Savings: £700 in, £250 out; from Salary £300, Freelance £400; to Holiday £250");
    expect(nodes.every((n) => n.getAttribute("tabindex") === "0")).toBe(true);
    expect(Array.from(nodes[0]?.querySelectorAll("tspan") ?? []).map((n) => n.textContent)).toEqual(["Salary", "£1,520"]);
    expect(nodes[0]?.querySelector("text")?.getAttribute("text-anchor")).toBe("end");
  });

  it("lights a thing and its bands when pointed at, and leaves plain text alone", () => {
    const el = draw(money);
    const svg = el.querySelector("svg") as SVGElement;
    const food = el.querySelectorAll(".selfp-thr-node")[2] as Element;
    food.dispatchEvent(new Event("mouseenter"));
    expect(svg.classList.contains("has-on")).toBe(true);
    expect(Array.from(el.querySelectorAll(".selfp-thr-band.is-on")).map((b) => b.getAttribute("aria-label"))).toEqual(["Salary to Food: £320"]);
    food.dispatchEvent(new Event("mouseleave"));
    expect(el.querySelectorAll(".is-on")).toHaveLength(0);
    const plain = draw("Salary: 900\nRent: 300");
    expect(plain.classList.contains("selfp-through")).toBe(false);
    expect(plain.textContent).toBe("Salary: 900\nRent: 300");
    expect(draw("A -> B: 1\nB -> A: 1").querySelector(".selfp-problem")?.textContent).toContain("Line 2:");
  });
});
