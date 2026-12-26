// @vitest-environment happy-dom
// A document's sums work together (D285): names across blocks and sentences, totals of tables,
// numbers of other documents, and all of it following a change.

import { afterEach, describe, expect, it } from "vitest";
import { hydrate, registerPlugin } from "selfscribe/client";
import { calcChanged, calcDocIn, calcReader, linkedNumbers, provideCalcDocs, type CalcDoc, type CalcHost } from "../src/client/calc-doc.js";
import { createCalcClient, evaluateSheet, formatValue, tokenize, type CalcValue } from "../src/client/calc.js";
import { scopeOf, solve, valueIn } from "../src/client/calc-scope.js";

const table = (name: string, columns: { name: string; type: string; calc?: string }[], records: (string | number)[][]): string =>
  `<div data-self-plugin="view"><script type="application/json" class="self-view-data">${JSON.stringify({ source: { name }, columns, records })}</script></div>`;
const block = (text: string): string => `<div data-self-plugin="calc">${text}</div>`;
const inline = (text: string): string => `<p>x <span kind="inline" data-self-plugin="calc">${text}</span> y</p>`;
const doc = (html: string, currency?: string): CalcDoc => calcReader(document)([{ html }], currency);
const none = (name: string): never => {
  throw new Error(name);
};
const say = (v: CalcValue | undefined): string => (v ? formatValue(v) : "?");
const wait = (): Promise<void> => new Promise((r) => setTimeout(r, 60));

const BILLS = table("bills", [{ name: "item", type: "text" }, { name: "amount", type: "number" }, { name: "paid", type: "bool" }], [
  [0, 1, "Rent", "900.00", "yes"],
  [2, 3, "Water", "41.20", "no"],
  [4, 5, "Later", "", "no"],
]);

afterEach(() => {
  provideCalcDocs(null);
  document.body.innerHTML = "";
});

describe("names across a document", () => {
  it("reach the blocks above and below, the nearest above first, and never their own block", () => {
    const d = doc(block("left = income - rent") + block("income £2,000 =\nrent £900 =") + block("rent = rent + £50"));
    const s = solve(d, none);
    expect(say(s.names.get("left"))).toBe("£1,100");
    // The last block's rent is made from the one above it, once.
    expect(say(s.names.get("rent"))).toBe("£950");
  });

  it("stay unknown when they need each other", () => {
    const d = doc(block("a = b + 1") + block("b = a + 1"));
    const s = solve(d, none);
    expect(s.names.size).toBe(0);
    expect(evaluateSheet("a = b + 1", scopeOf(d, s.reach(0), none)).lines[0]?.error).toBe("Unknown name “b”");
  });

  it("leave `sum =` to the lines above it", () => {
    const d = doc(block("a 1 =\nb 2 =\nsum =") + block("c 10 =\nsum ="));
    const s = solve(d, none);
    expect(evaluateSheet("c 10 =\nsum =", scopeOf(d, s.reach(1), none)).lines[1]?.result).toBe("10");
  });
});

describe("tables", () => {
  const d = doc(BILLS + table("plan", [{ name: "still to pay", type: "number" }, { name: "cost (€)", type: "number" }], [[0, 1, "5", "2.50"]]));
  const at = (sum: string, from = d): string => {
    const l = evaluateSheet(`x = ${sum}`, scopeOf(from, new Map(), none)).lines[0];
    return l?.error ?? l?.result ?? "";
  };
  it("add up, average, count and pick from a column", () => {
    expect(at("sum(bills.amount)")).toBe("941.2");
    expect(at("avg(bills.amount) * 2")).toBe("941.2");
    expect(at("max(bills.amount) - min(bills.amount)")).toBe("858.8");
    expect(at("count(bills)")).toBe("3");
    expect(at("count(bills.amount)")).toBe("2");
    expect(at("sum(plan.still to pay)")).toBe("5");
    expect(at("sum(plan.cost)")).toBe("€2.50");
  });
  it("carry the document's currency on money", () => {
    expect(at("sum(bills.amount)", doc(BILLS, "£"))).toBe("£941.20");
    expect(at("count(bills)", doc(BILLS, "£"))).toBe("3");
  });
  it("say what is missing", () => {
    expect(at("sum(bils.amount)")).toBe("No table “bils” here");
    expect(at("sum(bills.amont)")).toBe("“bills” has no column “amont”");
    expect(at("sum(bills.item)")).toBe("“item” holds no numbers");
  });
  it("leave the plain functions alone", () => {
    expect(at("min(3, 5) + max(1, 2)")).toBe("5");
  });
});

