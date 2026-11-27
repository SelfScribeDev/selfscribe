// Dates written as links to other dates (D225): reading them, saying them, and writing a link
// again after a drag (a new gap, a new length) in the unit it had.

import { describe, expect, it } from "vitest";
import { linkSays, linkText, parseLink, relink, workDaysBetween } from "../src/client/view/dates.js";
import { accepts, daysFromCivil, rowsOf, type Column, type Payload } from "../src/client/view/model.js";

const day = (y: number, m: number, d: number) => daysFromCivil(y, m, d);

describe("date links", () => {
  it("reads the forms the engine reads", () => {
    expect(parseLink("+4wd")).toEqual({ after: false, sign: 1, amount: { n: 4, unit: "wd" } });
    expect(parseLink("-1w")).toEqual({ after: false, sign: -1, amount: { n: 1, unit: "w" } });
    expect(parseLink("&")).toEqual({ after: true, sign: 1, amount: { n: 0, unit: "d" } });
    expect(parseLink("& + 2d")).toEqual({ after: true, sign: 1, amount: { n: 2, unit: "d" } });
    expect(parseLink("&-1")).toEqual({ after: true, sign: -1, amount: { n: 1, unit: "d" } });
    expect(parseLink("4wd")).toBeNull();
    expect(parseLink("2026-01-01")).toBeNull();
    expect(parseLink("&x")).toBeNull();
    expect(linkText({ after: true, sign: 1, amount: { n: 0, unit: "d" } })).toBe("&");
    expect(linkText({ after: true, sign: -1, amount: { n: 2, unit: "wd" } })).toBe("&-2wd");
  });

  it("says what a link means", () => {
    expect(linkSays("&")).toBe("The day after what it waits for ends.");
    expect(linkSays("&+2wd")).toBe("2 working days after what it waits for ends.");
    expect(linkSays("&-1d")).toBe("Overlaps what it waits for by 1 day.");
    expect(linkSays("+4wd")).toBe("4 working days after the date it counts from.");
  });

  it("counts working days both ways", () => {
    // Monday 2026-06-01 to Friday 2026-06-05: four working days on; to the next Monday, five.
    expect(workDaysBetween(day(2026, 6, 1), day(2026, 6, 5))).toBe(4);
    expect(workDaysBetween(day(2026, 6, 1), day(2026, 6, 8))).toBe(5);
    expect(workDaysBetween(day(2026, 6, 8), day(2026, 6, 1))).toBe(-5);
    expect(workDaysBetween(day(2026, 6, 1), day(2026, 6, 5), [day(2026, 6, 3)])).toBe(3);
  });

  it("writes a link again for a new day, in the unit it had", () => {
    const mon = day(2026, 6, 1);
    // An end four working days after the start, dragged to the next Tuesday: six.
    expect(relink(parseLink("+4wd")!, mon, day(2026, 6, 9))).toBe("+6wd");
    // Dragged onto a Saturday, working days cannot say it.
    expect(relink(parseLink("+4wd")!, mon, day(2026, 6, 6))).toBeNull();
    expect(relink(parseLink("+3d")!, mon, day(2026, 6, 6))).toBe("+5d");
    expect(relink(parseLink("+1w")!, mon, day(2026, 6, 15))).toBe("+2w");
    expect(relink(parseLink("+1w")!, mon, day(2026, 6, 10))).toBe("+9d");
    // After what it waits for (ended Friday 5 June): the next day is `&`, two later `&+2d`.
    const fri = day(2026, 6, 5);
    expect(relink(parseLink("&+3d")!, fri, day(2026, 6, 6))).toBe("&");
    expect(relink(parseLink("&")!, fri, day(2026, 6, 8))).toBe("&+2d");
    expect(relink(parseLink("&")!, fri, day(2026, 6, 4))).toBe("&-2d");
    // In working days the next is Monday: Wednesday is two on.
    expect(relink(parseLink("&+1wd")!, fri, day(2026, 6, 10))).toBe("&+2wd");
  });

  it("reads, says and writes start-to-start links", () => {
    expect(parseLink("&s")).toEqual({ after: true, start: true, sign: 1, amount: { n: 0, unit: "d" } });
    expect(parseLink("&S+2wd")).toEqual({ after: true, start: true, sign: 1, amount: { n: 2, unit: "wd" } });
    expect(linkSays("&s")).toBe("The day what it waits for starts.");
    expect(linkSays("&s+2d")).toBe("2 days after what it waits for starts.");
    const mon = day(2026, 6, 1);
    expect(relink(parseLink("&s")!, mon, day(2026, 6, 3))).toBe("&s+2d");
    expect(relink(parseLink("&s+1wd")!, mon, day(2026, 6, 8))).toBe("&s+5wd");
    expect(relink(parseLink("&s+3d")!, mon, mon)).toBe("&s");
  });

  it("a date column takes a link, and the rows know what was written", () => {
    const col: Column = { name: "end", type: "date" };
    expect(accepts(col, "&+2d")).toBe(true);
    expect(accepts(col, "+4wd")).toBe(true);
    expect(accepts(col, "soon")).toBe(false);
    const p = { source: { name: "t", file: null, format: "csv", body: [0, 0], view: [0, 0] }, columns: [{ name: "task", type: "text" }, col], records: [[0, 5, "A", "2026-06-05"]], view: {}, linked: [[0, 1, "+4wd"]] } as unknown as Payload;
    expect(rowsOf(p)[0]?.linked?.get(1)).toBe("+4wd");
  });
});
