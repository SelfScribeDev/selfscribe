// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createOddsClient, parseOdds, readChance, sayMoney } from "../src/client/odds.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createOddsClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const cider = "# Launch the cider now, or wait a year\nLaunch now\n  Sells well 30%: +400k\n  Sells poorly 70%: -100k\nWait a year\n  Sells well 60%: +250k\n  Sells poorly: -50k";

describe("odds", () => {
  it("reads chances and amounts as people write them", () => {
    expect([readChance("30%"), readChance("3 in 10"), readChance("0.3"), readChance(".25"), readChance("1"), readChance("half")]).toEqual([0.3, 0.3, 0.3, 0.25, 1, null]);
    expect(sayMoney(130000, "", true, true)).toBe("+130k");
    expect(sayMoney(-1234567, "£", true)).toBe("-£1.23M");
    expect(sayMoney(950, "£", true, true)).toBe("+£950");
    expect(sayMoney(12500)).toBe("12,500");
  });

  it("reads choices, their outcomes, and works out what each is worth on average", () => {
    const o = parseOdds(cider);
    expect(o.problems).toEqual([]);
    expect(o.title).toBe("Launch the cider now, or wait a year");
    expect(o.choices.map((c) => [c.name, c.worth])).toEqual([["Launch now", 50000], ["Wait a year", 130000]]);
    expect(o.choices[0]?.kids.map((k) => [k.name, k.chance, k.pay])).toEqual([["Sells well", 0.3, 400000], ["Sells poorly", 0.7, -100000]]);
    // An outcome with no chance takes what the others leave.
    expect(o.choices[1]?.kids[1]?.chance).toBeCloseTo(0.4, 9);
    expect(o.choices[1]?.kids[1]?.chanceSaid).toBe("");
    expect(o.best).toEqual([1]);
    expect([o.pre, o.compact, o.plus]).toEqual(["", true, true]);
  });

  it("takes the chance in any of its places, and works through outcomes of outcomes and a sure payoff", () => {
    const o = parseOdds("Open a second shop: -£20k | the fit-out\n  Planning granted: 3 in 4\n    Busy (40%): £90k\n    Quiet: 60% | £10k\n  Refused 25%: £0\nStay as we are: £5k");
    expect(o.problems).toEqual([]);
    const [shop, stay] = o.choices;
    expect(shop?.note).toBe("the fit-out");
    expect(shop?.kids[0]?.kids.map((k) => [k.name, k.chance, k.pay])).toEqual([["Busy", 0.4, 90000], ["Quiet", 0.6, 10000]]);
    // 0.75 × (0.4 × 90k + 0.6 × 10k) − 20k
    expect(shop?.kids[0]?.worth).toBeCloseTo(42000, 6);
    expect(shop?.worth).toBeCloseTo(11500, 6);
    expect(stay?.worth).toBe(5000);
    expect(o.pre).toBe("£");
    expect(o.best).toEqual([0]);
  });

  it("says in plain words when chances do not add up or something is missing, and still works the rest out", () => {
    const o = parseOdds("Fly\n  On time 80%: 0\n  Late 10%: -200\nDrive\n  Fine: 0\n  Jam: -100\nTrain\n  Strike 10%\nRow\nBreaks 5%: -1k");
    expect(o.problems.map((p) => [p.line, p.message])).toEqual([
      [1, 'the chances under "Fly" add up to 90%, not 100%'],
      [4, 'give each outcome under "Drive" a chance; for now "Fine" and "Jam" share what is left'],
      [7, 'the chances under "Train" add up to 10%, not 100%'],
      [8, '"Strike" has a chance but no payoff: write it as  Strike 30%: +100k'],
      [9, '"Row" has nothing under it: indent what may happen beneath it'],
      [10, '"Breaks" is at the left, so it is a choice and has no chance: indent it under the choice it may follow'],
    ]);
    expect(o.choices.find((c) => c.name === "Fly")?.worth).toBe(-20);
    expect(o.choices.find((c) => c.name === "Drive")?.worth).toBe(-50);
  });

  it("draws a row a line on a rail, with chance, payoff and the average in columns, and the best lit", () => {
    const el = draw(cider);
    expect(el.classList.contains("selfp-odds")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Launch the cider now, or wait a year");
    expect(texts(el, ".selfp-od-head span")).toEqual(["", "", "Chance", "Payoff", "On average"]);
    const rows = Array.from(el.querySelectorAll(".selfp-od-row"));
    expect(rows.map((r) => r.getAttribute("data-depth"))).toEqual(["0", "1", "1", "0", "1", "1"]);
    expect(texts(el, ".selfp-od-num.is-chance")).toEqual(["", "30%", "70%", "", "60%", "40%"]);
    expect(texts(el, ".selfp-od-num.is-pay")).toEqual(["", "+400k", "-100k", "", "+250k", "-50k"]);
    expect(texts(el, ".selfp-od-num.is-worth")).toEqual(["+50k", "", "", "+130k", "", ""]);
    // The chance worked out from the others is set apart from the ones written.
    expect(el.querySelectorAll(".selfp-od-num.is-rest")).toHaveLength(1);
    expect(el.querySelector(".selfp-od-row.is-best .selfp-od-name")?.textContent).toBe("Wait a yearbest");
    expect(el.querySelectorAll(".selfp-od-mark.is-best")).toHaveLength(1);
    expect(rows[3]?.getAttribute("aria-label")).toBe("Wait a year, worth +130k on average, the best");
    expect(rows[1]?.getAttribute("aria-label")).toBe("Sells well, 30% chance, payoff +400k");
    expect(el.querySelector(".selfp-od-verdict")?.textContent).toBe("Wait a year is worth most on average: +130k, against +50k for Launch now.");
  });

  it("draws the rail from the depths alone: squares for choices, circles where chance decides, a line on down to the next", () => {
    const el = draw("Open a second shop\n  Planning granted 75%\n    Busy 40%: £90k\n    Quiet 60%: £10k\n  Refused 25%: £0\nStay as we are: £5k\n=> Stay for now, and ask again in spring.");
    const rails = Array.from(el.querySelectorAll(".selfp-od-rail"));
    expect(rails.map((r) => r.lastElementChild?.getAttribute("class"))).toEqual([
      "selfp-od-mark is-choice is-best",
      "selfp-od-mark is-chance",
      "selfp-od-mark is-end",
      "selfp-od-mark is-end",
      "selfp-od-mark is-end",
      "selfp-od-mark is-choice",
    ]);
    // The first choice's line runs on down to the second; the rail is as wide as the deepest row.
    expect(rails[0]?.querySelectorAll("line")).toHaveLength(1);
    expect(rails[0]?.getAttribute("width")).toBe("54");
    // A branch starts with a bend in from the level before it.
    expect(rails[1]?.querySelector("path")?.getAttribute("d")).toBe("M9 0Q9 12 23 12");
    // Each name starts just after its own mark, so the tree reads indented.
    const starts = Array.from(el.querySelectorAll(".selfp-od-name")).map((n) => /calc\((-?\d+)px/.exec(n.getAttribute("style") ?? "")?.[1]);
    expect(starts).toEqual(["-35", "-17", "1", "1", "-17", "-35"]);
    expect(texts(el, ".selfp-od-num.is-worth")).toEqual(["£31.5k", "£42k", "", "", "", "£5k"]);
    expect(el.querySelector(".selfp-od-own")?.textContent).toBe("Stay for now, and ask again in spring.");
  });

  it("names one choice's worth, and leaves a plain list alone", () => {
    const one = draw("Buy the van\n  Contract renewed 1 in 2: +30k\n  Not renewed: -8k");
    expect(one.querySelector(".selfp-od-verdict")?.textContent).toBe("On average, Buy the van is worth +11k.");
    expect(one.querySelector(".selfp-od-num.is-chance")?.textContent).toBe("");
    expect(texts(one, ".selfp-od-num.is-chance")[1]).toBe("1 in 2");
    const list = draw("Milk\nEggs\n  free range");
    expect(list.classList.contains("selfp-odds")).toBe(false);
    expect(list.textContent).toBe("Milk\nEggs\n  free range");
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/odds.json", "utf8")) as { examples: { body: string }[] };
    const worths = meta.examples.map((e) => {
      const o = parseOdds(e.body);
      expect(o.problems).toEqual([]);
      return o.choices.map((c) => Math.round(c.worth));
    });
    expect(worths).toEqual([[50000, 130000], [11500, 5000], [-8000, -9750]]);
  });
});