describe("other documents", () => {
  const budget = doc(BILLS + block("income £2,000 =\nleft each month = income - sum(bills.amount)"), "£");
  const other = (name: string, what: string): CalcValue => {
    if (name.toLowerCase() !== "budget" && name !== "2026-budget") throw new Error(name);
    return valueIn(budget, name, what, none);
  };
  const at = (sum: string): string => {
    const l = evaluateSheet(`x = ${sum}`, scopeOf(doc(""), new Map(), other)).lines[0];
    return l?.error ?? l?.result ?? "";
  };
  it("give their names and their tables' totals", () => {
    expect(at("budget: left each month * 12")).toBe("£12,705.60");
    expect(at("Budget: sum(bills.amount)")).toBe("£941.20");
    expect(at("10% of budget: income")).toBe("£200");
    expect(at("£5 + budget: income / 2")).toBe("£1,005");
    expect(at("[[2026-budget]] income")).toBe("£2,000");
    expect(at('"2026-budget": income')).toBe("£2,000");
    expect(at("budget: lft")).toBe("“budget” has no number called “lft”");
  });
  it("read as one part of a sum", () => {
    expect(tokenize("a + my budget: left each month * 2").map((t) => t.t)).toEqual(["word", "op", "doc", "op", "num"]);
  });
});

describe("on the page", () => {
  registerPlugin(createCalcClient());
  const show = async (html: string): Promise<HTMLElement> => {
    const root = document.createElement("div");
    root.innerHTML = html;
    document.body.append(root);
    await hydrate(root);
    await wait();
    return root;
  };
  const results = (root: Element): string[] => Array.from(root.querySelectorAll("output")).map((o) => o.textContent ?? "");

  it("a sentence uses a result further down", async () => {
    const root = await show(inline("left * 2") + block("left = 10 - 3"));
    expect(results(root)).toEqual(["14", "7"]);
  });

  it("a page without a host is read as it stands, drawn blocks and all", async () => {
    const root = await show(block("left = 10 - 3") + BILLS);
    expect(calcDocIn(root).sums).toEqual([{ text: "left = 10 - 3", inline: false }]);
    expect([...calcDocIn(root).tables.keys()]).toEqual(["bills"]);
  });

  it("moving a slider moves the sentence and the other block with it, before it is let go", async () => {
    const root = await show(inline("twice + 1") + block("n [10] 0 to 100 by 5") + block("twice = n * 2"));
    expect(results(root)).toEqual(["21", "20"]);
    const slider = root.querySelector("input[type=range]") as HTMLInputElement;
    slider.value = "40";
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    await wait();
    expect(results(root)).toEqual(["81", "80"]);
  });

  it("follows another document, says while it is read, and links its name", async () => {
    let them: CalcDoc | "loading" | null = "loading";
    const host: CalcHost = { docOf: () => null, other: (name) => (name === "budget" ? them : null), hrefOf: (name) => `${name}.self` };
    provideCalcDocs(host);
    const root = await show(block("x = budget: left") + inline("gone: left"));
    expect(root.querySelector(".selfp-calc-note")?.textContent).toBe("Reading budget…");
    expect(root.querySelector("a.self-wikilink")?.getAttribute("href")).toBe("budget.self");
    expect(root.querySelector('[kind="inline"]')?.getAttribute("title")).toBe("No document “gone” here");
    them = doc(block("left £70 ="));
    calcChanged();
    await wait();
    expect(results(root)[0]).toBe("£70");
    expect(linkedNumbers("x = Budget:  left")).toEqual({ "budget: left": { value: "70", unit: "£", pct: false } });
  });

  it("two documents that need each other stop with a reason", async () => {
    const a = doc(block("mine = b: yours"));
    const b = doc(block("yours = a: mine"));
    provideCalcDocs({ docOf: () => a, other: (name) => (name === "a" ? a : name === "b" ? b : null) });
    const root = await show(block("mine = b: yours"));
    expect(root.querySelector(".selfp-calc-note")?.textContent).toMatch(/has no number called “yours”/);
  });

  it("a document can say its own name", async () => {
    const a = doc(block("left £5 =") + inline("budget: left"));
    provideCalcDocs({ docOf: () => a, other: () => a });
    const root = await show(inline("budget: left"));
    expect(results(root)).toEqual(["£5"]);
  });

  it("a file that travels alone uses the numbers it kept", async () => {
    provideCalcDocs({ docOf: () => null, frozen: { "budget: left": { value: "12.5", unit: "£", pct: false } } });
    const root = await show(inline("Budget: left"));
    expect(results(root)).toEqual(["£12.50"]);
  });
});
