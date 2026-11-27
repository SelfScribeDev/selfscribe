// @vitest-environment happy-dom
// Places to type into and tick on a drawn form (slots.ts): each says where its text is in the
// block's source, so the editor's Write view can change the source where you type.

import { describe, expect, it } from "vitest";
import { createFillClient, parseFill } from "../src/client/fill.js";
import { cellSpans, createSheetClient, parseSheet, rowLine } from "../src/client/sheet.js";
import { sourceKept } from "../src/client/slots.js";

const draw = (plugin: "fill" | "sheet", text: string): HTMLElement => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void (plugin === "fill" ? createFillClient() : createSheetClient()).hydrate(pre, {} as never);
  return pre;
};

/** The source after writing `value` in a slot, as the editor does. */
function write(source: string, el: Element, value: string): string {
  const [a, b] = (el.getAttribute("data-self-src") ?? "").split(" ").map(Number) as [number, number];
  const flip = el.getAttribute("data-self-flip");
  if (flip !== null) return source.slice(0, a) + flip + source.slice(b);
  const blank = el.getAttribute("data-self-blank");
  const insert = value === "" ? (blank ?? "") : blank !== null ? `${el.getAttribute("data-self-pre") ?? ""}${value}${el.getAttribute("data-self-post") ?? ""}` : value;
  return source.slice(0, a) + insert + source.slice(b);
}

const slot = (el: Element, sel: string): Element => {
  const found = el.querySelector(sel);
  if (!found) throw new Error(`no ${sel}`);
  return found;
};

describe("fill: places to type into", () => {
  const src = "# Visit\nRecord no.: CW-1\n> Date in: | dd / mm / yyyy\nFrame number:\nNotes:: | 3 lines\nOutcome: [ ] Safe  [x] Not safe  [ ] Other: ___";
  it("keeps the source it was drawn from", () => {
    expect(sourceKept(draw("fill", src))).toBe(src);
  });

  it("types into an empty box after its colon, and before a hint", () => {
    const el = draw("fill", src);
    const boxes = Array.from(el.querySelectorAll(".selfp-fl-write"));
    expect(boxes.every((b) => b.hasAttribute("data-self-src"))).toBe(true);
    const frame = boxes[2] as Element;
    expect(write(src, frame, "AB12")).toContain("\nFrame number: AB12\n");
    expect(write(src, boxes[1] as Element, "3 May")).toContain("\n> Date in: 3 May | dd / mm / yyyy\n");
    expect(parseFill(write(src, frame, "AB12")).groups[0]?.items[2]).toMatchObject({ label: "Frame number", value: "AB12" });
    // Emptied again: as it was.
    expect(write(src, frame, "")).toBe(src);
  });

  it("changes a value and a label where they are written", () => {
    const el = draw("fill", src);
    const record = el.querySelectorAll(".selfp-fl-write")[0] as Element;
    expect(write(src, record, "CW-2")).toContain("Record no.: CW-2\n");
    const label = el.querySelectorAll(".selfp-fl-label")[3] as Element;
    expect(write(src, label, "Remarks")).toContain("\nRemarks:: | 3 lines\n");
    expect(write(src, slot(el, ".selfp-cap"), "Visit two")).toMatch(/^# Visit two\n/);
  });

  it("ticks and unticks a box, and fills the blank after Other", () => {
    const el = draw("fill", src);
    const opts = Array.from(el.querySelectorAll(".selfp-fl-opt"));
    expect(write(src, opts[0] as Element, "")).toMatch(/Outcome: \[x\] Safe {2}\[x\] Not safe/);
    expect(write(src, opts[1] as Element, "")).toMatch(/\[ \] Safe {2}\[ \] Not safe/);
    const gap = slot(el, ".selfp-fl-gap");
    expect(write(src, gap, "puncture")).toMatch(/\[ \] Other: puncture$/);
    expect(write(src, gap, "")).toBe(src);
  });
});

describe("sheet: places to type into", () => {
  const src = "| Check | OK | Reading | Init.\n== Wheels\nTyre | [ ] OK  [ ] Note | (psi) |\nBrakes | [x] | 12 | AB\n+ 2 rows";
  it("types into an empty cell, a cell with a hint and a written one", () => {
    const el = draw("sheet", src);
    const rows = Array.from(el.querySelectorAll("tbody tr:not(.selfp-sh-group)"));
    const tyre = Array.from((rows[0] as Element).children);
    expect(write(src, tyre[2] as Element, "32")).toContain("\nTyre | [ ] OK  [ ] Note | 32 (psi) |\n");
    expect(write(src, tyre[3] as Element, "OH")).toContain("\nTyre | [ ] OK  [ ] Note | (psi) | OH\n");
    const brakes = Array.from((rows[1] as Element).children);
    expect(write(src, brakes[2] as Element, "14")).toContain("\nBrakes | [x] | 14 | AB\n");
    const typed = parseSheet(write(src, tyre[3] as Element, "OH")).groups[0]?.rows[0]?.cells[3];
    expect(typed).toEqual({ kind: "text", text: "OH" });
  });

  it("ticks a box in a cell", () => {
    const el = draw("sheet", src);
    const opts = Array.from(el.querySelectorAll(".selfp-sh-opt"));
    expect(write(src, opts[1] as Element, "")).toContain("Tyre | [ ] OK  [x] Note |");
    expect(write(src, opts[2] as Element, "")).toContain("Brakes | [ ] | 12");
  });

  it("writes out an added row when you type in it", () => {
    const el = draw("sheet", src);
    const rows = Array.from(el.querySelectorAll("tbody tr:not(.selfp-sh-group)"));
    const second = Array.from((rows[3] as Element).children);
    const next = write(src, second[1] as Element, "yes");
    const s = parseSheet(next);
    expect(s.groups[0]?.rows.map((r) => r.cells.map((c) => (c.kind === "text" ? c.text : c.kind)).join(","))).toEqual(["Tyre,ticks,hint,blank", "Brakes,ticks,12,AB", "blank,blank,blank,blank", "blank,yes,blank,blank"]);
    expect(write(src, second[1] as Element, "")).toBe(src);
    const first = Array.from((rows[2] as Element).children);
    const one = parseSheet(write(src, first[0] as Element, "Chain"));
    expect(one.groups[0]?.rows.map((r) => r.cells[0]?.kind === "text" ? r.cells[0].text : r.cells[0]?.kind)).toEqual(["Tyre", "Brakes", "Chain", "blank"]);
  });

  it("names columns and groups where they are written", () => {
    const el = draw("sheet", src);
    expect(write(src, el.querySelectorAll("thead th")[3] as Element, "Initials")).toMatch(/^\| Check \| OK \| Reading \| Initials\n/);
    expect(write(src, slot(el, ".selfp-sh-group th"), "Wheels and tyres")).toContain("\n== Wheels and tyres\n");
  });

  it("reads cells where split does, and writes rows it reads back", () => {
    expect(cellSpans("1 | | | |", false, false).spans).toEqual([[0, 1], [4, 4], [6, 6], [7, 7]]);
    expect(cellSpans("| a | b |", true, false).spans).toEqual([[2, 3], [6, 7]]);
    for (const lead of [true, false]) {
      for (const cells of [["", "x", ""], ["1", "", ""], ["", "", ""]]) {
        const s = parseSheet(`| A | B | C\n${lead ? "| q | r | s |\n" : "q | r | s\n"}${rowLine(cells, lead)}`);
        expect(s.groups[0]?.rows[1]?.cells.map((c) => (c.kind === "text" ? c.text : ""))).toEqual(cells);
      }
    }
  });
});
