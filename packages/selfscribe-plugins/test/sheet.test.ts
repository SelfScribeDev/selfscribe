// @vitest-environment happy-dom
// `sheet`: a ruled table to fill in by hand.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CSS } from "../src/client/sheet.css.js";
import { cellOf, createSheetClient, parseSheet } from "../src/client/sheet.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createSheetClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const readings = "# Key readings\n| Reading | From | Value | OK\nwidths: 50% 10% 25% 15%\n== Empty\nSmallest gap at the top, empty | 2.1 | (mm) | [ ]\n> Platform level, worst corner | 2.2 | (mm) | [ ]\n== With the car\nTouched in the forced test? | 3.13 | [ ] No  [ ] Yes |\n+ 4 rows";

describe("sheet, what a form needs beyond plain cells", () => {
  it("repeats the row above, tick boxes and all", () => {
    const s = parseSheet("| Date | Checked | Result\n(dd/mm) | [ ] | [ ] Pass  [ ] Fail\n+ 3 rows like above\n+ 1 rows");
    const rows = s.groups[0]?.rows ?? [];
    expect(rows.map((r) => r.cells.map((c) => c.kind).join(","))).toEqual([...Array(4).fill("hint,ticks,ticks"), "blank,blank,blank"]);
    expect(parseSheet("| A | B\n+ 2 rows like above").problems[0]?.message).toContain('"like above" has no row above it');
  });

  it("reads a bar at the start as an empty first cell, unless every row starts with one", () => {
    const kinds = (text: string) => (parseSheet(text).groups[0]?.rows ?? []).map((r) => r.cells.map((c) => (c.kind === "text" ? c.text : c.kind)).join(","));
    expect(kinds("| A | B | C\none | two | three\n| x | y")).toEqual(["one,two,three", "blank,x,y"]);
    expect(kinds("| A | B | C\n| one | two | three |\n| x | y |")).toEqual(["one,two,three", "x,y,blank"]);
  });

  it("joins a cell to the one on its left, and expands a run of numbered columns", () => {
    const s = parseSheet("dense\n| Check | 1..5\nArea clear | [ ] | < | < | [ ] | [ ]");
    expect(s.columns).toEqual(["Check", "1", "2", "3", "4", "5"]);
    expect(s.dense).toBe(true);
    const el = draw("dense\n| Check | 1..5\nArea clear | [ ] | < | < | [ ] | [ ]");
    const cells = Array.from(el.querySelectorAll("tbody td"));
    expect(cells.map((c) => c.getAttribute("colspan"))).toEqual([null, "3", null, null]);
    expect(el.querySelector("table")?.classList.contains("is-dense")).toBe(true);
    expect(parseSheet("| Day | 1..400").columns).toEqual(["Day", "1..400"]);
  });

  it("adds a row an item of a list, blank or like the row above, and keeps each item as written", () => {
    const cells = (text: string) => (parseSheet(text).groups[0]?.rows ?? []).map((r) => r.cells.map((c) => (c.kind === "text" ? c.text : c.kind)).join(","));
    expect(cells("| Check | Done | Notes\n+ rows for: Area clear · No oil leaks · Locks")).toEqual(["Area clear,blank,blank", "No oil leaks,blank,blank", "Locks,blank,blank"]);
    expect(cells("| Check | Done | Notes\n(what) | [ ] | (mm)\n+ rows for: 1 Area clear · 2 Locks like above")).toEqual(["hint,ticks,hint", "1 Area clear,ticks,hint", "2 Locks,ticks,hint"]);
    // A semicolon splits a list with no middle dot; empty items are dropped.
    expect(cells("| Check | Done\n+ rows for: Doors; Exits;  ; Alarm")).toEqual(["Doors,blank", "Exits,blank", "Alarm,blank"]);
    // A list line is not a row: rows written Markdown's way, each starting with a bar, still read so.
    expect(cells("| A | B\n+ rows for: x · y\n| z | q |")).toEqual(["x,blank", "y,blank", "z,q"]);
    // "1 Area clear" is words, kept whole; a list of bare numbers is a numbered column.
    expect(parseSheet("| Check | Done\n+ rows for: 1 Area clear · 2 Locks").numbered).toBe(false);
    expect(parseSheet("| No. | Check\n+ rows for: 1 · 2 · 3").numbered).toBe(true);
  });

  it("says what is missing when a list is empty or was never filled in", () => {
    const s = parseSheet("| Check | Done\n+ rows for:\n+ rows for: {{checks}} like above\n+ rows for: A · B like above");
    expect(s.problems.map((p) => [p.line, p.message])).toEqual([
      [2, 'there is no list after "+ rows for:": write its items split by a middle dot, like  + rows for: Area clear · No oil leaks · Locks'],
      [3, 'the list {{checks}} after "+ rows for:" was not filled in: set it in the document\'s settings (set checks A · B · C), or write the items here, like  + rows for: Area clear · No oil leaks · Locks'],
      [3, '"like above" has no row above it to copy: write the row first, then  + rows for: … like above'],
      [4, '"like above" has no row above it to copy: write the row first, then  + rows for: … like above'],
    ]);
    // What could be read is still drawn: the two items, with blank cells.
    expect(s.groups[0]?.rows.map((r) => r.cells.map((c) => c.kind).join(","))).toEqual(["text,blank", "text,blank"]);
    expect(parseSheet(`| Check\n+ rows for: ${Array.from({ length: 120 }, (_, i) => `Item ${i}`).join(" · ")}`).problems[0]?.message).toBe("120 rows is more than a sheet holds: add 100 at most");
  });

  it("makes a column an item of a list in the header, and says when the list is missing", () => {
    expect(parseSheet("| Check | each: Mon · Tue · Wed | Initials").columns).toEqual(["Check", "Mon", "Tue", "Wed", "Initials"]);
    expect(parseSheet("| Bike | each: Blue Tern; Red Kite").columns).toEqual(["Bike", "Blue Tern", "Red Kite"]);
    const s = parseSheet("# Week\n| Check | each: {{days}}\nArea clear");
    expect(s.columns).toEqual(["Check", ""]);
    expect(s.problems).toEqual([{ line: 2, message: 'the list {{days}} after "each:" was not filled in: set it in the document\'s settings (set days A · B · C), or write the items here, like  each: Mon · Tue · Wed' }]);
    expect(parseSheet("| Check | each:").problems[0]?.message).toBe('there is no list after "each:": write its items split by a middle dot, like  each: Mon · Tue · Wed');
  });

  it("marks a sheet for a page turned sideways, and changes nothing else", () => {
    const src = "landscape\n| Check | 1..31\nArea clear";
    expect(parseSheet(src).landscape).toBe(true);
    expect(parseSheet(src).problems).toEqual([]);
    const el = draw(src);
    expect(el.getAttribute("data-self-page")).toBe("landscape");
    expect(el.querySelector("table")?.className).toBe("selfp-sh-table");
    expect(draw("| Check\nArea clear").hasAttribute("data-self-page")).toBe(false);
  });

  it("styles every cell through the block's class written twice, to outrank a folder's own table rules", () => {
    const rules = CSS.replace(/@media[^{]*\{/g, "").split("}").map((r) => r.split("{")[0]?.trim() ?? "").filter(Boolean);
    const cells = rules.flatMap((r) => r.split(",")).filter((sel) => /\b(td|th|tr)\b/.test(sel));
    expect(cells.length).toBeGreaterThan(10);
    for (const sel of cells) expect(sel.trim().startsWith(".selfp-sheet.selfp-sheet .selfp-sh-table")).toBe(true);
    expect(CSS).not.toContain("!important");
    // The reset names the type, colour, case, spacing, background and alignment of a cell.
    const reset = /\.selfp-sheet\.selfp-sheet \.selfp-sh-table tbody tr td\{([^}]*)\}/.exec(CSS)?.[1] ?? "";
    for (const p of ["font:inherit", "letter-spacing:inherit", "text-transform:inherit", "color:inherit", "background:none", "vertical-align:middle"]) expect(reset).toContain(p);
  });

  it("draws bold, a link, a blank and a small second line in a cell, as text and never as markup", () => {
    const paths = draw("| What\n[the log](../forms/log.self#week) and [data](JavaScript:x) and [odd](data:text/html,x)");
    expect(Array.from(paths.querySelectorAll("a")).map((a) => a.getAttribute("href"))).toEqual(["../forms/log.self#week"]);
    // An address with spaces in it, as written or in angle brackets.
    const spaced = draw("| What\n[the book](Lift Log Book.self) and [the list](<Forms/Actions List.self#open>) and (not a link)");
    expect(Array.from(spaced.querySelectorAll("a")).map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["the book", "Lift Log Book.self"], ["the list", "Forms/Actions List.self#open"]]);
    expect(spaced.querySelector("tbody tr")?.getAttribute("aria-label")).toBe("What: the book and the list and (not a link)");
    const el = draw("| What | Where\n**Guard** in place // check both sides | [the manual](https://example.org/m), page ___\n<b>x</b> | [bad](javascript:alert(1))");
    const first = el.querySelector("tbody td") as HTMLElement;
    expect(first.querySelector("b")?.textContent).toBe("Guard");
    expect(first.querySelector(".selfp-sh-sub")?.textContent).toBe("check both sides");
    expect(Array.from(el.querySelectorAll("a")).map((a) => a.getAttribute("href"))).toEqual(["https://example.org/m"]);
    expect(el.querySelectorAll(".selfp-sh-gap")).toHaveLength(1);
    expect(el.querySelectorAll("tbody b")).toHaveLength(1);
    expect(el.querySelector("tbody tr")?.getAttribute("aria-label")).toBe("What: Guard in place, check both sides; Where: the manual, page blank");
  });
});

