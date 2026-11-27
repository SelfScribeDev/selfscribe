// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createTruthClient, parseLogic, parseTruth, truthOf, workOut } from "../src/client/truth.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createTruthClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
/** The results of each line over every row, false first, as 1s and 0s. */
const bits = (src: string) => workOut(parseTruth(src)).results.map((r) => r.map((v) => (v ? 1 : 0)).join("")).join(" ");

describe("truth", () => {
  it("reads every way of writing and, or, not, xor, implies and iff, with the usual order", () => {
    expect([bits("A and B"), bits("A && B"), bits("A ∧ B"), bits("A & B"), bits("A · B")]).toEqual(["0001", "0001", "0001", "0001", "0001"]);
    expect([bits("A or B"), bits("A || B"), bits("A ∨ B"), bits("A | B"), bits("A + B")]).toEqual(["0111", "0111", "0111", "0111", "0111"]);
    expect([bits("A xor B"), bits("A -> B"), bits("A implies B"), bits("A <-> B"), bits("A iff B")]).toEqual(["0110", "1101", "1101", "1001", "1001"]);
    expect([bits("not A and B"), bits("!A & B"), bits("¬A ∧ B"), bits("~A & B")]).toEqual(["0100", "0100", "0100", "0100"]);
    // and before or, or before implies, implies to the right.
    expect(bits("A or B and C")).toBe("00011111");
    expect(bits("A -> B -> C")).toBe("11111101");
    expect(bits("x = A AND true\ny = A or 0")).toBe("01 01");
  });

  it("finds the inputs in the order they first appear, and each bracketed part as a step", () => {
    const p = parseLogic("A and (B or not C) and (B or not C) or (D)");
    expect(p.error).toBe("");
    expect(p.names).toEqual(["A", "B", "C", "D"]);
    expect(p.steps.map((s) => s.text)).toEqual(["(B or not C)", "(D)"]);
    expect(parseLogic("(A and B)").steps).toEqual([]);
    expect(truthOf(p.expr as never, (n) => n === "A" || n === "B")).toBe(true);
  });

  it("says in plain words what it cannot read, and keeps the other lines", () => {
    const t = parseTruth("A and (B\nA = and B\nA $ B\nC or D");
    expect(t.problems.map((p) => [p.line, p.message])).toEqual([
      [1, '"A and (B" cannot be read: a bracket is opened and not closed'],
      [2, '"and B" cannot be read: "and" stands where a name should'],
      [3, '"A $ B" cannot be read: "$" is not part of logic: use and, or, not and brackets'],
    ]);
    expect(t.lines.map((l) => l.source)).toEqual(["C or D"]);
    expect(parseTruth("A or B)").problems[0]?.message).toContain("a bracket is closed that was never opened");
    expect(parseTruth("a = not a").problems[0]?.message).toBe('"a" is worked out from itself, round a loop');
    const many = parseTruth("A and B and C and D and E and F and G");
    expect(many.problems[0]?.message).toBe("there are 7 names (A, B, C, D, E, F, G) and a table holds six: split it into smaller expressions");
    expect(workOut(many).inputs).toEqual([]);
  });

  it("works out a named line from the names before it, and counts rows false first", () => {
    const t = parseTruth("# When the alarm sounds\nalarm = door and not key\nsiren = alarm or test");
    expect(t.title).toBe("When the alarm sounds");
    expect(t.vars).toEqual(["door", "key", "test"]);
    const w = workOut(t);
    expect(w.inputs[0]).toEqual([false, false, false]);
    expect(w.inputs[5]).toEqual([true, false, true]);
    expect(w.results.map((r) => r.map((v) => (v ? 1 : 0)).join(""))).toEqual(["00001100", "01011101"]);
  });

  it("draws a column an input, a result column set apart for each line, and says how often each is true", () => {
    const el = draw("# When the alarm sounds\nalarm = door and not key\n> siren = alarm or test");
    expect(el.classList.contains("selfp-truth")).toBe(true);
    expect(texts(el, "thead th")).toEqual(["door", "key", "test", "alarmdoor and not key", "sirenalarm or test"]);
    expect(el.querySelectorAll("tbody tr")).toHaveLength(8);
    expect(el.querySelectorAll("tbody tr:first-child td")).toHaveLength(5);
    expect(el.querySelectorAll("thead th.selfp-tt-result")).toHaveLength(2);
    expect(el.querySelectorAll("thead th.selfp-tt-result.is-lit")).toHaveLength(1);
    const marks = Array.from(el.querySelectorAll("tbody tr:nth-child(5) .selfp-tt-mark")).map((m) => m.getAttribute("aria-label"));
    expect(marks).toEqual(["true", "false", "false", "true", "true"]);
    expect(el.querySelector("tbody tr:nth-child(5) td.selfp-tt-result")?.className).toBe("selfp-tt-result is-true");
    expect(texts(el, ".selfp-tt-say p")).toEqual(["alarm is true in 2 of 8 rows.", "siren is true in 5 of 8 rows."]);
    expect(el.querySelector(".selfp-tt-table")?.getAttribute("aria-label")).toBe("When the alarm sounds");
  });

  it("adds a quiet column for each bracketed part with steps, writes 1 and 0 with bits, and names lines that are the same", () => {
    const el = draw("not (A and B)\nnot A or not B\nA or not A\nA and not A\nsteps\nbits");
    expect(texts(el, "thead th")).toEqual(["A", "B", "(A and B)", "not (A and B)", "not A or not B", "A or not A", "A and not A"]);
    expect(el.querySelectorAll("thead th.selfp-tt-step")).toHaveLength(1);
    expect(el.querySelector(".selfp-tt-mark")).toBeNull();
    expect(Array.from(el.querySelectorAll("tbody tr")).map((tr) => tr.textContent)).toEqual(["0001110", "0101110", "1001110", "1110010"]);
    expect(texts(el, ".selfp-tt-say p")).toEqual([
      "not (A and B) is true in 3 of 4 rows.",
      "not A or not B is true in 3 of 4 rows.",
      "A or not A is always true, in all 4 rows.",
      "A and not A is never true.",
      "not (A and B) and not A or not B are the same in every row.",
    ]);
    expect(el.querySelector(".selfp-tt-same code")?.textContent).toBe("not (A and B)");
  });

  it("leaves plain text alone, and reads every example in the catalogue", () => {
    for (const text of ["Milk", "Shopping list\nMilk\nEggs"]) {
      const plain = draw(text);
      expect(plain.classList.contains("selfp-truth")).toBe(false);
      expect(plain.textContent).toBe(text);
    }
    const meta = JSON.parse(readFileSync("blocks-meta/truth.json", "utf8")) as { examples: { body: string }[] };
    const shapes = meta.examples.map((e) => {
      const t = parseTruth(e.body);
      expect(t.problems).toEqual([]);
      return [t.vars.length, t.lines.length, t.steps, t.bits];
    });
    expect(shapes).toEqual([[3, 2, false, false], [2, 2, true, false], [4, 1, true, true]]);
  });
});
