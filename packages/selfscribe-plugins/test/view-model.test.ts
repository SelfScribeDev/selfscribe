// The view model against the engine's shared vectors (D82): typing, ordering, totals and the
// filter language must agree with selfscribe-plugins `data` (Rust), which runs the same file.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  avgDec,
  cmpDec,
  decText,
  evaluate,
  listItems,
  parseBool,
  parseDate,
  isoDate,
  civilFromDays,
  type DateVal,
  parseDec,
  parseFilter,
  sumDec,
  tableOf,
  textCmp,
  urlOk,
  type Column,
  type Dec,
} from "../src/client/view/model.js";
import { parseAmount, readDateInput, shiftDay, type Amount } from "../src/client/view/dates.js";
import { calcValue, calculator, parseCalc } from "../src/client/view/calc.js";

const vectors = JSON.parse(readFileSync(new URL("../../../spec/conformance/data/vectors.json", import.meta.url), "utf8")) as {
  numbers: [string, boolean][];
  numberOrder: [string, string][];
  numberEqual: [string, string][];
  dates: [string, number][];
  badDates: string[];
  bools: [string, boolean | null][];
  urls: [string, boolean][];
  lists: [string, string[]][];
  textOrder: [string, string][];
  sums: [string[], string][];
  avgs: [string[], string][];
  dateShifts: [string, string, string[], string | null][];
  calcs: { columns: string; records: string[][]; today: string; holidays: string[]; cases: [string, string[]][] };
  filters: { columns: string; records: string[][]; today: string; cases: [string, string[]][]; errors: [string, string][] };
};

const dec = (v: string) => parseDec(v) as Dec;

describe("typed values", () => {
  it("numbers", () => {
    for (const [v, ok] of vectors.numbers) expect(parseDec(v) !== null, v).toBe(ok);
    for (const [a, b] of vectors.numberOrder) expect(cmpDec(dec(a), dec(b)), `${a} < ${b}`).toBe(-1);
    for (const [a, b] of vectors.numberEqual) expect(cmpDec(dec(a), dec(b))).toBe(0);
    for (const [vals, want] of vectors.sums) expect(decText(sumDec(vals.map(dec)))).toBe(want);
    for (const [vals, want] of vectors.avgs) expect(decText(avgDec(vals.map(dec)) as Dec), vals.join(" ")).toBe(want);
  });
  it("dates, bools, urls, lists, text", () => {
    for (const [v, key] of vectors.dates) expect(parseDate(v)?.key, v).toBe(key);
    for (const v of vectors.badDates) expect(parseDate(v), v).toBeNull();
    for (const [v, want] of vectors.bools) expect(parseBool(v), v).toBe(want);
    for (const [v, ok] of vectors.urls) expect(urlOk(v), v).toBe(ok);
    for (const [v, items] of vectors.lists) expect(listItems(v)).toEqual(items);
    for (const [a, b] of vectors.textOrder) expect(textCmp(a, b), `${a} < ${b}`).toBe(-1);
  });
});

describe("date arithmetic (D119)", () => {
  const day = (v: string) => Math.floor((parseDate(v) as { key: number }).key / 86400000);
  it("matches the engine on the shared vectors", () => {
    for (const [start, change, holidays, want] of vectors.dateShifts) {
      const off = holidays.map(day).sort((a, b) => a - b);
      const got = shiftDay(day(start), change.startsWith("-") ? -1 : 1, parseAmount(change.slice(1)) as Amount, off);
      expect(got === null ? null : isoDate(civilFromDays(got)), `${start} ${change}`).toBe(want);
    }
  });
  it("reads what people type into a date cell", () => {
    const today = parseDate("2026-09-11") as DateVal; // a Friday
    const read = (t: string, cur: string | null = null, off: number[] = []) => readDateInput(t, cur, today, off);
    expect(read("today")).toBe("2026-09-11");
    expect(read("Tomorrow")).toBe("2026-09-12");
    expect(read("2w")).toBe("2026-09-25");
    expect(read("10wd")).toBe("2026-09-25");
    expect(read("+2d", "2026-01-30")).toBe("2026-02-01"); // a sign moves the cell's own date
    expect(read("-1m", "2026-03-31")).toBe("2026-02-28");
    expect(read("+1d", "2026-03-31T09:30")).toBe("2026-04-01T09:30"); // its time is kept
    expect(read("2d", "2026-01-30")).toBe("2026-09-13"); // no sign: from today
    expect(read("fri")).toBe("2026-09-18"); // always a day to come
    expect(read("next fri")).toBe("2026-09-18");
    expect(read("mon")).toBe("2026-09-14");
    expect(read("Sunday")).toBe("2026-09-13");
    expect(read("+1wd", null, [day("2026-09-14")])).toBe("2026-09-15");
    expect(read("2026-09-20")).toBeNull(); // already a date
    expect(read("soon")).toBeNull();
  });
});