describe("sheet", () => {
  it("tells a blank, a hint, a tick box, tick options and text apart", () => {
    expect(["", "___", "(mm)", "( dd/mm )", "[ ]", "[x]", "[ ] No  [x] Yes", "2.1", "mm", "(mm) extra"].map(cellOf)).toEqual([
      { kind: "blank" },
      { kind: "blank" },
      { kind: "hint", text: "mm" },
      { kind: "hint", text: "dd/mm" },
      { kind: "ticks", text: "", options: [{ text: "", ticked: false }] },
      { kind: "ticks", text: "", options: [{ text: "", ticked: true }] },
      { kind: "ticks", text: "", options: [{ text: "No", ticked: false }, { text: "Yes", ticked: true }] },
      { kind: "text", text: "2.1" },
      // A bare unit is printed as text: only a cell in brackets is a hint.
      { kind: "text", text: "mm" },
      { kind: "text", text: "(mm) extra" },
    ]);
  });

  it("reads the header, the widths, the groups, the rows and the blank rows added", () => {
    const s = parseSheet(readings);
    expect(s.problems).toEqual([]);
    expect(s.title).toBe("Key readings");
    expect(s.columns).toEqual(["Reading", "From", "Value", "OK"]);
    expect(s.widths).toEqual([50, 10, 25, 15]);
    expect(s.groups.map((g) => [g.name, g.rows.length])).toEqual([["Empty", 2], ["With the car", 5]]);
    const touched = s.groups[1]?.rows[0];
    expect(touched?.cells.map((c) => c.kind)).toEqual(["text", "text", "ticks", "blank"]);
    expect(s.groups[0]?.rows.map((r) => r.lit)).toEqual([false, true]);
    expect(s.groups[1]?.rows.slice(1).every((r) => r.cells.every((c) => c.kind === "blank") && !r.tall)).toBe(true);
    expect(s.numbered).toBe(false);
  });

  it("shares what is left among columns not given, wide taking two shares, and a first column of numbers is narrow", () => {
    expect(parseSheet("| A | B | C | D\nwidths: 40% wide").widths).toEqual([40, 30, 15, 15]);
    expect(parseSheet("| A | B | C\nwidths: narrow").widths).toEqual([8, 46, 46]);
    const log = parseSheet("| No. | Check | Done\nwidths: - wide narrow\n1 | Doors | [ ]\n2 | Routes\n+ 2 rows tall\ntall");
    expect(log.numbered).toBe(true);
    expect(log.widths).toEqual([8, 84, 8]);
    expect(log.tall).toBe(true);
    expect(log.groups[0]?.rows.map((r) => r.tall)).toEqual([false, false, true, true]);
  });

  it("says what it cannot read in plain words, and keeps the rest", () => {
    const s = parseSheet("A row before the header | 1\n| Reading | Value\n|---|---|\nGap | (mm) | [ ] | spare\nwidths: 70% 50%\n== Stops\n+ 500 rows\n== Empty group\n== Last\n  Level  |");
    expect(s.problems.map((p) => p.line)).toEqual([1, 4, 5, 7, 8]);
    expect(s.problems[0]?.message).toContain('start with a line naming the columns, each after a bar, like  | Reading | Value | OK  ("A row before the header | 1" comes before it)');
    expect(s.problems[1]?.message).toBe('the row "Gap" has 4 cells and the header 2: join two cells or add a column to the header');
    expect(s.problems[2]?.message).toBe("the widths come to 120%: make them add up to 100% or less");
    expect(s.problems[3]?.message).toBe("500 rows is more than a sheet holds: add 100 at most");
    expect(s.problems[4]?.message).toBe('the group "Empty group" has no rows under it: add rows, or  + 3 rows  for blank ones');
    expect(s.widths).toEqual([]);
    expect(s.groups.map((g) => [g.name, g.rows.length])).toEqual([["", 1], ["Stops", 100], ["Empty group", 0], ["Last", 1]]);
    // The extra cells are dropped; the row keeps its first two.
    expect(s.groups[0]?.rows[0]?.cells).toEqual([{ kind: "text", text: "Gap" }, { kind: "hint", text: "mm" }]);
  });

  it("draws a real table header, group rows across it, and each kind of cell", () => {
    const el = draw(readings);
    expect(el.classList.contains("selfp-sheet")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Key readings");
    expect(Array.from(el.querySelectorAll("thead th")).map((th) => [th.textContent, th.getAttribute("scope")])).toEqual([["Reading", "col"], ["From", "col"], ["Value", "col"], ["OK", "col"]]);
    expect(Array.from(el.querySelectorAll("col")).map((c) => (c as HTMLElement).style.width)).toEqual(["50%", "10%", "25%", "15%"]);
    expect(el.querySelector("table")?.className).toBe("selfp-sh-table is-fixed");
    expect(Array.from(el.querySelectorAll(".selfp-sh-group th")).map((th) => [th.textContent, th.getAttribute("colspan"), th.getAttribute("scope")])).toEqual([["Empty", "4", "rowgroup"], ["With the car", "4", "rowgroup"]]);
    expect(el.querySelectorAll("tbody")).toHaveLength(2);
    expect(el.querySelectorAll("tbody tr:not(.selfp-sh-group)")).toHaveLength(7);
    const first = el.querySelector("tbody tr:not(.selfp-sh-group)") as Element;
    expect(Array.from(first.children).map((td) => td.className)).toEqual(["is-text", "is-text", "is-hint", "is-box"]);
    expect(first.querySelector(".selfp-sh-hint")?.textContent).toBe("mm");
    expect(first.getAttribute("aria-label")).toBe("Reading: Smallest gap at the top, empty; From: 2.1; Value: blank, mm; OK: tick box not ticked");
    expect(el.querySelectorAll("tr.is-lit")).toHaveLength(1);
    const touched = el.querySelectorAll(".selfp-sh-part")[1]?.querySelectorAll("tr")[1] as Element;
    expect(texts(touched, ".selfp-sh-opt")).toEqual(["No", "Yes"]);
    expect(Array.from(touched.querySelectorAll(".selfp-sh-opt")).map((o) => o.getAttribute("aria-label"))).toEqual(["No, not ticked", "Yes, not ticked"]);
    expect(el.querySelector(".selfp-sh-wrap")?.getAttribute("tabindex")).toBe("0");
  });

  it("sets a first column of numbers to the right, and marks tall rows", () => {
    const el = draw("| No. | Check | Done\n1 | Fire doors close | [x]\n12 | Exits clear | [ ]\ntall");
    expect(texts(el, "td.is-num")).toEqual(["1", "12"]);
    expect(el.querySelector("thead th")?.className).toBe("is-num");
    expect(el.querySelector("table")?.classList.contains("is-tall")).toBe(true);
    expect(el.querySelector("table")?.classList.contains("is-fixed")).toBe(false);
    expect(texts(el, ".selfp-sh-tick")).toEqual(["✓", ""]);
  });

  it("leaves text with no header alone, and every example reads without a problem", () => {
    for (const plain of ["# Just a title", "Gap | 2.1 | mm", "|", "tall"]) expect(draw(plain).classList.contains("selfp-sheet")).toBe(false);
    // A header alone is a sheet with one blank row.
    expect(draw("| Date | Reading").querySelectorAll("tbody td.is-blank")).toHaveLength(2);
    const meta = JSON.parse(readFileSync("blocks-meta/sheet.json", "utf8")) as { examples: { body: string }[] };
    for (const ex of meta.examples) {
      const s = parseSheet(ex.body);
      expect(s.problems).toEqual([]);
      expect(s.groups.flatMap((g) => g.rows).length).toBeGreaterThan(4);
    }
    // Each piece of syntax added for lists and pages is shown in an example.
    const bodies = meta.examples.map((e) => e.body).join("\n");
    for (const shown of [/^\+ rows for: .* like above$/m, /^\+ rows for: (?!.*like above)/m, /\| each: /, /^landscape$/m]) expect(bodies).toMatch(shown);
  });
});
