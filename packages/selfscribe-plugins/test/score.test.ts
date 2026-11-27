// @vitest-environment happy-dom
// `score`: options scored against weighted criteria.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createScoreClient, parseScore, readCriterion, totalsOf } from "../src/client/score.js";

const supplier = "# Which supplier\n| Northgate | Harrow & Co | Bexley\nPrice (weight 3): 4 | 3 | 5\nQuality (weight 5): 5 | 4 | 3\nDelivery time (weight 2): 3 | 5 | 4\nSupport: 4 | 4 | 2";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createScoreClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("score", () => {
  it("reads every way of writing a weight", () => {
    const read = (t: string) => Object.values(readCriterion(t));
    expect(read("Price (weight 3)")).toEqual(["Price", 3]);
    expect(read("Price (weight: 2.5)")).toEqual(["Price", 2.5]);
    expect(read("Price x3")).toEqual(["Price", 3]);
    expect(read("Price ×3")).toEqual(["Price", 3]);
    expect(read("Price [3]")).toEqual(["Price", 3]);
    expect(read("Price (30%)")).toEqual(["Price", 30]);
    expect(read("Price, weight 4")).toEqual(["Price", 4]);
    expect(read("Support")).toEqual(["Support", 1]);
    expect(read("Max speed")).toEqual(["Max speed", 1]);
  });

  it("reads the options, the criteria with their weights and scores, and the totals", () => {
    const sc = parseScore(supplier);
    expect(sc.problems).toEqual([]);
    expect(sc.title).toBe("Which supplier");
    expect(sc.options).toEqual(["Northgate", "Harrow & Co", "Bexley"]);
    expect(sc.rows.map((r) => [r.name, r.weight, r.scores])).toEqual([
      ["Price", 3, [4, 3, 5]],
      ["Quality", 5, [5, 4, 3]],
      ["Delivery time", 2, [3, 5, 4]],
      ["Support", 1, [4, 4, 2]],
    ]);
    expect(sc.scale).toBe(5);
    expect(totalsOf(sc)).toEqual({ totals: [47, 43, 40], max: 55, top: [0] });
  });

  it("takes a stated scale, and says when a score passes it or a cell is missing", () => {
    const sc = parseScore("out of 10\n| A | B\nCost: 7 | 12\nSpeed: 6\nRisk: 5 | -\nFit: good | 4\nwhat\nExtra: 1 | 2 | 3");
    expect(sc.scale).toBe(10);
    expect(sc.rows.map((r) => r.scores)).toEqual([[7, 12], [6, null], [5, null], [null, 4], [1, 2]]);
    expect(sc.problems.map((p) => p.message)).toEqual([
      '"Cost" scores 12 for B, above the top of the scale, 10',
      '"Speed" has no score for B: write a number in each cell',
      '"Risk" has no score for B: write a number in each cell',
      '"good" is not a score for A under "Fit": write a number',
      'write a criterion as  Price (weight 3): 4 | 3 | 5  ("what" has no colon)',
      '"Extra" has 3 scores for 2 options',
    ]);
    expect(parseScore("Cost: 3 | 4\n| A | B").problems[0]?.message).toBe("name the options first, each after a bar:  | Northgate | Harrow & Co | Bexley");
  });

  it("draws the grid with weights, a bar behind each score and the top column tinted", () => {
    const el = draw(supplier);
    expect(el.classList.contains("selfp-score")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(texts(el, ".selfp-scr-opt")).toEqual(["Northgate", "Harrow & Co", "Bexley"]);
    expect(texts(el, ".selfp-scr-corner")).toEqual(["scored out of 5"]);
    expect(texts(el, ".selfp-scr-w")).toEqual(["×3", "×5", "×2", "×1"]);
    const first = Array.from(el.querySelectorAll<HTMLElement>("tbody tr:first-child td")).map((td) => [td.textContent, td.style.getPropertyValue("--scr-f")]);
    expect(first).toEqual([["4", "0.8"], ["3", "0.6"], ["5", "1"]]);
    // Northgate's column is tinted from its head to its total: one head, four scores, one total.
    expect(el.querySelectorAll(".is-top")).toHaveLength(7);
    expect(texts(el, "tfoot b")).toEqual(["47", "43", "40"]);
    expect(texts(el, ".selfp-scr-share")).toEqual(["85%", "78%", "73%"]);
    expect(texts(el, ".selfp-scr-of")).toEqual(["of 55"]);
    expect(texts(el, ".selfp-scr-tag")).toEqual(["top score"]);
    expect(el.querySelector(".selfp-scr-sum")?.textContent).toBe("Northgate scores highest: 47 of 55 (85%).");
  });

  it("says quietly when the chosen option is not the top one, and says a tie as a tie", () => {
    const el = draw(supplier.replace("| Bexley", "| *Bexley") + "\n=> Bexley: the cheapest.");
    expect(texts(el, ".selfp-scr-tag.is-chosen")).toEqual(["chosen"]);
    expect(el.querySelector("th.is-chosen .selfp-scr-opt")?.textContent).toBe("Bexley");
    expect(el.querySelector(".selfp-scr-though")?.textContent).toBe("Bexley is chosen, though Northgate scores higher.");
    expect(el.querySelector(".selfp-scr-verdict b")?.textContent).toBe("Bexley:");
    const tie = draw("| *Appointly | ClinicDesk | Bookwise\nCost [3]: 3 | 4 | 1\nEase [3]: 5 | 4 | 2");
    expect(texts(tie, ".selfp-scr-tag")).toEqual(["tied top", "chosen", "tied top"]);
    expect(tie.querySelector(".selfp-scr-sum")?.textContent).toBe("A tie at the top: Appointly and ClinicDesk, 24 of 30 (80%) each.");
    expect(tie.querySelector(".selfp-scr-though")).toBeNull();
  });

  it("hides the weights when every criterion counts once, and marks a missing cell", () => {
    const el = draw("| Oak | Pine\nLooks: 4 | 3\n> Cost: 2 | ?");
    expect(el.querySelector(".selfp-scr-w")).toBeNull();
    expect(texts(el, "tfoot th span:first-child")).toEqual(["Total"]);
    expect(el.querySelector("td.is-missing")?.textContent).toBe("–");
    expect(el.querySelector("tr.is-lit th")?.textContent).toBe("Cost");
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 3: "Cost" has no score for Pine: write a number in each cell.');
  });

  it("leaves text that is not a matrix alone", () => {
    for (const text of ["Milk\nEggs\nBread", "| Only one\nCost: 3"]) {
      const plain = draw(text);
      expect(plain.classList.contains("selfp-score")).toBe(false);
      expect(plain.textContent).toBe(text);
    }
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/score.json", "utf8")) as { examples: { body: string }[] };
    const tallies = meta.examples.map((e) => {
      const sc = parseScore(e.body);
      expect(sc.problems).toEqual([]);
      const t = totalsOf(sc);
      return [t.totals, t.max, t.top, sc.chosen];
    });
    expect(tallies).toEqual([
      [[47, 43, 40], 55, [0], -1],
      [[53, 58, 50], 80, [1], 0],
      [[32, 32], 40, [0, 1], -1],
    ]);
  });
});
