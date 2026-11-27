// @vitest-environment happy-dom
// A data view's rows as a table file (M2): the columns it shows, its search, filter and sort.

import { describe, expect, it } from "vitest";
import { shownTable } from "../src/client/view/view.js";
import type { Payload } from "../src/client/view/model.js";

function payload(view: Partial<Payload["view"]> = {}): Payload {
  return {
    source: { name: "crew", file: null, format: "csv", body: [0, 0], view: [0, 0] },
    columns: [
      { name: "name", type: "text" },
      { name: "age", type: "number" },
      { name: "port", type: "text" },
    ],
    records: [
      [0, 1, "Bo", "41", "Oslo"],
      [1, 2, "Ada", "36", "Bergen"],
      [2, 3, "Cy", "29", "Oslo"],
    ],
    view: { kind: "table", by: null, group: null, sort: [], filter: [], columns: [], page: null, search: null, totals: [], title: null, ...view },
  } as Payload;
}

describe("shownTable", () => {
  it("gives every column and record in text order", () => {
    expect(shownTable(payload())).toEqual({ columns: ["name", "age", "port"], rows: [["Bo", "41", "Oslo"], ["Ada", "36", "Bergen"], ["Cy", "29", "Oslo"]] });
  });

  it("keeps the view's columns, sort and search", () => {
    const t = shownTable(payload({ columns: ["name", "age"], sort: [["age", "asc"]], search: "o" }));
    expect(t.columns).toEqual(["name", "age"]);
    expect(t.rows).toEqual([["Bo", "41"]]);
    expect(shownTable(payload({ sort: [["age", "desc"]] })).rows.map((r) => r[0])).toEqual(["Bo", "Ada", "Cy"]);
  });
});
