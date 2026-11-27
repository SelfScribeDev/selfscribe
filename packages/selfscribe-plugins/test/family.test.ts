// @vitest-environment happy-dom
// `family`: a family tree with couples and generations, and pedigrees.

import { describe, expect, it } from "vitest";
import { createFamilyClient, layFamily, parseFamily, parsePerson } from "../src/client/family.js";

const tree = "# The Hendersons\nMargaret (1921 to 2004) + Arthur (1919 to 1988)\n  Jean (1946) + Tom\n    Sarah (1972)\n    > David (1975) + Priya\n      Anil (2003)\n  Robert (1949)";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createFamilyClient().hydrate(pre, {} as never);
  return pre;
};

describe("family: reading", () => {
  it("reads couples, children by indent, details, deaths and the person lit", () => {
    const f = parseFamily(tree);
    expect(f.title).toBe("The Hendersons");
    expect(f.problems).toEqual([]);
    const [root] = f.roots;
    expect(root?.people.map((p) => [p.name, p.details, p.died])).toEqual([["Margaret", "1921 to 2004", true], ["Arthur", "1919 to 1988", true]]);
    expect(root?.kids.map((k) => k.people.map((p) => p.name))).toEqual([["Jean", "Tom"], ["Robert"]]);
    expect(root?.kids[0]?.kids.map((k) => k.people.map((p) => p.name))).toEqual([["Sarah"], ["David", "Priya"]]);
    expect(root?.kids[0]?.kids[1]?.people[0]?.lit).toBe(true);
    expect(root?.kids[0]?.kids[1]?.kids[0]?.people[0]?.name).toBe("Anil");
  });

  it("is generous about how a person is written", () => {
    expect(parsePerson("  Tom †")).toMatchObject({ name: "Tom", details: "", died: true });
    expect(parsePerson("Ann (f, 1950) *")).toMatchObject({ name: "Ann", details: "1950", sex: "f", affected: true, died: false });
    expect(parsePerson("Bill (m)")).toMatchObject({ name: "Bill", details: "", sex: "m" });
    expect(parsePerson("Ruth (b. 1931, married 1955")).toMatchObject({ name: "Ruth", details: "b. 1931, married 1955", died: false });
    expect(parsePerson("Ivy (1900-1980)")?.died).toBe(true);
    expect(parsePerson("(1946)")).toBeNull();
  });

  it("marks a second marriage as a card drawn again, and says what a broken line needs", () => {
    const f = parseFamily("Arthur + Margaret\n  Jean\nArthur + Lily\n  Paul\n + Tom\nA + B + C");
    expect(f.roots.map((r) => r.people.map((p) => [p.name, p.again]))).toEqual([
      [["Arthur", false], ["Margaret", false]],
      [["Arthur", true], ["Lily", false]],
      [["A", false], ["B", false]],
    ]);
    expect(f.problems.map((p) => p.line)).toEqual([5, 6]);
    expect(f.problems[0]?.message).toContain('("+ Tom" is missing a name)');
    expect(f.problems[1]?.message).toContain("write one partner a line");
  });
});

describe("family: layout and drawing", () => {
  it("sets each couple over its children, the generations in rows, with no cards overlapping", () => {
    const lay = layFamily(parseFamily(tree));
    const at = Object.fromEntries(lay.cards.map((c) => [c.person.name, [c.x, c.y, c.w]]));
    expect(at.Margaret).toEqual([92, 4, 100]);
    expect(at.Arthur).toEqual([214, 4, 100]);
    expect(at.Jean).toEqual([4, 94, 86]);
    expect(at.Robert).toEqual([316, 94, 86]);
    expect(at.Anil).toEqual([160, 274, 86]);
    // The line down from Margaret and Arthur leaves halfway between the two children it reaches.
    expect(lay.links[lay.links.length - 1]).toBe("M203 25V70M47 70H359M47 70V94M359 70V94");
    for (const y of [4, 94, 184, 274]) {
      const row = lay.cards.filter((c) => c.y === y).sort((a, b) => a.x - b.x);
      row.slice(1).forEach((c, i) => expect(c.x).toBeGreaterThanOrEqual((row[i]?.x ?? 0) + (row[i]?.w ?? 0) + 16));
    }
    expect([lay.width, lay.height]).toEqual([406, 320]);
  });

  it("draws a card a person with what a reader needs said aloud, and couples joined", () => {
    const el = draw(tree);
    expect(el.classList.contains("selfp-family")).toBe(true);
    const cards = Array.from(el.querySelectorAll(".selfp-fm-person"));
    expect(cards).toHaveLength(9);
    expect(cards.map((c) => c.querySelector(".selfp-fm-name")?.textContent)).toContain("Margaret †");
    expect(el.querySelectorAll(".selfp-fm-person.is-dead")).toHaveLength(2);
    expect(el.querySelectorAll(".selfp-fm-person.is-lit")).toHaveLength(1);
    expect(el.querySelectorAll(".selfp-fm-bond")).toHaveLength(3);
    const david = cards.find((c) => c.getAttribute("aria-label")?.startsWith("David"));
    expect(david?.getAttribute("aria-label")).toBe("David, 1975, partner of Priya, child of Jean and Tom");
    expect(david?.getAttribute("tabindex")).toBe("0");
    expect(el.querySelector("svg")?.getAttribute("width")).toBe("406");
  });

  it("draws a pedigree with squares, circles, filled symbols and a slash for a death", () => {
    const el = draw("pedigree\nJohn (m) * + Mary (f)\n  Ann (f) *\n  Paul (m) †\n  Kit");
    expect(el.querySelector(".selfp-fm-svg.is-pedigree")).not.toBeNull();
    expect(el.querySelectorAll("rect.selfp-fm-sym")).toHaveLength(2);
    expect(el.querySelectorAll("circle.selfp-fm-sym")).toHaveLength(2);
    expect(el.querySelectorAll("path.selfp-fm-sym")).toHaveLength(1);
    expect(el.querySelectorAll(".is-affected")).toHaveLength(2);
    expect(el.querySelectorAll(".selfp-fm-slash")).toHaveLength(1);
    expect(el.querySelector(".selfp-fm-person")?.getAttribute("aria-label")).toBe("John, male, affected, partner of Mary");
  });

  it("leaves a single name alone", () => {
    const el = draw("Just one line");
    expect(el.classList.contains("selfp-family")).toBe(false);
    expect(el.textContent).toBe("Just one line");
  });
});
