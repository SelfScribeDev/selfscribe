// Records of other tables related to a picked one (D223), and finding a view by its name.

import { describe, expect, it } from "vitest";
import { namesOf, relatedRecords, type LinkedView } from "../src/client/view/links.js";
import type { Column, Payload, Row } from "../src/client/view/model.js";

function view(name: string, columns: Column[], cells: string[][], file: string | null = null): LinkedView {
  const p = { source: { name, file, format: "csv", body: [0, 0], view: [0, 0] }, columns, records: [], view: {} } as unknown as Payload;
  const rows: Row[] = cells.map((c, index) => ({ index, start: 0, end: 0, cells: c }));
  return { p, rows, el: {} as HTMLElement, readonly: true, pickRecord() {}, showPick() {}, windowHook: null, write: async () => {}, openSheet() {} };
}

const people = view("people", [{ name: "name", type: "text" }, { name: "team", type: "text" }], [["Ada", "north"], ["Bo", "south"]]);
const visits = view(
  "visits",
  [
    { name: "task", type: "text" },
    { name: "who", type: "choice", link: { source: "people", file: null, at: [["Ada", 0], ["Bo", 10]] } },
  ],
  [["Survey", "Ada"], ["Kiosks", "Bo"], ["Signage", "Ada"]],
);

describe("related records", () => {
  it("a person's visits: the records that point at the picked one", () => {
    expect([...relatedRecords(people, people.rows[0]!, visits)]).toEqual([0, 2]);
  });

  it("a visit's person: the record the picked one points at", () => {
    expect([...relatedRecords(visits, visits.rows[1]!, people)]).toEqual([1]);
  });

  it("nothing for tables that are not linked", () => {
    const other = view("tools", [{ name: "tool", type: "text" }], [["Ladder"]]);
    expect(relatedRecords(people, people.rows[0]!, other).size).toBe(0);
  });

  it("a view goes by its block's name, its file, and the file without .csv", () => {
    expect(namesOf(view("clients.csv", [], [], "shop.sqlite").p)).toEqual(expect.arrayContaining(["clients", "shop.sqlite/clients.csv", "shop.sqlite"]));
  });
});
