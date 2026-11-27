// @vitest-environment happy-dom
// `waterfall`: a start, the steps up and down from it, and where it ends.

import { describe, expect, it } from "vitest";
import { createWaterfallClient, parseWaterfall, readAmount, sayAmount, styleOf } from "../src/client/waterfall.js";

const pay = "# From salary to take-home\nSalary: £4,200\nIncome tax: -640\nNational insurance: -310\n> Pension: -210 | 5% of pay\nBonus: +150\n= Take-home";

describe("a bridge of costs", () => {
  it("is marked so a fall reads as good news, and the word is not taken for a row", () => {
    const w = parseWaterfall("costs\nPlanned: £430k\nPiling early: -£26k\nSurvey: +£14k\n= Spent");
    expect(w.problems).toEqual([]);
    expect(w.costs).toBe(true);
    expect(w.rows.map((r) => r.name)).toEqual(["Planned", "Piling early", "Survey", "Spent"]);
    expect(w.rows[3]?.to).toBe(418000);
    // A row that only starts with the word is still a row.
    expect(parseWaterfall("Costs: 10\nMore: +2").rows.map((r) => r.name)).toEqual(["Costs", "More"]);
    expect(parseWaterfall("Sales: 10\nWages: -2").costs).toBeUndefined();
  });
});

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createWaterfallClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const lefts = (el: Element, sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel)).map((n) => parseFloat(n.style.left));

describe("waterfall amounts", () => {
  it("reads amounts as people write them, and says them back in the same style", () => {
    expect(readAmount("£4,200")).toMatchObject({ value: 4200, pre: "£", signed: false });
    expect(readAmount("-£640")?.value).toBe(-640);
    expect(readAmount("£-640")?.value).toBe(-640);
    expect(readAmount("− 12.5")).toMatchObject({ value: -12.5, places: 1, signed: true });
    expect(readAmount("+2.5M")).toMatchObject({ value: 2500000, short: true });
    expect(readAmount("1bn")?.value).toBe(1e9);
    expect(readAmount("3 kWh")).toMatchObject({ value: 3, post: "kWh" });
    expect(readAmount("35%")).toMatchObject({ value: 35, post: "%" });
    expect(readAmount("12 to 15")).toBeNull();
    expect(readAmount("lots")).toBeNull();
    const st = styleOf([readAmount("£4,200"), readAmount("-640")].map((a) => a as never));
    expect(sayAmount(3190, st)).toBe("£3,190");
    expect(sayAmount(-640, st, true)).toBe("−£640");
    expect(sayAmount(150, st, true)).toBe("+£150");
    expect(sayAmount(1800, styleOf([{ pre: "", post: "", short: true, places: 0 }]))).toBe("1.8k");
    expect(sayAmount(12.5, styleOf([{ pre: "", post: "%", short: false, places: 1 }]))).toBe("12.5%");
  });
});

