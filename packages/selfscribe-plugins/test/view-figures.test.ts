// How views write figures and dates, against the vectors the engine's static output is held to
// (`figures` in spec/conformance/data/vectors.json, run by data/figures.rs too): a page drawn
// without the client reads as the client draws it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { currencyOf, moneyColumns, numberLook, parseCurrency, sayNumber, totalHeading } from "../src/client/view/numbers.js";
import { parseDates, sayDate, type DateStyle } from "../src/client/view/dateshow.js";

type Total = "sum" | "avg" | "min" | "max" | null;

const { figures } = JSON.parse(readFileSync(new URL("../../../spec/conformance/data/vectors.json", import.meta.url), "utf8")) as {
  figures: {
    currencyNames: [string, string | null, string | null][];
    docCurrency: ([string, string, string[], string[]] | [string, null])[];
    money: [string, string, string[]][];
    says: [string, string[], string, string, Total, string][];
    dates: [string, DateStyle, string][];
    headings: ["count" | "sum" | "avg" | "min" | "max", string | null, string][];
    dateSettings: [string, DateStyle | null, string[] | null][];
  };
};

describe("figures, as the engine writes them on a page", () => {
  it("read a column's currency from its name", () => {
    for (const [name, sign, words] of figures.currencyNames) {
      const c = currencyOf(name);
      expect(c?.sign ?? null, name).toBe(sign);
      expect(c?.words ?? null, name).toBe(words);
    }
  });

  it("read the document's currency and the columns it names", () => {
    for (const [value, sign, withNames, without] of figures.docCurrency) {
      const c = parseCurrency(value);
      expect(c?.sign ?? null, value).toBe(sign);
      if (c) expect([c.with, c.without], value).toEqual([withNames, without]);
    }
    for (const [set, header, names] of figures.money) {
      const cols = header.split(", ").map((h) => {
        const [name = "", calc] = h.split(" = ");
        return { name, type: "number" as const, ...(calc ? { calc } : {}) };
      });
      const got = [...moneyColumns(cols, parseCurrency(set) as never)].map((i) => cols[i]?.name);
      expect(got, header).toEqual(names);
    }
  });

  it("write a figure grouped, with its currency, to its column's places", () => {
    for (const [name, values, money, text, total, want] of figures.says) {
      expect(sayNumber(text, numberLook({ name, type: "number" }, values, money), total), `${name} ${text}`).toBe(want);
    }
  });

  it("name a total by its column, as a heading writes it", () => {
    for (const [agg, words, want] of figures.headings) expect(totalHeading(agg, words), want).toBe(want);
  });

  it("write a date in the short form British English uses", () => {
    for (const [text, style, want] of figures.dates) expect(sayDate(text, style, "en-GB"), text).toBe(want);
    for (const [value, style, only] of figures.dateSettings) {
      const d = parseDates(value);
      expect(d?.style ?? null, value).toBe(style);
      if (d) expect(d.only, value).toEqual(only);
    }
  });
});
