// @vitest-environment happy-dom
// `fill`: boxes to write in by hand, and tick boxes.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CSS } from "../src/client/fill.css.js";
import { createFillClient, isUnit, parseFill, ticksOf, type FillBox, type FillTicks } from "../src/client/fill.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createFillClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const sketch = "Record no.: THJ-IVR-01\nDate of visit: | dd / mm / yyyy\nLast examination: | dd / mm / yyyy\nClient and site:: Northgate Storage, Mill Road\nSerial no.:\nRated load: 3,500 kg\nNotes::: \nWhich lifts this applies to:::: ";
const boxes = (src: string) => parseFill(src).groups.flatMap((g) => g.items).filter((i): i is FillBox => i.kind === "box");

describe("fill", () => {
  it("reads each box's label, value and hint, and its width and height from the colons", () => {
    const f = parseFill(sketch);
    expect(f.problems).toEqual([]);
    expect(boxes(sketch).map((b) => [b.label, b.value, b.hint, b.wide, b.lines])).toEqual([
      ["Record no.", "THJ-IVR-01", "", false, 1],
      ["Date of visit", "", "dd / mm / yyyy", false, 1],
      ["Last examination", "", "dd / mm / yyyy", false, 1],
      ["Client and site", "Northgate Storage, Mill Road", "", true, 1],
      ["Serial no.", "", "", false, 1],
      ["Rated load", "3,500 kg", "", false, 1],
      ["Notes", "", "", true, 3],
      ["Which lifts this applies to", "", "", true, 6],
    ]);
  });

  it("takes a height in lines from a cell, and keeps times and web addresses in a value", () => {
    expect(boxes("Notes:: | 4 lines\nRemarks: | 2 lines | kg\nWork:: | 2 line").map((b) => [b.wide, b.lines, b.hint])).toEqual([[true, 4, ""], [false, 2, "kg"], [true, 2, ""]]);
    expect(boxes("Arrived: 10:30\nSite: https://example.org/site\nRatio: 3:2").map((b) => [b.label, b.value])).toEqual([["Arrived", "10:30"], ["Site", "https://example.org/site"], ["Ratio", "3:2"]]);
    expect(["kg", "mm", "°C", "dd / mm / yyyy", "dd/mm", "initials", "12"].map(isUnit)).toEqual([true, true, true, false, false, false, false]);
  });

  it("reads tick boxes with their words, the question before them, and which are ticked", () => {
    expect(ticksOf("[ ] Fine to keep using  [ ] Fine to use, with actions  [x] Not to be used until fixed")).toEqual({
      label: "",
      options: [{ text: "Fine to keep using", ticked: false }, { text: "Fine to use, with actions", ticked: false }, { text: "Not to be used until fixed", ticked: true }],
    });
    expect(ticksOf("Within date: [X] Yes [] No")).toEqual({ label: "Within date", options: [{ text: "Yes", ticked: true }, { text: "No", ticked: false }] });
    expect(ticksOf("Serial no.: 4471")).toBeNull();
  });

  it("groups boxes under headings, reads across and lights, and a caption first", () => {
    const f = parseFill("# Visit\n4 across\nRecord no.: 1\nChecks\n> Packaging: [ ] Sound  [ ] Damaged\n> Reading: | °C\nAfter");
    expect(f.title).toBe("Visit");
    expect(f.across).toBe(4);
    expect(f.groups.map((g) => [g.heading, g.items.length])).toEqual([["", 1], ["Checks", 2]]);
    expect(f.groups[1]?.items.map((i) => [i.kind, i.lit])).toEqual([["ticks", true], ["box", true]]);
    // A heading with nothing under it was probably meant as a box.
    expect(f.problems).toEqual([{ line: 7, message: '"After" has nothing under it: put a colon after a label to make a box to write in (After:)' }]);
  });

  it("says what it cannot read in plain words, and keeps the rest", () => {
    const f = parseFill(":  value\n\tSerial no.:\n:::::\nLoad: | 40 lines\nRef:::::: 7\nTime:10:30 | hh:mm");
    expect(f.problems.map((p) => p.line)).toEqual([4, 6]);
    expect(f.problems[0]?.message).toBe('"Load" asks for 40 lines: give it 1 to 30');
    expect(f.problems[1]?.message).toBe('write a box as  Label: value | hint, with a space after the colon ("Time:10:30 | hh:mm")');
    // More than four colons is read as four.
    expect(boxes("Ref:::::: 7").map((b) => [b.label, b.value, b.lines])).toEqual([["Ref", "7", 6]]);
  });

  it("makes a box with no label from colons alone, and reads a label in quotes that holds a colon", () => {
    expect(boxes(":: | 4 lines\n:  value").map((b) => [b.label, b.value, b.wide, b.lines])).toEqual([
      ["", "", true, 4],
      ["", "value", false, 1],
    ]);
    expect(boxes('"Repair: what was done":: | 3 lines\n"Seen at: 10:30": yes').map((b) => [b.label, b.value, b.wide, b.lines])).toEqual([
      ["Repair: what was done", "", true, 3],
      ["Seen at: 10:30", "yes", false, 1],
    ]);
    const el = draw(":: | 2 lines");
    expect(el.querySelector(".selfp-fl-label")).toBeNull();
    expect(el.querySelector(".selfp-fl-box")?.getAttribute("aria-label")).toBe("Box: blank, to write in, 2 lines");
  });

  it("draws a blank to write on inside a label, a heading and a tick option, and bold and links", () => {
    const el = draw("Book ___ of ___:\nLift ID ______\nSerial no.:\nOther: [ ] No  [ ] Yes, at ___  [ ] See **the plan** at [the site](https://example.org/x) or [here](javascript:alert(1))");
    expect(el.querySelectorAll(".selfp-fl-label .selfp-fl-gap")).toHaveLength(2);
    expect(el.querySelector(".selfp-fl-gh .selfp-fl-gap")).not.toBeNull();
    expect(el.querySelectorAll(".selfp-fl-opt .selfp-fl-gap")).toHaveLength(1);
    expect(el.querySelector(".selfp-fl-opt b")?.textContent).toBe("the plan");
    expect(Array.from(el.querySelectorAll("a")).map((a) => a.getAttribute("href"))).toEqual(["https://example.org/x"]);
    expect(el.querySelector(".selfp-fl-box")?.getAttribute("aria-label")).toBe("Book blank of blank: blank, to write in");
    expect(el.textContent).toContain("here");
  });

  it("places a lone box at the right or the centre, and stacks tick options when asked", () => {
    const f = parseFill("right\nstacked\nInitials:\nIs the area clear? [ ] Yes  [ ] No");
    expect([f.align, f.stacked, f.problems.length]).toEqual(["right", true, 0]);
    expect(parseFill("to the centre\nInitials:").align).toBe("centre");
    const el = draw("right\nstacked\nInitials:\nIs the area clear? [ ] Yes  [ ] No");
    expect(el.querySelector(".selfp-fl-form")?.className).toBe("selfp-fl-form is-right is-stacked");
  });

  it("reads indented lines as notes: a paragraph or a list, under the box or tick line above", () => {
    const f = parseFill("Serial no.:\n  On the plate inside the door,\n\tbehind the panel.\n\n  Ask if it is missing.\nOutcome: [ ] Fine  [ ] Not fine\n  - Write what was found\n  - and who was told\n  3. Third\n  4. Fourth\n Not indented enough: a box");
    expect(f.problems).toEqual([]);
    const [serial, outcome, last] = f.groups[0]?.items ?? [];
    // Lines next to each other join; a blank line starts another paragraph. A tab is two spaces.
    expect(serial?.notes).toEqual([{ kind: "p", text: "On the plate inside the door, behind the panel." }, { kind: "p", text: "Ask if it is missing." }]);
    expect(outcome?.notes).toEqual([
      { kind: "list", ordered: false, start: 1, items: ["Write what was found", "and who was told"], indent: 2 },
      { kind: "list", ordered: true, start: 3, items: ["Third", "Fourth"], indent: 2 },
    ]);
    expect(last?.kind === "box" && last.label).toBe("Not indented enough");
    // A line with tick boxes is never a note; a whole block indented alike has no notes.
    expect(parseFill("Seen: [ ] Yes\n  [ ] No").groups[0]?.items.map((i) => i.kind)).toEqual(["ticks", "ticks"]);
    expect(parseFill("    Owner:\n    Telephone:").groups[0]?.items.map((i) => i.kind === "box" && i.label)).toEqual(["Owner", "Telephone"]);
  });

  it("gives a stacked question the option lines under it, each with notes of its own", () => {
    const src = "stacked\nWho may lower the lift by hand?\n  Think of the key as well.\n[ ] Anyone on site\n[ ] A trained person\n    - who holds the key\n    - who has signed the log\n  [x] Nobody\nReason:\n  [ ] Cost\n  [ ] Time\n    It took too long.\nSerial no.:\nIs it clear?";
    const f = parseFill(src);
    const items = f.groups.flatMap((g) => g.items);
    expect(items.map((i) => [i.kind, i.kind === "ticks" ? i.ownLines : false, i.label])).toEqual([["ticks", true, "Who may lower the lift by hand?"], ["ticks", true, "Reason"], ["box", false, "Serial no."]]);
    const who = items[0] as FillTicks;
    expect(who.notes).toEqual([{ kind: "p", text: "Think of the key as well." }]);
    expect(who.options.map((o) => [o.text, o.ticked, o.notes?.length])).toEqual([["Anyone on site", false, 0], ["A trained person", false, 1], ["Nobody", true, 0]]);
    expect(who.options[1]?.notes).toEqual([{ kind: "list", ordered: false, start: 1, items: ["who holds the key", "who has signed the log"], indent: 4 }]);
    // An option indented two spaces takes notes indented two further.
    expect((items[1] as FillTicks).options[1]?.notes).toEqual([{ kind: "p", text: "It took too long." }]);
    // "Is it clear?" has no options under it: a heading with nothing under it, as before.
    expect(f.problems.map((p) => p.line)).toEqual([14]);
    // Without `stacked` the same lines are a box and tick lines of their own.
    expect(parseFill("Reason:\n[ ] Cost\n[ ] Time").groups[0]?.items.map((i) => i.kind)).toEqual(["box", "ticks", "ticks"]);
  });

  it("draws notes under a box's label, under a line, under a question and under an option", () => {
    const el = draw("landscape\nstacked\nSerial no.:\n  On the **plate**.\nOutcome: [ ] Fine  [ ] Not\n  1. Say why\nWho?\n  Think first.\n[ ] Anyone\n  ___ only");
    expect(el.getAttribute("data-self-page")).toBe("landscape");
    const box = el.querySelector(".selfp-fl-box") as Element;
    expect(Array.from(box.children).map((c) => c.className)).toEqual(["selfp-fl-label", "selfp-fl-note", "selfp-fl-write"]);
    expect(box.querySelector(".selfp-fl-note b")?.textContent).toBe("plate");
    expect(box.getAttribute("aria-label")).toBe("Serial no.: blank, to write in. On the plate.");
    const [outcome, who] = Array.from(el.querySelectorAll(".selfp-fl-ticks"));
    // A line's note comes after its options; a question's before its options on their own lines.
    expect(Array.from(outcome?.children ?? []).map((c) => c.className)).toEqual(["selfp-fl-q", "selfp-fl-opts", "selfp-fl-note"]);
    expect(outcome?.querySelector("ol li")?.textContent).toBe("Say why");
    expect(Array.from(who?.children ?? []).map((c) => c.className)).toEqual(["selfp-fl-q", "selfp-fl-note", "selfp-fl-opts"]);
    expect(Array.from(who?.querySelector(".selfp-fl-opts")?.children ?? []).map((c) => c.className)).toEqual(["selfp-fl-opt", "selfp-fl-onote"]);
    expect(who?.querySelector(".selfp-fl-onote .selfp-fl-gap")).not.toBeNull();
    expect(parseFill("landscape\nName:").problems).toEqual([]);
  });

  it("styles the form through the block's class written twice, to outrank a folder's rules on div, p and span", () => {
    const rules = CSS.replace(/@media[^{]*\{/g, "").split("}").map((r) => r.split("{")[0]?.trim() ?? "").filter(Boolean);
    for (const sel of rules.flatMap((r) => r.split(",")).map((s) => s.trim())) if (!sel.startsWith("pre.")) expect(sel.startsWith(".selfp-fill.selfp-fill .selfp-fl-form")).toBe(true);
    expect(CSS).not.toContain("!important");
    const reset = /\.selfp-fill\.selfp-fill \.selfp-fl-form li\{([^}]*)\}/.exec(CSS)?.[1] ?? "";
    for (const p of ["margin:0", "text-transform:inherit", "letter-spacing:inherit"]) expect(reset).toContain(p);
  });

  it("draws a box a field, the label above, the value or a blank with its hint, and its width and height", () => {
    const el = draw(`# Visit details\n> ${sketch}`);
    expect(el.classList.contains("selfp-fill")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Visit details");
    const cells = Array.from(el.querySelectorAll<HTMLElement>(".selfp-fl-box"));
    expect(cells.map((c) => c.querySelector(".selfp-fl-label")?.textContent)).toEqual(["Record no.", "Date of visit", "Last examination", "Client and site", "Serial no.", "Rated load", "Notes", "Which lifts this applies to"]);
    expect(cells.map((c) => c.className)).toEqual([
      "selfp-fl-box is-lit",
      "selfp-fl-box is-blank",
      "selfp-fl-box is-blank",
      "selfp-fl-box is-wide",
      "selfp-fl-box is-blank",
      "selfp-fl-box",
      "selfp-fl-box is-wide is-blank",
      "selfp-fl-box is-wide is-blank",
    ]);
    expect(cells[0]?.querySelector(".selfp-fl-value")?.textContent).toBe("THJ-IVR-01");
    expect(cells[1]?.querySelector(".selfp-fl-value")).toBeNull();
    expect(cells[1]?.querySelector(".selfp-fl-hint")?.textContent).toBe("dd / mm / yyyy");
    expect([cells[6]?.style.getPropertyValue("--fl-l"), cells[7]?.style.getPropertyValue("--fl-l"), cells[0]?.style.getPropertyValue("--fl-l")]).toEqual(["3", "6", ""]);
    expect(cells.slice(0, 2).map((c) => c.getAttribute("aria-label"))).toEqual(["Record no.: THJ-IVR-01", "Date of visit: blank, to write in, dd / mm / yyyy"]);
    expect(el.querySelector(".selfp-fl-grid")?.getAttribute("role")).toBe("list");
  });

  it("draws tick boxes printed empty or ticked, side by side, and a set number across", () => {
    const el = draw("3 across\nReading: | °C\nOutcome: [ ] Fine to keep using  [x] Not to be used");
    expect(el.querySelector<HTMLElement>(".selfp-fl-grid.is-across")?.style.getPropertyValue("--fl-n")).toBe("3");
    expect(el.querySelector(".selfp-fl-hint.is-unit")?.textContent).toBe("°C");
    const line = el.querySelector(".selfp-fl-ticks") as Element;
    expect(line.querySelector(".selfp-fl-q")?.textContent).toBe("Outcome");
    expect(texts(line, ".selfp-fl-tick")).toEqual(["", "✓"]);
    expect(Array.from(line.querySelectorAll(".selfp-fl-opt")).map((o) => o.getAttribute("aria-label"))).toEqual(["Fine to keep using, not ticked", "Not to be used, ticked"]);
    expect(line.querySelector(".selfp-fl-tick")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("leaves text with no box alone, and every example reads without a problem", () => {
    for (const plain of ["# Just a title", "A line of prose with no colon", "3 across"]) expect(draw(plain).classList.contains("selfp-fill")).toBe(false);
    const meta = JSON.parse(readFileSync("blocks-meta/fill.json", "utf8")) as { examples: { body: string }[] };
    for (const ex of meta.examples) {
      const f = parseFill(ex.body);
      expect(f.problems).toEqual([]);
      expect(f.groups.flatMap((g) => g.items).length).toBeGreaterThan(5);
    }
    // Notes under a box, a line, a question and an option, options on their own lines, and a page turned sideways are each shown.
    const all = meta.examples.map((e) => parseFill(e.body)).flatMap((f) => f.groups.flatMap((g) => g.items));
    expect(all.some((i) => i.kind === "box" && i.notes.length)).toBe(true);
    expect(all.some((i) => i.kind === "ticks" && !i.ownLines && i.notes.length)).toBe(true);
    expect(all.some((i) => i.kind === "ticks" && i.ownLines && i.notes.length && i.options.some((o) => o.notes?.some((n) => n.kind === "list")))).toBe(true);
    expect(meta.examples.some((e) => parseFill(e.body).landscape)).toBe(true);
  });
});
