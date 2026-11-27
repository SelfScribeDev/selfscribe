// @vitest-environment happy-dom
// `spans`: things that last, on one time line.

import { describe, expect, it } from "vitest";
import { createSpansClient, dayOf, drawSpans, lasting, monthOf, parseSpans, readDate, ticksFor } from "../src/client/spans.js";

const TODAY = "2026-11-23";
const reigns = "# Who was on the throne\nVictoria: 1837 to 1901\nEdward VII: 1901 to 1910\nGeorge V: 1910 to 1936\n> Elizabeth II: 1952 to 2022\nCharles III: 2022 to now";
const drawn = (text: string) => {
  const el = document.createElement("pre");
  drawSpans(document, el, parseSpans(text, TODAY));
  return el;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const today = dayOf(2026, 10, 23);

describe("spans", () => {
  it("reads names, dates, a lit row and an end that is now", () => {
    const sp = parseSpans(reigns, TODAY);
    expect(sp.problems).toEqual([]);
    expect(sp.title).toBe("Who was on the throne");
    expect(sp.rows.map((r) => [r.name, r.said, r.lit, r.ongoing])).toEqual([
      ["Victoria", "1837 to 1901", false, false],
      ["Edward VII", "1901 to 1910", false, false],
      ["George V", "1910 to 1936", false, false],
      ["Elizabeth II", "1952 to 2022", true, false],
      ["Charles III", "2022 to now", false, true],
    ]);
    // A year is a moment: one reign ends where the next begins.
    expect(sp.rows[0]?.to).toBe(sp.rows[1]?.from);
    expect(lasting((sp.rows[0]?.to ?? 0) - (sp.rows[0]?.from ?? 0))).toBe("64 years");
    expect(sp.rows[4]?.to).toBe(today + 1);
  });

  it("reads a date as people write it, and refuses what is not one", () => {
    const at = (t: string) => readDate(t, today);
    expect(at("1837")).toMatchObject({ grain: "year", begin: dayOf(1837, 0), finish: dayOf(1838, 0) });
    for (const t of ["2024-03", "Mar 2024", "march 2024", "MARCH, 2024", "2024/3"]) expect(at(t)).toMatchObject({ grain: "month", begin: dayOf(2024, 2), finish: dayOf(2024, 3) });
    for (const t of ["2024-03-15", "15 Mar 2024", "15th March 2024", "March 15, 2024"]) expect(at(t)).toMatchObject({ grain: "day", begin: dayOf(2024, 2, 15) });
    expect(at("Today")).toMatchObject({ said: "today", begin: today });
    for (const t of ["2024-13", "31 Feb 2024", "soon", "Mar", "29 Feb 2023"]) expect(at(t)).toBeNull();
    expect(readDate("Mar", today, 2024)?.begin).toBe(dayOf(2024, 2));
    expect(monthOf("Sept")).toBe(8);
    expect(monthOf("ma")).toBe(-1);
  });

  it("takes every way of writing a range, and runs a month or a day to its end", () => {
    const sp = parseSpans("A: 1837-1901\nB: 1837 – 1901\nC: Mar to May 2024\nD: 2024-03 - 2024-05\nE: since 2022\nF: 2022 onwards\nG: 15 Mar 2024 to 14 Mar 2025\nLaunch: 2024-06-01", TODAY);
    expect(sp.problems).toEqual([]);
    const [a, b, c, d, e, f, g, point] = sp.rows;
    expect([a?.from, a?.to]).toEqual([dayOf(1837, 0), dayOf(1901, 0)]);
    expect([b?.from, b?.to]).toEqual([a?.from, a?.to]);
    // March, April and May: the year is borrowed from the end.
    expect([c?.from, c?.to]).toEqual([dayOf(2024, 2), dayOf(2024, 5)]);
    expect([d?.from, d?.to]).toEqual([c?.from, c?.to]);
    expect([e?.said, e?.ongoing, f?.to]).toEqual(["2022 to now", true, today + 1]);
    expect(lasting((g?.to ?? 0) - (g?.from ?? 0))).toBe("1 year");
    expect([point?.point, point?.from, point?.to]).toEqual([true, dayOf(2024, 5), dayOf(2024, 5)]);
  });

  it("puts indented lines under a heading that ends in a colon", () => {
    const sp = parseSpans("Tudors:\n  Henry VII: 1485 to 1509\n  Henry VIII: 1509 to 1547\nStuarts:\n  James I: 1603 to 1625\nCromwell: 1653 to 1658\nEmpty:", TODAY);
    expect(sp.groups).toEqual(["Tudors", "Stuarts", "Empty"]);
    expect(sp.rows.map((r) => [r.name, r.group])).toEqual([["Henry VII", 0], ["Henry VIII", 0], ["James I", 1], ["Cromwell", -1]]);
    expect(sp.problems).toEqual([{ line: 7, message: '"Empty" has no dates: write  Empty: 1990 to 2000, or indent the lines that belong under it' }]);
  });

  it("says in plain words what it could not read, and draws the rest", () => {
    const sp = parseSpans("Good: 2001 to 2004\nBackwards: 1910 to 1901\nOdd: 1999 to whenever\nno colon at all", TODAY);
    expect(sp.rows.map((r) => r.name)).toEqual(["Good"]);
    expect(sp.problems.map((p) => p.line)).toEqual([2, 3, 4]);
    expect(sp.problems[0]?.message).toBe('"Backwards" ends (1901) before it starts (1910): put the earlier date first');
    expect(sp.problems[1]?.message).toContain('"whenever" is not a date: write a year (1837)');
    expect(sp.problems[2]?.message).toContain('("no colon at all" has no dates after a colon)');
    const el = drawn("Good: 2001 to 2004\nBackwards: 1910 to 1901\nOdd: 1999 to whenever");
    expect(el.querySelectorAll(".selfp-sp-row")).toHaveLength(1);
    expect(el.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 2: .*\(1 more\)$/);
  });

  it("chooses round marks by the length of the whole: half-centuries, months, Mondays", () => {
    expect(parseSpans(reigns, TODAY).ticks.map((t) => t.label)).toEqual(["1850", "1900", "1950", "2000"]);
    expect(ticksFor(dayOf(2024, 0), dayOf(2024, 11, 31)).map((t) => t.label)).toEqual(["2024", "Mar", "May", "Jul", "Sep", "Nov"]);
    expect(ticksFor(dayOf(2024, 1, 10), dayOf(2024, 5, 20)).map((t) => t.label)).toEqual(["Mar 2024", "Apr", "May", "Jun"]);
    expect(ticksFor(dayOf(2024, 2, 1), dayOf(2024, 2, 22)).map((t) => t.label)).toEqual(["4 Mar", "11 Mar", "18 Mar"]);
  });

  it("draws a row a thing, its bar where it falls and its dates as written", () => {
    const el = drawn(reigns);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Who was on the throne");
    expect(texts(el, ".selfp-sp-name")).toEqual(["Victoria", "Edward VII", "George V", "Elizabeth II", "Charles III"]);
    expect(texts(el, ".selfp-sp-said")).toEqual(["1837 to 1901", "1901 to 1910", "1910 to 1936", "1952 to 2022", "2022 to now"]);
    const bars = Array.from(el.querySelectorAll<HTMLElement>(".selfp-sp-bar"));
    const lefts = bars.map((b) => parseFloat(b.style.left));
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    expect(lefts[0]).toBeCloseTo(1.92, 1);
    // Victoria's bar ends where Edward's begins.
    expect(lefts[0] as number + parseFloat(bars[0]?.style.width ?? "")).toBeCloseTo(lefts[1] as number, 1);
    expect(bars[4]?.classList.contains("is-open")).toBe(true);
    expect(el.querySelector(".selfp-sp-grid.has-lit .selfp-sp-row.is-lit")?.getAttribute("aria-label")).toBe("Elizabeth II: 1952 to 2022, 70 years");
    expect(el.querySelectorAll(".selfp-sp-row")[4]?.getAttribute("aria-label")).toBe("Charles III: 2022 to now, 5 years so far");
    expect(texts(el, ".selfp-sp-tick")).toEqual(["1850", "1900", "1950", "2000"]);
    // Every row sits under the same marks.
    expect(el.querySelectorAll(".selfp-sp-row .selfp-sp-line")).toHaveLength(20);
  });

  it("draws a group as a heading in one colour, a moment as a diamond, and a note under the name", () => {
    const el = drawn("# Phases\nBuild:\n  Design: Mar 2024 to May 2024 | two people\n  Code: Jun 2024 to Sep 2024\nLaunch: 2024-10-01");
    expect(texts(el, ".selfp-sp-hname")).toEqual(["Build"]);
    const rows = Array.from(el.querySelectorAll<HTMLElement>(".selfp-sp-row"));
    expect(rows.map((r) => r.style.getPropertyValue("--sp-c"))).toEqual(["#2f6fde", "#2f6fde", "#1f9d6b"]);
    expect(rows[0]?.getAttribute("aria-label")).toBe("Build, Design: Mar 2024 to May 2024, 3 months. two people");
    expect(rows[0]?.querySelector(".selfp-sp-note")?.textContent).toBe("two people");
    expect(rows[2]?.querySelector(".selfp-sp-dia")).not.toBeNull();
    expect(rows[2]?.getAttribute("aria-label")).toBe("Launch: 2024-10-01");
  });

  it("leaves text with no dates alone", () => {
    const pre = document.createElement("pre");
    pre.textContent = "Just some words\nand: more words";
    void createSpansClient().hydrate(pre, {} as never);
    expect(pre.classList.contains("selfp-spans")).toBe(false);
    expect(pre.textContent).toBe("Just some words\nand: more words");
    const good = document.createElement("pre");
    good.textContent = reigns;
    void createSpansClient().hydrate(good, {} as never);
    expect(good.classList.contains("selfp-spans")).toBe(true);
    expect(good.getAttribute("contenteditable")).toBe("false");
  });
});
