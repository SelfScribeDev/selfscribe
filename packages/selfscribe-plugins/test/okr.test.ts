// @vitest-environment happy-dom
// `okr`: objectives, their key results, and how far along each is.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { averageOf, createOkrClient, overallOf, parseOkr, readProgress } from "../src/client/okr.js";

const spring =
  "# Goals for the spring quarter\nMake sign-up effortless\n  Time to sign up: from 3 min to 1 min, now 1.4 min\n  Completion rate: 61% of 75%\n  Support tickets about sign-up: from 40 to 10, now 12\nGrow in Germany\n  Paying customers: 140 of 300\n  German help pages: 22/30\n  Local payment methods: not started | waiting on the bank";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createOkrClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const share = (text: string) => {
  const p = readProgress(text);
  return "error" in p ? p.error : Number(p.share.toFixed(4));
};

describe("okr progress", () => {
  it("reads every way of writing progress", () => {
    expect(share("140 of 300")).toBe(0.4667);
    expect(share("48 s of 60 s")).toBe(0.8);
    expect(share("£40k out of £100k")).toBe(0.4);
    expect(share("7/10")).toBe(0.7);
    expect(share("7 / 10")).toBe(0.7);
    expect(share("65%")).toBe(0.65);
    expect(share("0.7")).toBe(0.7);
    expect(share("Done")).toBe(1);
    expect(share("not started")).toBe(0);
    // Counting down, and starting above nought.
    expect(share("from 40 to 10, now 12")).toBe(0.9333);
    expect(share("from 20 to 50 now 35")).toBe(0.5);
    expect(share("120 of 100")).toBe(1.2);
    expect(readProgress("140 of 300")).toMatchObject({ figures: "140 of 300" });
    expect(readProgress("from 40 to 10, now 12")).toMatchObject({ figures: "now 12, from 40 to 10" });
  });

  it("says what to write when progress cannot be read", () => {
    expect(share("140")).toBe('"140" has no target: write it as  140 of 300');
    expect(share("going well")).toBe('"going well" is not progress: write 140 of 300, 7/10, 65%, done, or from 40 to 10, now 12');
    expect(share("from 5 to 5, now 5")).toBe('"from 5 to 5, now 5" starts and ends at the same number');
    expect(share("3 of 0")).toContain("has a target of nought");
  });
});