describe("waterfall", () => {
  it("reads a start, signed steps, a lit step with a note, and a total at the running sum", () => {
    const w = parseWaterfall(pay);
    expect(w.problems).toEqual([]);
    expect(w.title).toBe("From salary to take-home");
    expect(w.rows.map((r) => [r.name, r.kind, r.from, r.to])).toEqual([
      ["Salary", "start", 0, 4200],
      ["Income tax", "step", 4200, 3560],
      ["National insurance", "step", 3560, 3250],
      ["Pension", "step", 3250, 3040],
      ["Bonus", "step", 3040, 3190],
      ["Take-home", "total", 0, 3190],
    ]);
    expect(w.rows[3]).toMatchObject({ lit: true, note: "5% of pay" });
    expect([w.lo, w.hi]).toEqual([0, 4200]);
  });

  it("checks a total that is written out, within its rounding, and allows subtotals", () => {
    const w = parseWaterfall("Revenue: 1,000\nCost of sales: -400\n= Gross profit: 600\nRent: -250\n= Profit: 300\n= Check: 3,190");
    expect(w.rows.filter((r) => r.kind === "total").map((r) => r.to)).toEqual([600, 350, 350]);
    expect(w.problems.map((p) => p.line)).toEqual([5, 6]);
    expect(w.problems[0]?.message).toBe('"Profit" is written as 300, but the lines above it come to 350');
    // 2.24 written to one place is 2.2, but not 2.3.
    expect(parseWaterfall("a: 1.24\nb: 1\n= c: 2.2").problems).toEqual([]);
    expect(parseWaterfall("a: 1.24\nb: 1\n= c: 2.3").problems).toHaveLength(1);
  });

  it("is forgiving: no sign is a rise, odd spacing reads, bad lines become plain problems", () => {
    const w = parseWaterfall("\n  Opening stock  :   120\nDelivered:30\nSold: -95\nbroken line\nLost: some\n=   \n");
    expect(w.rows.map((r) => [r.name, r.to])).toEqual([["Opening stock", 120], ["Delivered", 150], ["Sold", 55], ["Total", 55]]);
    expect(w.problems.map((p) => p.message)).toEqual([
      'write a step as  Name: -300  ("broken line" has no amount after a colon)',
      '"some" is not an amount: write it as 1,200, -300 or +45',
    ]);
    expect(parseWaterfall("= Total\nA: 5").problems[0]?.message).toContain("a total needs a start above it");
  });

  it("handles amounts that cross nought, with the scale reaching below it", () => {
    const w = parseWaterfall("Cash: 200\nRefit: -500\nGrant: +150\n= Year end");
    expect(w.rows.map((r) => r.to)).toEqual([200, -300, -150, -150]);
    expect([w.lo, w.hi]).toEqual([-300, 200]);
    const el = draw("Cash: 200\nRefit: -500\nGrant: +150\n= Year end");
    // Nought sits three fifths along every track.
    expect(lefts(el, ".selfp-wf-zero")).toEqual([60, 60, 60, 60]);
    const bars = Array.from(el.querySelectorAll<HTMLElement>(".selfp-wf-bar")).map((b) => [parseFloat(b.style.left), parseFloat(b.style.width)]);
    expect(bars).toEqual([[60, 40], [0, 100], [0, 30], [30, 30]]);
    expect(texts(el, ".selfp-wf-said")).toEqual(["200", "−500", "+150", "−150"]);
    const bakery = parseWaterfall("Sales: £182k\nFlour: -61k\nWages: -74k\n= Gross profit: £47k\nRent: -22k\nOven: -18k\nEnergy: -9.5k\n= Profit: -£2.5k");
    expect(bakery.problems).toEqual([]);
    expect(bakery.rows.map((r) => sayAmount(r.to, bakery.style))).toEqual(["£182k", "£121k", "£47k", "£47k", "£25k", "£7k", "−£2.5k", "−£2.5k"]);
  });

  it("draws a row a line with the bars floating, joined, and coloured by way", () => {
    const el = draw(pay);
    expect(el.classList.contains("selfp-waterfall")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("From salary to take-home");
    expect(texts(el, ".selfp-wf-label")).toEqual(["Salary", "Income tax", "National insurance", "Pension", "Bonus", "Take-home"]);
    expect(texts(el, ".selfp-wf-said")).toEqual(["£4,200", "−£640", "−£310", "−£210", "+£150", "£3,190"]);
    expect(el.querySelectorAll(".selfp-wf-row.is-down")).toHaveLength(3);
    expect(el.querySelectorAll(".selfp-wf-row.is-up")).toHaveLength(1);
    expect(el.querySelector(".selfp-wf-list.has-lit .selfp-wf-row.is-lit .selfp-wf-note")?.textContent).toBe("5% of pay");
    // Each join out of a row meets the join into the next at the same place.
    const outs = lefts(el, ".selfp-wf-join.is-out");
    const ins = lefts(el, ".selfp-wf-join.is-in");
    expect(outs).toEqual(ins);
    expect(ins[0]).toBe(100);
    expect(el.querySelector(".selfp-wf-zero")).toBeNull();
  });

  it("says each row in words, and leaves text that is not a waterfall alone", () => {
    const el = draw(`${pay}\n=> Tax and insurance take a fifth of the salary.`);
    const labels = Array.from(el.querySelectorAll(".selfp-wf-row")).map((r) => r.getAttribute("aria-label"));
    expect(labels[0]).toBe("Salary: starts at £4,200");
    expect(labels[1]).toBe("Income tax: down £640, to £3,560");
    expect(labels[3]).toBe("Pension: down £210, to £3,040. 5% of pay");
    expect(labels[5]).toBe("Take-home: £3,190 in all");
    expect(el.querySelector(".selfp-wf-list")?.getAttribute("role")).toBe("list");
    expect(el.querySelector(".selfp-wf-verdict")?.textContent).toBe("Tax and insurance take a fifth of the salary.");
    const plain = draw("Just a sentence about money.");
    expect(plain.classList.contains("selfp-waterfall")).toBe(false);
    expect(plain.textContent).toBe("Just a sentence about money.");
  });
});
