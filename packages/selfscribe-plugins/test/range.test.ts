// @vitest-environment happy-dom
// `range`: values against their bands, a row each, the band each falls in named.

import { describe, expect, it } from "vitest";
import { createRangeClient, parseBand, parseRange } from "../src/client/range.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createRangeClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const left = (el: Element | null | undefined) => parseFloat((el as HTMLElement | null)?.style.left ?? "NaN");

const blood = "# Blood test, 3 March\nPotassium: 5.9 mmol/L | low < 3.5 | normal 3.5 to 5.1 | high > 5.1\nSodium: 139 mmol/L | low < 135 | normal 135 to 145 | high > 145\n> Glucose, fasting: 6.4 mmol/L | normal 3.9 to 5.5 | ~ raised 5.6 to 6.9 | - diabetic > 7 | before breakfast";

describe("range", () => {
  it("reads bands written in each of the ways people write them", () => {
    expect(parseBand("normal 3.5 to 5.1")).toMatchObject({ name: "normal", lo: 3.5, hi: 5.1, state: "plain", marked: false });
    expect(parseBand("3.5-5.1")).toMatchObject({ name: "3.5 to 5.1", lo: 3.5, hi: 5.1 });
    expect(parseBand("low < 3.5")).toMatchObject({ name: "low", lo: -Infinity, hi: 3.5, hiIn: false });
    expect(parseBand("very low below 2")).toMatchObject({ name: "very low", hi: 2 });
    expect(parseBand("overweight >= 25")).toMatchObject({ name: "overweight", lo: 25, loIn: true });
    expect(parseBand("- freezing < -5 °C")).toMatchObject({ name: "freezing", hi: -5, state: "bad", marked: true });
    expect(parseBand("+ fine")).toBeNull();
  });

  it("reads each measure, its value, bands in order, the band it falls in and its track", () => {
    const r = parseRange(blood);
    expect(r.problems).toEqual([]);
    expect(r.title).toBe("Blood test, 3 March");
    expect(r.rows.map((x) => [x.name, x.value, x.said, x.lit])).toEqual([
      ["Potassium", 5.9, "5.9 mmol/L", false],
      ["Sodium", 139, "139 mmol/L", false],
      ["Glucose, fasting", 6.4, "6.4 mmol/L", true],
    ]);
    const k = r.rows[0];
    expect(k?.bands.map((b) => [b.name, b.state])).toEqual([["low", "warn"], ["normal", "good"], ["high", "warn"]]);
    expect(k?.bands[k.at]?.name).toBe("high");
    // Open bands reach 40% of the closed span beyond it, and further for a value past them.
    expect(k?.lo).toBeCloseTo(2.86, 5);
    expect(k?.hi).toBeCloseTo(6.1304, 5);
    expect(r.rows[1]?.bands[r.rows[1].at]?.name).toBe("normal");
    // Marked bands keep their marks; one left unmarked is plain.
    expect(r.rows[2]?.bands.map((b) => b.state)).toEqual(["plain", "warn", "bad"]);
    expect(r.rows[2]?.note).toBe("before breakfast");
    // A last cell that is not a band is a note, numbers and all; one between bands is a problem.
    expect(parseRange("Iron: 20 | normal 10 to 30 | taken at 8 am").rows[0]?.note).toBe("taken at 8 am");
  });

  it("goes good, warning, bad from the middle out, and puts a value on an edge in the band that holds it", () => {
    const r = parseRange("BMI: 25 | very low < 16 | low 16 to 18.5 | healthy 18.5 to 24.9 | over 25 to 30 | obese > 30");
    expect(r.rows[0]?.bands.map((b) => b.state)).toEqual(["bad", "warn", "good", "warn", "bad"]);
    expect(r.rows[0]?.bands[r.rows[0].at]?.name).toBe("over");
    const e = parseRange("Score: 50 | fail < 50 | pass from 50");
    expect(e.rows[0]?.bands.map((b) => b.state)).toEqual(["plain", "plain"]);
    expect(e.rows[0]?.bands[e.rows[0].at]?.name).toBe("pass");
  });

  it("says what it cannot read, and still draws the rest", () => {
    const r = parseRange("  Sodium :  139 | low < 135 | normal 135 to 145  \nPotassium: high | normal 3.5 to 5.1\nIron: 20 | lots of it | normal 10 to 30\nZinc: 12\nJust a line");
    expect(r.rows.map((x) => x.name)).toEqual(["Sodium", "Iron"]);
    expect(r.problems.map((p) => p.line)).toEqual([2, 3, 4, 5]);
    expect(r.problems[0]?.message).toContain('"high" is not a value');
    expect(r.problems[1]?.message).toContain('"lots of it" is not a band');
    expect(r.problems[2]?.message).toContain('"Zinc" has no bands');
    expect(r.problems[3]?.message).toContain('("Just a line" has no value after a colon)');
  });

  it("draws a banded track for each measure, the pin at the value and the band named beside it", () => {
    const el = draw(blood);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Blood test, 3 March");
    const rows = Array.from(el.querySelectorAll(".selfp-rg-row"));
    expect(rows.map((r) => r.className)).toEqual(["selfp-rg-row is-warn", "selfp-rg-row is-good", "selfp-rg-row is-warn is-lit"]);
    expect(texts(el, ".selfp-rg-which")).toEqual(["high", "normal", "raised"]);
    expect(texts(el, ".selfp-rg-said")).toEqual(["5.9 mmol/L", "139 mmol/L", "6.4 mmol/L"]);
    const k = rows[0] as Element;
    expect(Array.from(k.querySelectorAll(".selfp-rg-band")).map((b) => b.className)).toEqual(["selfp-rg-band is-warn", "selfp-rg-band is-good", "selfp-rg-band is-warn is-here"]);
    expect(left(k.querySelector(".selfp-rg-pin"))).toBeCloseTo(((5.9 - 2.86) / (6.1304 - 2.86)) * 100, 2);
    expect(texts(k, ".selfp-rg-edge")).toEqual(["3.5", "5.1"]);
    expect(k.getAttribute("aria-label")).toBe("Potassium: 5.9 mmol/L, high (a warning). Bands: low under 3.5, normal 3.5 to 5.1, high over 5.1");
  });

  it("writes a band's name in it only where there is room", () => {
    const el = draw("Bridge clearance: 4.1 m | too low for lorries < 4 | fine 4 to 5.5 | tall > 5.5");
    expect(texts(el, ".selfp-rg-band")).toEqual(["", "fine", "tall"]);
    expect(el.querySelector(".selfp-rg-band")?.getAttribute("title")).toBe("too low for lorries");
  });

  it("leaves text with no values and bands alone", () => {
    expect(draw("A note about tests.").classList.contains("selfp-range")).toBe(false);
    expect(draw("Zinc: 12").classList.contains("selfp-range")).toBe(false);
  });
});