describe("calculated columns (D120)", () => {
  const c = vectors.calcs;
  const columns: Column[] = c.columns.split(",").map((field) => {
    const [name = "", type = "text"] = field.trim().split(":");
    return { name, type: type as Column["type"] };
  });
  const day = (v: string) => Math.floor((parseDate(v) as { key: number }).key / 86400000);
  it("computes the same values as the engine", () => {
    const off = c.holidays.map(day).sort((a, b) => a - b);
    for (const [expr, want] of c.cases) {
      const e = parseCalc(expr, columns);
      if (!e) throw new Error(`${expr}: does not parse`);
      const got = c.records.map((cells) => calcValue(e, columns, cells, day(c.today), off));
      expect(got, expr).toEqual(want);
    }
  });
  it("recomputes a record in place, and keeps lookups", () => {
    const cols: Column[] = [
      ...columns,
      { name: "due", type: "date", calc: "start + 1w" },
      { name: "mail", type: "text", calc: "name.email" },
      { name: "billed", type: "number", calc: "sum(jobs.total)" },
      { name: "late", type: "bool", calc: "if(due > 2026-01-05; billed > 10)" },
    ];
    const calc = calculator(cols);
    const cells = ["a", "2026-01-01", "", "", "", "", "old", "kept@example.com", "12", ""];
    calc?.(cells, null);
    // Lookups and totals over another table keep the engine's value; later columns read them.
    expect(cells.slice(6)).toEqual(["2026-01-08", "kept@example.com", "12", "yes"]);
  });
  it("keeps the engine's totals over a table kept in a file (D270)", () => {
    const cols: Column[] = [
      { name: "player", type: "text" },
      { name: "points", type: "number", calc: 'sum("data/picks.csv".points)' },
      { name: "picks", type: "number", calc: 'count("data/picks.csv")' },
      { name: "each", type: "number", calc: "round(points / picks; 1)" },
    ];
    expect(parseCalc('avg("data/picks.csv".points)', cols)).not.toBeNull();
    const cells = ["Sam", "17", "13", ""];
    calculator(cols)?.(cells, null);
    expect(cells).toEqual(["Sam", "17", "13", "1.3"]);
  });
  it("does not parse what the engine reports", () => {
    for (const bad of ["frob(1)", "round()", "count(jobs.x)", "sum(jobs)", "'open", "if(1)", "a <", "today(1)"]) expect(parseCalc(bad, columns), bad).toBeNull();
    expect(parseCalc("if(1 < 2, 'it''s', 'no')", columns)).not.toBeNull();
  });
});

describe("the filter language", () => {
  const f = vectors.filters;
  const columns: Column[] = f.columns.split(",").map((field) => {
    const [name = "", type = "text"] = field.trim().split(":");
    const choice = /^choice\((.*)\)$/.exec(type);
    return choice ? { name, type: "choice", choices: (choice[1] ?? "").split("|") } : { name, type: type as Column["type"] };
  });
  const table = tableOf(columns);
  const today = parseDate(f.today);
  it("selects the same records as the engine", () => {
    for (const [text, want] of f.cases) {
      const parsed = parseFilter(text, table);
      if ("error" in parsed) throw new Error(`${text}: ${parsed.error}`);
      const got = f.records.filter((cells) => parsed.terms.every((c) => evaluate(c.test, cells, table, today))).map((c) => c[0]);
      expect(got, text).toEqual(want);
    }
  });
  it("reports the same errors", () => {
    for (const [text, message] of f.errors) {
      const parsed = parseFilter(text, table);
      expect("error" in parsed ? parsed.error : "", text).toBe(message);
    }
  });
});
