// @vitest-environment happy-dom
// `agenda`: a meeting's items, with each start worked out.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createAgendaClient, parseAgenda, readClock, readLength, sayClock, sayLength } from "../src/client/agenda.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createAgendaClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const board = "# Board meeting, 12 March\nstarts 09:30\nWelcome and apologies | Chair | 5 min\nMinutes of the last meeting | Chair | 10 min\n> Finance report | Ana Ruiz | 25 min | paper 3\nBreak | 15 min\nStrategy for next year | Ben Marsh | 45 min\nAny other business | 10 min";

describe("agenda", () => {
  it("reads lengths and clock times as people write them, and tells them apart", () => {
    expect(["25 min", "1 h", "1h 30", "1h30", "45", "1.5 hours", "90 minutes", "2 hrs"].map(readLength)).toEqual([25, 60, 90, 90, 45, 90, 90, 120]);
    expect(["Chair", "paper 3", "10:15", "", "0"].map(readLength)).toEqual([null, null, null, null, null]);
    expect(["10:15", "10.15", "2pm", "9.30 am", "at 14:00", "noon"].map(readClock)).toEqual([615, 615, 840, 570, 840, 720]);
    // A bare number is a length, never a time.
    expect(readClock("45")).toBeNull();
    expect([sayClock(570), sayClock(570, true), sayClock(840, true), sayClock(1500)]).toEqual(["09:30", "9.30am", "2pm", "01:00"]);
    expect([sayLength(25), sayLength(60), sayLength(95), sayLength(95, true)]).toEqual(["25 min", "1 h", "1 h 35 min", "1 hour 35 minutes"]);
  });

  it("works out each start from the start and the lengths before it, and numbers all but the breaks", () => {
    const a = parseAgenda(board);
    expect(a.problems).toEqual([]);
    expect(a.title).toBe("Board meeting, 12 March");
    expect(a.items.map((i) => [i.title, i.who, i.length, sayClock(i.start as number), i.number])).toEqual([
      ["Welcome and apologies", "Chair", 5, "09:30", 1],
      ["Minutes of the last meeting", "Chair", 10, "09:35", 2],
      ["Finance report", "Ana Ruiz", 25, "09:45", 3],
      ["Break", "", 15, "10:10", 0],
      ["Strategy for next year", "Ben Marsh", 45, "10:25", 4],
      ["Any other business", "", 10, "11:10", 5],
    ]);
    expect(a.items[2]?.note).toBe("paper 3");
    expect(a.items[2]?.lit).toBe(true);
    expect(sayClock(a.end as number)).toBe("11:20");
    expect(a.total).toBe(110);
  });

  it("takes cells in any order, and other ways of saying when it starts", () => {
    const a = parseAgenda("start: 9.30am\nFinance report | 25 min | Ana Ruiz | paper 3\nCoffee break | 15");
    expect(a.start).toBe(570);
    expect(a.twelve).toBe(true);
    expect([a.items[0]?.who, a.items[0]?.note, a.items[0]?.length]).toEqual(["Ana Ruiz", "paper 3", 25]);
    expect(a.items[1]?.isBreak).toBe(true);
    expect(parseAgenda("from 2pm\nTalk | 1 h").start).toBe(840);
    expect(parseAgenda("Starts at 14:00\nTalk | 1 h").start).toBe(840);
    // Not a time, and not about starting: an item of its own.
    expect(parseAgenda("From the chair | 5 min").items[0]?.title).toBe("From the chair");
  });

  it("shows free time before a set time, and flags a set time the items before it run past", () => {
    const a = parseAgenda("starts 09:30\nWelcome | 20 min\nTalk | 10:00 | 30 min\nFinance report | 10:15 | 25 min\nClose");
    expect(a.items[1]?.free).toBe(10);
    expect(a.items[1]?.start).toBe(600);
    expect(a.items[2]?.clash).toBe("Finance report is set for 10:15, but the items before it run to 10:30");
    expect(a.items[2]?.start).toBe(630);
    // The last item needs no length; the end is when it starts.
    expect(sayClock(a.end as number)).toBe("10:55");
    expect(a.total).toBe(85);
    expect(a.problems).toEqual([]);
  });

  it("says what it cannot read in plain words, and keeps the rest", () => {
    const a = parseAgenda("starts soon at 9:3x\nWelcome | 5 min | 10 min\nTalk | Ana\n| 5 min\nQuestions | 5 min\nTea | 10:00 | 11:00 | 15 min\nEnd | 5 min");
    expect(a.problems.map((p) => p.line)).toEqual([1, 2, 3, 4, 6]);
    expect(a.problems[0]?.message).toBe('"soon at 9:3x" is not a time: write  starts 09:30  or  starts 2pm');
    expect(a.problems[1]?.message).toBe('"Welcome" has two lengths, 5 min and "10 min": keep one');
    expect(a.problems[2]?.message).toBe('"Talk" has no length: add one, like  Talk | 15 min');
    expect(a.problems[3]?.message).toContain("give the item a title");
    expect(a.problems[4]?.message).toContain('"Tea" has two times');
    expect(a.items.map((i) => i.title)).toEqual(["Welcome", "Talk", "Questions", "Tea", "End"]);
    // Without a start, the clock begins at the first set time.
    expect(a.items.map((i) => i.start)).toEqual([null, null, null, 600, 615]);
  });

  it("draws a row an item with its time, number, who and length, and the end and total under it", () => {
    const el = draw(board);
    expect(el.classList.contains("selfp-agenda")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Board meeting, 12 March");
    expect(texts(el, ".selfp-ag-time")).toEqual(["09:30", "09:35", "09:45", "10:10", "10:25", "11:10"]);
    expect(texts(el, ".selfp-ag-num")).toEqual(["1", "2", "3", "", "4", "5"]);
    expect(texts(el, ".selfp-ag-len")).toEqual(["5 min", "10 min", "25 min", "15 min", "45 min", "10 min"]);
    expect(el.querySelector(".selfp-ag-row.is-break .selfp-ag-title")?.textContent).toBe("Break");
    expect(el.querySelectorAll(".selfp-ag-row.is-lit")).toHaveLength(1);
    // The bar's width is the item's share of the longest.
    const bars = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ag-bar")).map((b) => b.style.width);
    expect([bars[2], bars[4]]).toEqual(["56%", "100%"]);
    const third = el.querySelectorAll(".selfp-ag-row")[2] as Element;
    expect(third.getAttribute("role")).toBe("listitem");
    expect(third.getAttribute("aria-label")).toBe("09:45, item 3, Finance report, Ana Ruiz, 25 minutes. paper 3");
    expect(el.querySelector(".selfp-ag-foot")?.textContent).toBe("Ends at 11:20, 1 h 50 min in all");
  });

  it("draws free time and a clash, and with no start only the lengths and a total", () => {
    const el = draw("from 9am\nWelcome | 20 min\nLunch | 12:30 | 45 min\nAudit | 12:00 | 1 h");
    expect(texts(el, ".selfp-ag-row.is-free .selfp-ag-title")).toEqual(["Free time"]);
    expect(texts(el, ".selfp-ag-time")).toEqual(["9am", "9.20am", "12.30pm", "1.15pm"]);
    expect(el.querySelector(".is-clash .selfp-ag-clash")?.textContent).toBe("Audit is set for 12pm, but the items before it run to 1.15pm");
    expect(el.querySelector(".selfp-ag-foot")?.textContent).toBe("Ends at 2.15pm, 5 h 15 min in all, 3 h 10 min of it free");
    const plain = draw("Map the problem | whole team | 1 h\nBreak | 15");
    expect(plain.querySelector(".selfp-ag-time")).toBeNull();
    expect(plain.querySelector(".selfp-ag-list.is-timed")).toBeNull();
    expect(plain.querySelector(".selfp-ag-foot")?.textContent).toBe("1 h 15 min in all");
  });

  it("with times approximate, keeps only the times written and works out no other", () => {
    const src = "# Induction day\nstarts 09:00\ntimes are approximate\nWelcome | Site manager | covers: fire exits, toilets\n10:30 | Site walk | covers: the yard and the loading bay\nForklift basics | Tom Hale\nLunch | 45 min\n2pm | Questions";
    const a = parseAgenda(src);
    expect(a.problems).toEqual([]);
    expect(a.approximate).toBe(true);
    expect(a.items.map((i) => [i.title, i.who, i.note, i.start, i.length, i.number])).toEqual([
      ["Welcome", "Site manager", "covers: fire exits, toilets", 540, null, 1],
      ["Site walk", "", "covers: the yard and the loading bay", 630, null, 2],
      ["Forklift basics", "Tom Hale", "", null, null, 3],
      ["Lunch", "", "", null, 45, 0],
      ["Questions", "", "", 840, null, 4],
    ]);
    expect([a.end, a.total, a.items.some((i) => i.free || i.clash)]).toEqual([null, 0, false]);
    expect(["approximate", "Approx.", "Times are approximate", "approximate times"].map((w) => parseAgenda(`${w}\nTalk`).approximate)).toEqual([true, true, true, true]);
  });

  it("draws approximate times as written, a break's length, and a note in place of the end and total", () => {
    const el = draw("approximate\nWelcome | Chair\n10:30 | Site walk | covers: the yard\nLunch | 12:30 | 45 min\nClose");
    expect(texts(el, ".selfp-ag-time")).toEqual(["", "10:30", "12:30", ""]);
    expect(texts(el, ".selfp-ag-len")).toEqual(["", "", "45 min", ""]);
    expect(el.querySelector(".selfp-ag-bar")).toBeNull();
    expect(el.querySelector(".selfp-ag-note")?.textContent).toBe("covers: the yard");
    expect(texts(el, ".selfp-ag-foot")).toEqual(["Times are approximate."]);
    // Without the line, a time first still pins the item, and the rest is worked out.
    const exact = parseAgenda("10:30 | Site walk | 30 min\nClose | 5 min");
    expect(exact.items.map((i) => [i.title, sayClock(i.start as number)])).toEqual([["Site walk", "10:30"], ["Close", "11:00"]]);
  });

  it("leaves the numbers off when asked, and draws a cell in square brackets as a label", () => {
    const a = parseAgenda("times are approximate\nno numbers\n09:00 | Site walk | [Training] | Site manager\nLunch | 45 min\nClose");
    expect(a.numbered).toBe(false);
    expect(a.items.map((i) => [i.title, i.number, i.tag, i.who])).toEqual([["Site walk", 0, "Training", "Site manager"], ["Lunch", 0, "", ""], ["Close", 0, "", ""]]);
    const el = draw("no numbers\nSite walk | [Training] | 30 min\nClose | 5 min");
    expect(texts(el, ".selfp-ag-num")).toEqual(["", ""]);
    expect(texts(el, ".selfp-ag-tag")).toEqual(["Training"]);
    expect(el.querySelector(".selfp-ag-list")?.classList.contains("is-plain")).toBe(true);
    expect(el.querySelector(".selfp-ag-row")?.getAttribute("aria-label")).toBe("Site walk, Training, 30 minutes");
  });

  it("leaves text with no items alone, and every example reads without a problem", () => {
    expect(draw("# Just a title").classList.contains("selfp-agenda")).toBe(false);
    expect(draw("starts 09:30").classList.contains("selfp-agenda")).toBe(false);
    const meta = JSON.parse(readFileSync("blocks-meta/agenda.json", "utf8")) as { examples: { body: string }[] };
    for (const ex of meta.examples) {
      const a = parseAgenda(ex.body);
      expect(a.problems).toEqual([]);
      expect(a.items.length).toBeGreaterThan(3);
    }
  });
});
