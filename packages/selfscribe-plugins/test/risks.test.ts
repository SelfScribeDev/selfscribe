// @vitest-environment happy-dom
// `risks`: a risk register with its heat map.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cellAt, createRisksClient, parseRisks, placeDots, pointOf, stepOf } from "../src/client/risks.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createRisksClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const bridge =
  "# Risks to the bridge works\nFlooding in March: likely, severe | pumps on site from February | Ana\nSteel arrives late: possible, major -> unlikely, major | second supplier agreed | Ben\nCrane failure: rare, severe | weekly inspection\n> Complaints about the road closure: likely, minor";

describe("risks", () => {
  it("reads each risk, where it stands before and after the work, and sorts by score", () => {
    const r = parseRisks(bridge);
    expect(r.problems).toEqual([]);
    expect(r.title).toBe("Risks to the bridge works");
    expect(r.size).toBe(5);
    expect(r.risks.map((k) => [k.num, k.name, k.now.score, k.now.band])).toEqual([
      [1, "Flooding in March", 20, "extreme"],
      [2, "Steel arrives late", 8, "medium"],
      [3, "Complaints about the road closure", 8, "medium"],
      [4, "Crane failure", 5, "medium"],
    ]);
    const steel = r.risks[1];
    expect(steel?.was).toEqual({ l: 3, i: 4, score: 12, band: "high" });
    expect(steel?.now).toEqual({ l: 2, i: 4, score: 8, band: "medium" });
    expect([steel?.action, steel?.owner]).toEqual(["second supplier agreed", "Ben"]);
    expect(r.risks[2]?.lit).toBe(true);
    expect(r.risks[3]?.owner).toBe("");
  });

  it("reads synonyms, numbers, low to high, odd spacing, either order and an arrow sign", () => {
    expect(["Rare", "very unlikely", "possible", "PROBABLE", "almost  certain", "low", "medium", "high", "4"].map((w) => stepOf(w, 0, 5))).toEqual([1, 1, 3, 4, 5, 1, 3, 5, 4]);
    expect(["insignificant", "minor", "significant", "serious", "catastrophic"].map((w) => stepOf(w, 1, 5))).toEqual([1, 2, 3, 4, 5]);
    const r = parseRisks("A:likely ,Severe\nB :  3/4\nC: severe, likely\nD: 5 x 2 → 2 by 2 | a note\nE at 10:30: rare, minor");
    expect(r.problems).toEqual([]);
    expect(r.risks.map((k) => [k.name, k.now.l, k.now.i])).toEqual([["A", 4, 5], ["C", 4, 5], ["B", 3, 4], ["D", 2, 2], ["E at 10:30", 1, 2]]);
    expect(r.risks.find((k) => k.name === "D")?.was?.score).toBe(10);
  });

  it("bands the score low, medium, high and extreme on both grids", () => {
    expect([4, 5, 9, 10, 16, 20, 25].map((n) => pointOf(1, n, 5).band)).toEqual(["low", "medium", "medium", "high", "high", "extreme", "extreme"]);
    expect([2, 3, 4, 6, 9].map((n) => pointOf(n, 1, 3).band)).toEqual(["low", "medium", "medium", "high", "extreme"]);
  });

  it("says in plain words what it cannot place, quoting it and listing the scale, and keeps the rest", () => {
    const r = parseRisks("Fine: likely, minor\nOdd: probably, minor\nWorse: likely, awful\nOne word: likely\nToo high: 6, 2\nno rating here\nTwo arrows: likely, minor -> rare, minor -> rare, minor");
    expect(r.risks.map((k) => k.name)).toEqual(["Fine"]);
    expect(r.problems.map((p) => p.line)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(r.problems[0]?.message).toBe('"probably" is not on the likelihood scale: write rare, unlikely, possible, likely or almost certain, or a number from 1 to 5');
    expect(r.problems[1]?.message).toContain('"awful" is not on the impact scale: write negligible, minor, moderate, major or severe');
    expect(r.problems[2]?.message).toContain("likely, severe");
    expect(r.problems[3]?.message).toContain('"6" is not on the likelihood scale');
    expect(r.problems[4]?.message).toContain('"no rating here" has no rating after a colon');
    expect(r.problems[5]?.message).toContain("one arrow at most");
  });

  it("keeps the written order with as written, and maps words onto a 3 by 3 grid", () => {
    const r = parseRisks("as written\nLow one: rare, minor\nHigh one: likely, severe");
    expect(r.asWritten).toBe(true);
    expect(r.risks.map((k) => [k.num, k.name])).toEqual([[1, "Low one"], [2, "High one"]]);
    const three = parseRisks("3 by 3\nOven: medium, high\nFlour: almost certain, minor\nToo big: 4, 1");
    expect(three.size).toBe(3);
    expect(three.risks.map((k) => [k.name, k.now.l, k.now.i, k.now.band])).toEqual([["Oven", 2, 3, "high"], ["Flour", 3, 1, "medium"]]);
    expect(three.problems[0]?.message).toContain("a number from 1 to 3");
  });

  it("puts each dot in its cell, side by side when they share one, and a ghost where a moved risk was", () => {
    const r = parseRisks("A: likely, severe\nB: likely, severe\nC: possible, major -> unlikely, major");
    const dots = placeDots(r);
    const inside = (d: { x: number; y: number }, l: number, i: number) => {
      const c = cellAt(5, l, i);
      return d.x > c.x && d.x < c.x + c.c && d.y > c.y && d.y < c.y + c.c;
    };
    const [a, b, c, ghost] = [dots.find((d) => d.num === 1), dots.find((d) => d.num === 2), dots.find((d) => d.num === 3 && !d.ghost), dots.find((d) => d.ghost)];
    expect(inside(a as never, 4, 5) && inside(b as never, 4, 5)).toBe(true);
    expect(a?.y).toBe(b?.y);
    expect(Math.abs((a?.x ?? 0) - (b?.x ?? 0))).toBeGreaterThanOrEqual(2 * (a?.r ?? 0));
    expect(inside(c as never, 2, 4)).toBe(true);
    expect(ghost?.num).toBe(3);
    expect(inside(ghost as never, 3, 4)).toBe(true);
  });

  it("draws the grid, numbered dots, an arrow, the key and the register", () => {
    const el = draw(bridge);
    expect(el.classList.contains("selfp-risks")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Risks to the bridge works");
    const svg = el.querySelector("svg.selfp-rk-map") as SVGElement;
    expect(svg.getAttribute("viewBox")).toBe("0 0 368 336");
    expect(svg.querySelectorAll(".selfp-rk-cell")).toHaveLength(25);
    expect(svg.querySelectorAll(".selfp-rk-cell.is-extreme")).toHaveLength(3);
    expect(texts(svg, ".selfp-rk-dot text")).toEqual(["1", "2", "3", "4"]);
    expect(svg.querySelector(".selfp-rk-dot")?.getAttribute("aria-label")).toBe("1, Flooding in March: likely and severe, extreme 20");
    expect(svg.querySelectorAll(".selfp-rk-dot")[1]?.getAttribute("aria-label")).toBe("2, Steel arrives late: unlikely and major, medium 8, was possible and major, high 12");
    expect(svg.querySelectorAll(".selfp-rk-arrow")).toHaveLength(1);
    expect(svg.querySelectorAll(".selfp-rk-ghost")).toHaveLength(1);
    expect(svg.querySelector(".selfp-rk-dot.is-lit text")?.textContent).toBe("3");
    expect(texts(el, ".selfp-rk-key li")).toEqual(["Extreme 1", "High 0", "Medium 3", "Low 0", "Where it was before the work"]);
    expect(texts(el, ".selfp-rk-head span")).toEqual(["", "Risk", "Rating", "What is being done", "Owner"]);
    expect(texts(el, ".selfp-rk-pill")).toEqual(["Extreme 20", "Medium 8", "Medium 8", "Medium 5"]);
    expect(texts(el, ".selfp-rk-was")).toEqual(["from high 12"]);
    const rows = el.querySelectorAll(".selfp-rk-row");
    expect(rows[1]?.getAttribute("aria-label")).toBe("2. Steel arrives late: medium, score 8, was high 12. second supplier agreed. Owner: Ben");
    expect(rows[2]?.classList.contains("is-lit")).toBe(true);
    expect(el.querySelector(".selfp-problem")).toBeNull();
  });

  it("leaves text with no risk alone, and shows the first problem with a count", () => {
    const plain = draw("Milk\nEggs: a dozen");
    expect(plain.classList.contains("selfp-risks")).toBe(false);
    expect(plain.textContent).toBe("Milk\nEggs: a dozen");
    const el = draw("A: likely, minor\nB: soon, minor\nC: likely");
    expect(el.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 2: "soon" is not on the likelihood scale.*\(1 more\)$/);
    expect(el.querySelector(".selfp-rk-head")?.children).toHaveLength(3);
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/risks.json", "utf8")) as { examples: { body: string }[] };
    const read = meta.examples.map((e) => parseRisks(e.body));
    for (const r of read) expect(r.problems).toEqual([]);
    expect(read.map((r) => r.risks.map((k) => k.now.score))).toEqual([[20, 8, 8, 5, 4], [5, 6, 12, 6], [6, 6, 3, 2]]);
  });
});
