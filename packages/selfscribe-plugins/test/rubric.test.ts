// @vitest-environment happy-dom
// `rubric`: criteria against levels, with the level that applies lit in each row.

import { describe, expect, it } from "vitest";
import { createRubricClient, parseRubric, readLevels, tallyRubric } from "../src/client/rubric.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createRubricClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const essay = "# Year 9 essay: Sam\n| Starting | Getting there | Secure | Beyond\nArgument: no clear point | a point, stated once | * a point carried through | answers the other side\nEvidence: none | one example | * quotes that fit | quotes weighed\n> Writing: hard to follow | * clear in places | clear throughout | a voice of its own";

describe("rubric", () => {
  it("reads the levels, each criterion's cells and the starred level", () => {
    const r = parseRubric(essay);
    expect(r.problems).toEqual([]);
    expect(r.title).toBe("Year 9 essay: Sam");
    expect(r.levels.map((l) => l.name)).toEqual(["Starting", "Getting there", "Secure", "Beyond"]);
    expect(r.scored).toBe(false);
    expect(r.rows.map((row) => [row.name, row.at, row.lit])).toEqual([["Argument", 2, false], ["Evidence", 2, false], ["Writing", 1, true]]);
    expect(r.rows[0]?.cells).toEqual(["no clear point", "a point, stated once", "a point carried through", "answers the other side"]);
  });

  it("takes numbers off the level names to score, unless the names would then be the same", () => {
    expect(readLevels("| Starting 1 | Getting there 2 | Secure (3) | Beyond: 4 pts")).toEqual({
      levels: [{ name: "Starting", points: 1 }, { name: "Getting there", points: 2 }, { name: "Secure", points: 3 }, { name: "Beyond", points: 4 }],
      scored: true,
    });
    expect(readLevels("| Level 1 | Level 2 | Level 3").levels.map((l) => [l.name, l.points])).toEqual([["Level 1", 1], ["Level 2", 2], ["Level 3", 3]]);
    // Not every level has a number: no score, and the names stay as written.
    expect(readLevels("| Year 7 | Secure").levels).toEqual([{ name: "Year 7", points: null }, { name: "Secure", points: null }]);
  });

  it("counts each level, the rows not marked, and the score out of the most there could be", () => {
    const r = parseRubric("|Novice 1|Practising 2|Expert 3\nKnife skills: slow | *steady | fast\nPlating:*messy|tidy|neat\nTiming: late | on time | early");
    expect(r.problems).toEqual([]);
    expect(r.rows.map((row) => row.at)).toEqual([1, 0, -1]);
    expect(tallyRubric(r)).toEqual({ counts: [1, 1, 0], unmarked: 1, score: 3, max: 9 });
  });

  it("names what is wrong in plain words and keeps the rest", () => {
    const r = parseRubric("Argument: weak | strong\n| Weak | Strong\nno colon\nEvidence: * none | * some\nWriting: a | b | c");
    expect(r.problems.map((p) => p.line)).toEqual([1, 3, 4, 5]);
    expect(r.problems[0]?.message).toContain("name the levels first");
    expect(r.problems[1]?.message).toContain('"no colon" has no colon');
    expect(r.problems[2]?.message).toContain("more than one level starred");
    expect(r.rows[0]?.at).toBe(0);
    expect(r.problems[3]?.message).toBe('"Writing" has 3 cells for 2 levels');
    // A row with fewer cells than levels leaves the rest empty.
    expect(parseRubric("| A | B | C\nOne: x").rows[0]?.cells).toEqual(["x", "", ""]);
  });

  it("draws a grid with the lit cell tinted deeper the further along, the others quiet", () => {
    const el = draw(essay);
    expect(el.classList.contains("selfp-rubric")).toBe(true);
    expect(texts(el, "thead th")).toEqual(["Starting", "Getting there", "Secure", "Beyond"]);
    expect(texts(el, "tbody th")).toEqual(["Argument", "Evidence", "Writing"]);
    const lit = Array.from(el.querySelectorAll<HTMLElement>("td.is-at"));
    expect(lit.map((td) => td.textContent)).toEqual(["a point carried through", "quotes that fit", "clear in places"]);
    expect(lit.map((td) => td.style.getPropertyValue("--rb-k"))).toEqual(["21%", "21%", "17%"]);
    expect(lit[0]?.querySelector(".selfp-rb-tick")?.getAttribute("aria-label")).toBe("where it stands: Secure.");
    expect(el.querySelectorAll("tr.is-marked")).toHaveLength(3);
    expect(el.querySelectorAll("tr.is-lit")).toHaveLength(1);
    const wrap = el.querySelector(".selfp-rb-wrap");
    expect(wrap?.getAttribute("tabindex")).toBe("0");
    expect(wrap?.getAttribute("role")).toBe("region");
    expect((el.querySelector(".selfp-rb-table") as HTMLElement).style.getPropertyValue("--rb-n")).toBe("4");
    expect(texts(el, ".selfp-rb-count")).toEqual(["1 at Getting there", "2 at Secure"]);
    expect(el.querySelector(".selfp-rb-score")).toBeNull();
  });

  it("shows the score and the points of each level when the levels carry numbers", () => {
    const el = draw("| Novice 1 | Practising 2 | Expert 3\nKnife skills: slow | * steady | fast\nPlating: messy | tidy | * neat");
    expect(texts(el, ".selfp-rb-pts")).toEqual(["1", "2", "3"]);
    expect(el.querySelector(".selfp-rb-score")?.textContent).toBe("Score 5 of 6");
  });

  it("leaves a blank scheme without a tally, and plain text alone", () => {
    const el = draw("| Weak | Strong\nArgument: one point | a point carried through");
    expect(el.querySelector(".selfp-rb-foot")).toBeNull();
    expect(el.querySelectorAll("tr.is-marked")).toHaveLength(0);
    expect(draw("Argument: weak | strong").classList.contains("selfp-rubric")).toBe(false);
    expect(draw("| Only one level\nA: b").classList.contains("selfp-rubric")).toBe(false);
  });
});
