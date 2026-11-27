// @vitest-environment happy-dom
// `cases`: a decision table, conditions leading to outcomes, one case a line.

import { describe, expect, it } from "vitest";
import { createCasesClient, parseCases, valueOf } from "../src/client/cases.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createCasesClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const delivery = "# Who gets free delivery\n| Member | Order over £40 | => Delivery\nyes | any | free\nno | yes | free\n> no | no | £3.50";

describe("cases", () => {
  it("reads conditions, outcomes after =>, and each case's values", () => {
    const c = parseCases(delivery);
    expect(c.problems).toEqual([]);
    expect(c.title).toBe("Who gets free delivery");
    expect(c.conditions).toEqual(["Member", "Order over £40"]);
    expect(c.outcomes).toEqual(["Delivery"]);
    expect(c.rows.map((r) => r.when.map((v) => v.kind))).toEqual([["yes", "any"], ["no", "yes"], ["no", "no"]]);
    expect(c.rows.map((r) => r.then[0]?.text)).toEqual(["free", "free", "£3.50"]);
    expect(c.rows.map((r) => r.lit)).toEqual([false, false, true]);
  });

  it("reads yes and no in their many spellings, any as a dash, and keeps other words", () => {
    expect(["Y", "true", "✓"].map((t) => valueOf(t).kind)).toEqual(["yes", "yes", "yes"]);
    expect(["N", "False"].map((t) => valueOf(t).kind)).toEqual(["no", "no"]);
    expect(["any", "-", "", "Either"].map((t) => valueOf(t).kind)).toEqual(["any", "any", "any", "any"]);
    expect(valueOf("over 65")).toEqual({ text: "over 65", kind: "text" });
  });

  it("takes the last column as the outcome without =>, and => before a case's outcome", () => {
    const c = parseCases("|Age|Student|Price\nunder 16 | any | £4\nany|yes => £6\n| 16 or over | no | => £9 | ");
    expect(c.conditions).toEqual(["Age", "Student"]);
    expect(c.outcomes).toEqual(["Price"]);
    expect(c.problems).toEqual([]);
    expect(c.rows.map((r) => [...r.when.map((v) => v.text), r.then[0]?.text])).toEqual([["under 16", "any", "£4"], ["any", "yes", "£6"], ["16 or over", "no", "£9"]]);
    const two = parseCases("| Weekend | => Opens | Closes\nyes | 10am | 4pm\nno | 8am | 6pm");
    expect(two.outcomes).toEqual(["Opens", "Closes"]);
    expect(two.rows[1]?.then.map((v) => v.text)).toEqual(["8am", "6pm"]);
  });

  it("names a case with the wrong number of cells, and draws it padded", () => {
    const c = parseCases("| Member | Over £40 | => Delivery\nyes | free\nno | yes | free | today");
    expect(c.problems.map((p) => p.line)).toEqual([2, 3]);
    expect(c.problems[0]?.message).toBe("case 1 has 2 cells, and the first line names 3 columns (2 conditions and 1 outcome): write one cell for each, with any where it does not matter");
    expect(c.rows[0]?.then[0]).toEqual({ text: "", kind: "text" });
    expect(c.problems[1]?.message).toContain("case 2 has 4 cells");
  });

  it("finds two cases with the same conditions and different outcomes, naming both", () => {
    const c = parseCases("| Member | Over £40 | => Delivery\nyes | any | free\nno | yes | free\nY | Any | £2\nno | yes | free");
    expect(c.clashes).toEqual([[1, 3]]);
    expect(c.problems).toHaveLength(1);
    expect(c.problems[0]?.line).toBe(4);
    expect(c.problems[0]?.message).toContain("cases 1 and 3 have the same conditions but different outcomes");
  });

  it("draws numbered cases, ticks, crosses and dashes, and the outcome set apart", () => {
    const el = draw(delivery);
    expect(el.classList.contains("selfp-cases")).toBe(true);
    expect(texts(el, "thead th")).toEqual(["Case", "Member", "Order over £40", "Delivery"]);
    expect(el.querySelector("thead th.is-then.is-first-then")?.textContent).toBe("Delivery");
    expect(texts(el, "tbody th.selfp-cs-num")).toEqual(["1", "2", "3"]);
    const first = Array.from((el.querySelector("tbody tr") as Element).querySelectorAll("td"));
    expect(first.map((td) => td.className)).toEqual(["is-yes", "is-any", "is-then is-first-then is-text"]);
    expect(first.map((td) => td.querySelector(".selfp-cs-mark")?.getAttribute("aria-label") ?? td.textContent)).toEqual(["yes", "any", "free"]);
    expect(el.querySelectorAll("tbody td.is-no")).toHaveLength(3);
    expect(el.querySelectorAll("tr.is-lit")).toHaveLength(1);
    expect(el.querySelector(".selfp-cs-wrap")?.getAttribute("tabindex")).toBe("0");
    expect(el.querySelector(".selfp-problem")).toBeNull();
  });

  it("marks clashing cases, and leaves text that is not a table alone", () => {
    const el = draw("| Member | => Delivery\nyes | free\nyes | £3");
    expect(Array.from(el.querySelectorAll("tr.is-clash th")).map((n) => n.textContent)).toEqual(["1", "2"]);
    expect(el.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 3: cases 1 and 2/);
    expect(draw("yes | any | free").classList.contains("selfp-cases")).toBe(false);
    expect(draw("| Member | => Delivery").classList.contains("selfp-cases")).toBe(false);
  });
});
