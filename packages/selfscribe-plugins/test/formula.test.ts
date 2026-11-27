// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createFormulaClient, evaluate, parseExpr, parseFormula, solve, unitOf } from "../src/client/formula.js";
import { readAmount, sayValue } from "../src/client/odds.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createFormulaClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const shop = "# A month at the shop\nrevenue = visitors × conversion × price\nvisitors: 12,000 | people a month\nconversion: 2.5%\n> price: £40 | the average order";

describe("formula", () => {
  it("reads amounts as people write them", () => {
    expect(readAmount("12,000")).toMatchObject({ value: 12000, shown: 12000, pre: "", mult: "" });
    expect(readAmount("2.5%")).toMatchObject({ value: 0.025, shown: 2.5, mult: "%" });
    expect(readAmount("-£50k")).toMatchObject({ value: -50000, shown: -50, pre: "£", mult: "k" });
    expect(readAmount("+400k")?.value).toBe(400000);
    expect(readAmount("12 €")).toMatchObject({ value: 12, pre: "€", rest: "" });
    expect(readAmount("3 kg")).toMatchObject({ value: 3, rest: "kg" });
    expect(readAmount("a lot")).toBeNull();
    expect(readAmount("2km")).toBeNull();
  });

  it("parses and works out an expression with the usual order, brackets, powers and side-by-side products", () => {
    const run = (src: string, vars: Record<string, number> = {}) => {
      const { expr, error } = parseExpr(src);
      return expr ? evaluate(expr, (k) => vars[k] ?? NaN) : error;
    };
    expect(run("2 + 3 * 4")).toBe(14);
    expect(run("(2 + 3) × 4 ÷ 2")).toBe(10);
    expect(run("-2 ^ 2")).toBe(-4);
    expect(run("2 ^ 3 ^ 2")).toBe(512);
    expect(run("2(a + b) · unit cost", { a: 1, b: 2, "unit cost": 5 })).toBe(30);
    expect(run("10% * 200")).toBe(20);
    expect(run("1 / 0")).toBeNaN();
    expect(run("(1 + 2")).toBe("a bracket is opened and not closed");
    expect(run("1 + 2)")).toBe("a bracket is closed that was never opened");
    expect(run("2 + ")).toBe("something is missing at the end");
    expect(run("2 # 3")).toBe('"#" cannot stand in a formula');
  });

  it("reads a formula, its values, notes and a lit value", () => {
    const f = parseFormula(shop);
    expect(f.problems).toEqual([]);
    expect(f.title).toBe("A month at the shop");
    expect(f.formulas.map((x) => [x.name, x.uses])).toEqual([["revenue", ["visitors", "conversion", "price"]]]);
    expect(f.terms.map((t) => [t.name, t.amount.value, t.note, t.lit])).toEqual([
      ["visitors", 12000, "people a month", false],
      ["conversion", 0.025, "", false],
      ["price", 40, "the average order", true],
    ]);
    expect(solve(f)).toEqual({ revenue: 12000 });
    expect(solve(f, { price: 50 })).toEqual({ revenue: 15000 });
  });

  it("chains formulas and says in plain words what is missing, unused or circular", () => {
    const f = parseFormula("revenue = units * price\nprofit = revenue - Costs\nunits: 100\nprice: £3\ncosts:   £120\nspare: 4\nthis is not a line");
    expect(solve(f)).toEqual({ revenue: 300, profit: 180 });
    expect(f.problems.map((p) => [p.line, p.message])).toEqual([
      [6, '"spare" has a value but is in no formula'],
      [7, 'write a formula as  total = price * count  and a value as  price: £40  ("this is not a line" is neither)'],
    ]);
    const g = parseFormula("total = base + tip\nbase: 20");
    expect(g.problems[0]?.message).toBe('"tip" is in the formula but has no value: add a line such as  tip: 10');
    expect(parseFormula("a = b + 1\nb = a * 2").problems.map((p) => p.message)).toContain('"a" is worked out from itself, round a loop');
    expect(parseFormula("x = 1\nx: 2").problems[0]?.message).toContain("worked out by a formula");
    expect(parseFormula("p = q\nq: lots").problems[1]?.message).toBe('write a value as a number, as  q: 40  ("lots" is not one)');
  });

  it("says a result the way its terms are written", () => {
    expect(sayValue(12000, "£")).toBe("£12,000");
    expect(sayValue(12.5, "£")).toBe("£12.50");
    expect(sayValue(-30, "£")).toBe("-£30");
    expect(sayValue(0.1234, "", true)).toBe("12.34%");
    expect(sayValue(0.0125)).toBe("0.0125");
    expect(sayValue(1234567.891)).toBe("1,234,567.89");
    expect(sayValue(NaN)).toBe("?");
    // Money times a count is money; money over money is a plain number; a share of a share is a share.
    const f = parseFormula("loaves = fixed ÷ (price - cost)\nper loaf = fixed / loaves\nkept = 1 - tax\nboth = kept * kept\nfixed: £1,800\nprice: £3.20\ncost: £1.10\ntax: 20%");
    const unit = (n: string) => unitOf(f, { k: "name", n });
    expect([unit("loaves"), unit("per loaf"), unit("kept"), unit("both")]).toEqual(["", "£", "%", "%"]);
    const el = draw("loaves = fixed ÷ (price - cost)\nfixed: £1,800\nprice: £3.20\ncost: £1.10");
    expect(el.querySelector(".selfp-fml-val")?.textContent).toBe("857.14");
    expect(el.querySelector(".selfp-fml-eq")?.textContent).toBe("loaves = fixed ÷ (price − cost)");
  });

  it("draws the formula large, a card a value with its unit beside the field, and the result in the terms' currency", () => {
    const el = draw(shop);
    expect(el.classList.contains("selfp-formula")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("A month at the shop");
    const eq = el.querySelector(".selfp-fml-eq") as HTMLElement;
    expect(eq.textContent).toBe("revenue = visitors × conversion × price");
    expect(eq.getAttribute("aria-label")).toBe("revenue equals visitors times conversion times price");
    // Each name keeps one colour, in the formula and on its card.
    const colours = Array.from(eq.querySelectorAll<HTMLElement>(".selfp-fml-name")).map((n) => n.style.getPropertyValue("--fml-c"));
    expect(new Set(colours).size).toBe(4);
    expect((el.querySelector(".selfp-fml-term") as HTMLElement).style.getPropertyValue("--fml-c")).toBe(colours[1]);
    expect(texts(el, ".selfp-fml-tname")).toEqual(["visitors", "conversion", "price"]);
    expect(Array.from(el.querySelectorAll("input")).map((i) => i.value)).toEqual(["12000", "2.5", "40"]);
    expect(texts(el, ".selfp-fml-unit")).toEqual(["%", "£"]);
    expect(el.querySelector("input")?.getAttribute("aria-label")).toBe("visitors");
    expect(el.querySelectorAll("input")[2]?.getAttribute("aria-label")).toBe("price, in £");
    expect(texts(el, ".selfp-fml-note")).toEqual(["people a month", "the average order"]);
    expect(el.querySelectorAll(".selfp-fml-term.is-lit")).toHaveLength(1);
    expect(el.querySelector(".selfp-fml-val")?.textContent).toBe("£12,000");
    expect((el.querySelector(".selfp-fml-reset") as HTMLButtonElement).disabled).toBe(true);
    expect(el.querySelector(".selfp-problem")).toBeNull();
  });

  it("works the result out again when a field changes, and puts every value back as written", () => {
    const el = draw(shop);
    const [visitors, conversion] = Array.from(el.querySelectorAll("input"));
    (visitors as HTMLInputElement).value = "20000";
    visitors?.dispatchEvent(new Event("input"));
    expect(el.querySelector(".selfp-fml-val")?.textContent).toBe("£20,000");
    (conversion as HTMLInputElement).value = "3";
    conversion?.dispatchEvent(new Event("input"));
    expect(el.querySelector(".selfp-fml-val")?.textContent).toBe("£24,000");
    expect(el.querySelectorAll(".selfp-fml-term.is-changed")).toHaveLength(2);
    (conversion as HTMLInputElement).value = "";
    conversion?.dispatchEvent(new Event("input"));
    expect(el.querySelector(".selfp-fml-val")?.textContent).toBe("?");
    const reset = el.querySelector(".selfp-fml-reset") as HTMLButtonElement;
    expect(reset.disabled).toBe(false);
    reset.click();
    expect(el.querySelector(".selfp-fml-val")?.textContent).toBe("£12,000");
    expect(Array.from(el.querySelectorAll("input")).map((i) => i.value)).toEqual(["12000", "2.5", "40"]);
    expect(reset.disabled).toBe(true);
    // Nothing is written back into the text the block came from.
    expect(el.querySelector(".selfp-fml-eq")).not.toBeNull();
  });

  it("shows an earlier result in a later formula, a missing value, a power, and plain text is left alone", () => {
    const el = draw("revenue = units * price\nprofit = revenue - costs\nunits: 100\nprice: £3");
    expect(el.querySelectorAll(".selfp-fml-box")).toHaveLength(2);
    const second = el.querySelectorAll(".selfp-fml-box")[1] as Element;
    expect(texts(second, ".selfp-fml-said")).toEqual(["£300"]);
    expect(second.querySelector(".selfp-fml-term.is-missing")?.textContent).toBe("costsno value given");
    expect(texts(el, ".selfp-fml-val")).toEqual(["£300", "?"]);
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 2: "costs" is in the formula but has no value: add a line such as  costs: 10.');
    const sq = draw("area = side ^ 2\nside: 3 m");
    expect(sq.querySelector(".selfp-fml-eq sup")?.textContent).toBe("2");
    expect(sq.querySelector(".selfp-fml-val")?.textContent).toBe("9");
    expect(texts(sq, ".selfp-fml-unit")).toEqual(["m"]);
    const plainText = draw("price: £40\nvisitors: 12,000");
    expect(plainText.classList.contains("selfp-formula")).toBe(false);
    expect(plainText.textContent).toBe("price: £40\nvisitors: 12,000");
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/formula.json", "utf8")) as { examples: { body: string }[] };
    const results = meta.examples.map((e) => {
      const f = parseFormula(e.body);
      expect(f.problems).toEqual([]);
      return Object.values(solve(f)).map((v) => Math.round(v * 100) / 100);
    });
    expect(results).toEqual([[12000], [857.14], [4080, 1980, 2100]]);
  });
});