describe("okr", () => {
  it("reads objectives, their indented results, states and averages", () => {
    const okr = parseOkr(spring);
    expect(okr.problems).toEqual([]);
    expect(okr.title).toBe("Goals for the spring quarter");
    expect(okr.objectives.map((o) => [o.name, o.results.length])).toEqual([["Make sign-up effortless", 3], ["Grow in Germany", 3]]);
    expect(okr.objectives.flatMap((o) => o.results.map((r) => [r.name, Math.round(r.share * 100), r.state]))).toEqual([
      ["Time to sign up", 80, "going"],
      ["Completion rate", 81, "going"],
      ["Support tickets about sign-up", 93, "going"],
      ["Paying customers", 47, "going"],
      ["German help pages", 73, "going"],
      ["Local payment methods", 0, "idle"],
    ]);
    expect(okr.objectives[1]?.results[2]?.note).toBe("waiting on the bank");
    expect(okr.objectives.map((o) => Math.round((averageOf(o) ?? 0) * 100))).toEqual([85, 40]);
    expect(Math.round((overallOf(okr) ?? 0) * 100)).toBe(62);
  });

  it("caps a result past its target in the average, and marks it done; under 30% is at risk", () => {
    const okr = parseOkr("Sell more\n  Orders: 120 of 100\n  Shops: 1 of 10");
    expect(okr.objectives[0]?.results.map((r) => r.state)).toEqual(["done", "risk"]);
    expect(averageOf(okr.objectives[0] as never)).toBeCloseTo(0.55);
  });

  it("is forgiving: tabs, bullets, a lit line, and plain problems for what it cannot place", () => {
    const okr = parseOkr("  Stray: 3 of 4\nFirst goal:\n\t> Thing: 1/2\n- Bullet result: 30%\nSecond goal\nThird goal | later\n  Broken line\n  Bad: lots");
    expect(okr.objectives.map((o) => [o.name, o.results.map((r) => r.name)])).toEqual([
      ["First goal", ["Thing", "Bullet result"]],
      ["Second goal", []],
      ["Third goal", []],
    ]);
    expect(okr.objectives[0]?.results[0]?.lit).toBe(true);
    expect(okr.objectives[2]?.note).toBe("later");
    expect(okr.problems[0]?.message).toBe('"Stray: 3 of 4" is a key result with no objective above it: write the objective first, with no indent');
    expect(okr.problems.map((p) => p.line)).toEqual([1, 5, 6, 7, 8]);
    expect(okr.problems[1]?.message).toBe('"Second goal" has no key results: indent them under it, as  Paying customers: 140 of 300');
    expect(okr.problems[3]?.message).toBe('write a key result as  Paying customers: 140 of 300  ("Broken line" has no colon)');
    expect(parseOkr("- Goal\n  - Result: 50%").objectives[0]?.results).toHaveLength(1);
  });

  it("draws a ring and average for each objective, and a bar and share for each result", () => {
    const el = draw(spring);
    expect(el.classList.contains("selfp-okr")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(texts(el, ".selfp-okr-oname b")).toEqual(["Make sign-up effortless", "Grow in Germany"]);
    expect(texts(el, ".selfp-okr-avg")).toEqual(["85%", "40%"]);
    expect(Array.from(el.querySelectorAll(".selfp-okr-arc")).map((a) => a.getAttribute("stroke-dasharray"))).toEqual(["84.89 100", "40 100"]);
    expect(texts(el, ".selfp-okr-pct")).toEqual(["80%", "81%", "93%", "47%", "73%", "0%"]);
    const widths = Array.from(el.querySelectorAll<HTMLElement>(".selfp-okr-bar i")).map((i) => i.style.width);
    expect(widths).toEqual(["80%", "81.33%", "93.33%", "46.67%", "73.33%", "0%"]);
    expect(texts(el, ".selfp-okr-meta")).toEqual(["now 1.4 min, from 3 min to 1 min", "61% of 75%", "now 12, from 40 to 10", "140 of 300", "22 of 30", "not started · waiting on the bank"]);
    expect(el.querySelector(".selfp-okr-total")?.textContent).toBe("Overall 62% across 2 objectives and 6 key results");
  });

  it("says each objective and result in words, and tallies done and at risk", () => {
    const el = draw("# Year\nGrow\n  Orders: 120 of 100\n  Shops: 1 of 10 | two in talks");
    expect(Array.from(el.querySelectorAll(".selfp-okr-obj")).map((o) => o.getAttribute("aria-label"))).toEqual(["Objective: Grow, 55% on average over 2 key results"]);
    expect(Array.from(el.querySelectorAll(".selfp-okr-kr")).map((o) => o.getAttribute("aria-label"))).toEqual(["Orders: 120 of 100, 120%, done", "Shops: 1 of 10, 10%, at risk. two in talks"]);
    expect(texts(el, ".selfp-okr-tally")).toEqual(["1 done", "1 at risk"]);
    expect(el.querySelector(".selfp-okr-kr.is-done .selfp-okr-bar i")?.getAttribute("style")).toBe("width:100%");
    expect(el.querySelector(".selfp-okr-ring")?.classList.contains("is-going")).toBe(true);
  });

  it("leaves text that is not objectives alone", () => {
    for (const text of ["Milk\nEggs\nBread", "Shopping\n  Milk\n  Eggs"]) {
      const plain = draw(text);
      expect(plain.classList.contains("selfp-okr")).toBe(false);
      expect(plain.textContent).toBe(text);
    }
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/okr.json", "utf8")) as { examples: { body: string }[] };
    const overall = meta.examples.map((e) => {
      const okr = parseOkr(e.body);
      expect(okr.problems).toEqual([]);
      return Math.round((overallOf(okr) ?? 0) * 100);
    });
    expect(overall).toEqual([62, 62, 60]);
  });
});
