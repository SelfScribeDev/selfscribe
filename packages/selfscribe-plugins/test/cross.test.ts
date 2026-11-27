// @vitest-environment happy-dom
// `cross`: a Punnett square from two parents.

import { describe, expect, it } from "vitest";
import { childOf, createCrossClient, gametesOf, parseCross, phenotypeOf, readGenes, shareOf } from "../src/client/cross.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createCrossClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const eyes = "# Eye colour\nMother: Bb\nFather: Bb\nB: brown eyes\nb: blue eyes";

describe("cross", () => {
  it("reads genes, their gametes and a child's genes capital first", () => {
    expect(readGenes("Bb")).toEqual(["Bb"]);
    expect(readGenes("Rr Yy")).toEqual(["Rr", "Yy"]);
    expect(gametesOf(["Bb"])).toEqual(["B", "b"]);
    expect(gametesOf(["Rr", "Yy"])).toEqual(["RY", "Ry", "rY", "ry"]);
    expect(childOf("b", "B")).toBe("Bb");
    expect(childOf("rY", "Ry")).toBe("RrYy");
    expect(childOf("ry", "rY")).toBe("rrYy");
    expect(phenotypeOf("Rryy")).toBe("Ry");
    expect([shareOf(3, 4), shareOf(2, 4), shareOf(9, 16), shareOf(4, 4)]).toEqual(["3 in 4", "1 in 2", "9 in 16", "1 in 1"]);
  });

  it("crosses two parents with one gene: three to one, and one to two to one", () => {
    const c = parseCross(eyes);
    expect(c.problems).toEqual([]);
    expect(c.title).toBe("Eye colour");
    expect(c.parents.map((p) => p.name)).toEqual(["Mother", "Father"]);
    expect(c.cells).toEqual([["BB", "Bb"], ["Bb", "bb"]]);
    expect(c.outcomes.map((o) => [o.label, o.count, o.genotypes])).toEqual([["brown eyes", 3, ["BB", "Bb"]], ["blue eyes", 1, ["bb"]]]);
    expect(c.genotypes).toEqual([{ genotype: "BB", count: 1 }, { genotype: "Bb", count: 2 }, { genotype: "bb", count: 1 }]);
  });

  it("crosses two genes into a 4 by 4 square, nine to three to three to one", () => {
    const c = parseCross("Peas from the garden\nPea 1: RrYy\nPea 2: yYrR\nR: round\nr: wrinkled\nY: yellow\ny: green");
    expect(c.problems.map((p) => p.line)).toEqual([1]);
    expect(c.across).toEqual(["RY", "Ry", "rY", "ry"]);
    // The second parent's genes are put in the first's order.
    expect(c.parents[1]?.genes).toEqual(["rR", "yY"]);
    expect(c.cells.flat()).toHaveLength(16);
    expect(c.outcomes.map((o) => [o.count, o.label])).toEqual([[9, "round, yellow"], [3, "round, green"], [3, "wrinkled, yellow"], [1, "wrinkled, green"]]);
    expect(c.genotypes.map((g) => `${g.count} ${g.genotype}`)).toEqual(["1 RRYY", "2 RRYy", "1 RRyy", "2 RrYY", "4 RrYy", "2 Rryy", "1 rrYY", "2 rrYy", "1 rryy"]);
  });

  it("takes both parents from one line, and labels by letter when no trait is named", () => {
    const c = parseCross("Tt × tt");
    expect(c.problems).toEqual([]);
    expect(c.parents.map((p) => [p.name, p.genes])).toEqual([["", ["Tt"]], ["", ["tt"]]]);
    expect(c.outcomes.map((o) => [o.label, o.count])).toEqual([["T", 2], ["t", 2]]);
  });

  it("says in plain words when the letters do not pair up", () => {
    expect(readGenes("Bt")).toBe('"Bt" in Bt is not a pair: each gene is two of the same letter, as BB, Bb or bb');
    expect(readGenes("Bbb")).toContain("odd number of letters");
    expect(readGenes("AaBbCc")).toContain("one gene or two");
    expect(readGenes("BbBB")).toContain("same gene twice");
    expect(parseCross("Mother: Bb\nFather: Tt").problems[0]?.message).toBe("Mother has B but Father has T: give both parents the same genes, as Bb and Bb");
    expect(parseCross("Mother: Bb").problems[0]?.message).toContain("add the other, as  Father: Bb");
    const three = parseCross("A: Bb\nMum: Bb\nDad: bb\nAunt: BB");
    expect(three.traits).toEqual({ A: "Bb" });
    expect(three.problems[0]?.message).toContain('"Aunt" would be a third');
    expect(three.cells).toHaveLength(2);
  });

  it("draws the square with gametes on its edges, cells tinted by what shows, and the shares under it", () => {
    const el = draw(eyes.replace("b: blue eyes", "> b: blue eyes"));
    expect(el.classList.contains("selfp-cross")).toBe(true);
    expect(texts(el, "thead .selfp-cx-gamete")).toEqual(["B", "b"]);
    expect(texts(el, "tbody .selfp-cx-gamete")).toEqual(["B", "b"]);
    expect(texts(el, ".selfp-cx-corner span")).toEqual(["Mother Bb →", "Father Bb ↓"]);
    expect(texts(el, ".selfp-cx-genes")).toEqual(["BB", "Bb", "Bb", "bb"]);
    const tints = Array.from(el.querySelectorAll<HTMLElement>(".selfp-cx-child")).map((td) => td.style.getPropertyValue("--cx-c"));
    expect(tints[0]).toBe(tints[1]);
    expect(tints[3]).not.toBe(tints[0]);
    expect(el.querySelector(".selfp-cx-child")?.textContent).toBe("BB, brown eyes");
    expect(el.querySelectorAll(".selfp-cx-child.is-lit")).toHaveLength(1);
    expect(texts(el, ".selfp-cx-out li")).toEqual(["3 in 4 brown eyes BB, Bb", "1 in 4 blue eyes bb"]);
    expect(el.querySelector(".selfp-cx-out")?.classList.contains("has-lit")).toBe(true);
    expect(el.querySelector(".selfp-cx-ratio")?.textContent).toBe("Genotypes 1 BB : 2 Bb : 1 bb");
    expect(el.querySelector(".selfp-cx-grid.is-two")).toBeNull();
  });

  it("shows a problem in place of the square, and leaves text with no parent alone", () => {
    const el = draw("Mother: Bb\nFather: Tt");
    expect(el.querySelector(".selfp-cx-grid")).toBeNull();
    expect(el.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 2: Mother has B but Father has T/);
    expect(draw("B: brown eyes\nb: blue eyes").classList.contains("selfp-cross")).toBe(false);
    expect(draw("just some words").classList.contains("selfp-cross")).toBe(false);
    expect(draw("Mum: RrYy\nDad: rryy").querySelector(".selfp-cx-grid.is-two")).not.toBeNull();
  });
});
