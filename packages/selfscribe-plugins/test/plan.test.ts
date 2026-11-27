// Planning with records (D220): what follows what, clashes, progress, paths, the time strip.

import { describe, expect, it } from "vitest";
import { afterColumn, clashesOf, linksOf, meets, namesIn, pathsOf, progressColumn, progressOf, rangeText, settle, slackOf, workload, toneOf, flowTextOf, toggledAfter, type Span } from "../src/client/view/plan.js";
import { lanesOf } from "../src/client/view/timestrip.js";

const col = (name: string) => ({ name, type: "text" as const });
const span = (index: number, title: string, a: number, b: number, after: string[] = [], group = ""): Span => ({ index, title, a, b, after, group });

describe("slack and the critical path (D226)", () => {
  // Days from Monday 2026-06-01 (day 0 here); Saturdays and Sundays are off.
  const off = (d: number) => ((d % 7) + 7) % 7 >= 5;
  it("counts in working days how far each record could slip", () => {
    const spans = [
      { index: 0, a: 0, b: 4 }, // Survey, Mon to Fri
      { index: 1, a: 7, b: 8 }, // Kiosks, the next Mon to Tue (tight after the weekend)
      { index: 2, a: 7, b: 7 }, // Signs, Mon only
      { index: 3, a: 9, b: 9 }, // Opening, Wed, after both
    ];
    const links = [
      { from: 0, to: 1 },
      { from: 0, to: 2 },
      { from: 1, to: 3 },
      { from: 2, to: 3 },
    ];
    const s = slackOf(spans, links, off);
    expect(s.get(0)).toBe(0);
    expect(s.get(1)).toBe(0);
    expect(s.get(3)).toBe(0);
    // Signs ends Monday, Opening starts Wednesday: Tuesday to spare.
    expect(s.get(2)).toBe(1);
    // A record with nothing after it has until the end of the whole plan.
    const lone = slackOf([...spans, { index: 4, a: 0, b: 1 }], links, off);
    expect(lone.get(4)).toBe(6);
    // Signs written `&+…` after Survey moves with it: tied, no slack in the gap.
    const tied = slackOf([{ index: 0, a: 0, b: 1 }, { index: 1, a: 7, b: 9 }], [{ from: 0, to: 1, tied: true }], off);
    expect(tied.get(0)).toBe(0);
    expect(slackOf([{ index: 0, a: 0, b: 1 }, { index: 1, a: 7, b: 9 }], [{ from: 0, to: 1 }], off).get(0)).toBe(3);
    // Two tied into one: the one that ends first has until the other ends.
    const two = slackOf(
      [{ index: 0, a: 0, b: 1 }, { index: 1, a: 0, b: 3 }, { index: 2, a: 4, b: 4 }],
      [{ from: 0, to: 2, tied: true }, { from: 1, to: 2, tied: true }],
      off,
    );
    expect([two.get(0), two.get(1), two.get(2)]).toEqual([2, 0, 0]);
    // A loop gives up rather than counting for ever.
    expect(slackOf(spans, [...links, { from: 3, to: 0 }], off).size).toBe(4);
  });
});

describe("plan", () => {
  it("finds the after and progress columns by their names", () => {
    expect(afterColumn([col("task"), col("Depends on")])).toBe(1);
    expect(afterColumn([col("task"), col("after")])).toBe(1);
    expect(afterColumn([col("task")])).toBe(-1);
    expect(progressColumn([col("task"), col("Done %")])).toBe(1);
    expect(progressColumn([col("progress")])).toBe(0);
  });

  it("reads progress as people write it", () => {
    expect(progressOf("40")).toBe(0.4);
    expect(progressOf("40%")).toBe(0.4);
    expect(progressOf("0.4")).toBe(0.4);
    expect(progressOf("done")).toBe(1);
    expect(progressOf("150")).toBe(1);
    expect(progressOf("")).toBeNull();
    expect(progressOf("soon")).toBeNull();
    expect(namesIn("Design, Build; Test")).toEqual(["Design", "Build", "Test"]);
  });

  it("links records to what they follow, by title in any case, and says which start too early", () => {
    const { links, unknown } = linksOf([span(0, "Design", 0, 4), span(1, "Build", 5, 9, ["design"]), span(2, "Test", 8, 10, ["Build", "Ghost"])]);
    expect(links).toEqual([
      { from: 0, to: 1, late: false, by: 0 },
      { from: 1, to: 2, late: true, by: 2 },
    ]);
    expect(unknown).toEqual(["Ghost"]);
  });

  it("settles a plan: late records move, and push what follows them", () => {
    const moves = settle([span(0, "A", 0, 4), span(1, "B", 3, 5, ["A"]), span(2, "C", 6, 7, ["B"]), span(3, "D", 20, 21, ["C"])]);
    // B moves 2 (to start on day 5, ends 7); C must then start on 8: moves 2; D is already later.
    expect([...moves]).toEqual([[1, 2], [2, 2]]);
    // A loop does not run for ever.
    expect(settle([span(0, "A", 0, 1, ["B"]), span(1, "B", 0, 1, ["A"])]).size).toBeGreaterThan(0);
  });

  it("finds one person's records that overlap", () => {
    const c = clashesOf([span(0, "Visit 1", 0, 3, [], "Ada"), span(1, "Visit 2", 2, 5, [], "Ada"), span(2, "Visit 3", 2, 5, [], "Bo"), span(3, "Visit 4", 6, 6, [], "Ada")]);
    expect(c).toEqual([{ a: 0, b: 1, group: "Ada", days: 2 }]);
  });

  it("joins a group's places in date order, one stop for the same place twice", () => {
    const p = pathsOf([
      { group: "Ada", day: 3, at: [2, 2] },
      { group: "Ada", day: 1, at: [1, 1] },
      { group: "Ada", day: 2, at: [1, 1] },
      { group: "Bo", day: 1, at: [5, 5] },
    ]);
    expect(p.get("Ada")).toEqual([[1, 1], [2, 2]]);
    expect(p.has("Bo")).toBe(false);
  });

  it("says a range of days shortly, and whether it meets a window", () => {
    expect(rangeText([2026, 3, 3], [2026, 3, 9])).toBe("3 – 9 Mar 2026");
    expect(rangeText([2026, 2, 28], [2026, 3, 2])).toBe("28 Feb – 2 Mar 2026");
    expect(rangeText([2026, 3, 5], [2026, 3, 5])).toBe("5 Mar 2026");
    expect(meets(0, 3, 3, 9)).toBe(true);
    expect(meets(0, 2, 3, 9)).toBe(false);
  });

  it("counts a workload as runs of days", () => {
    expect(workload([[0, 3], [2, 5]])).toEqual([{ a: 0, b: 1, n: 1 }, { a: 2, b: 3, n: 2 }, { a: 4, b: 5, n: 1 }]);
    expect(workload([[0, 0], [5, 6]])).toEqual([{ a: 0, b: 0, n: 1 }, { a: 5, b: 6, n: 1 }]);
    expect(workload([])).toEqual([]);
  });

  it("colours a status by what it means, else in turn", () => {
    expect(toneOf("Done", [])).toBe("green");
    expect(toneOf("in progress", [])).toBe("accent");
    expect(toneOf("blocked", [])).toBe("red");
    expect(toneOf("todo", [])).toBe("grey");
    expect(toneOf("Phase 2", ["Phase 1", "Phase 2"])).toBe("purple");
    expect(toneOf("", [])).toBeNull();
  });

  it("writes records as a flow: steps in lanes, arrows from after, quotes kept safe", async () => {
    const text = flowTextOf(
      [
        { index: 0, title: "Design", after: [], status: "done", lane: "Ada", note: "1 – 3 Jun 2026" },
        { index: 1, title: 'Build "v2"', after: ["design", "ghost"], status: "doing", lane: "Bo", note: "" },
        { index: 2, title: "Ship", after: ['Build "v2"'], status: "", lane: "", note: "" },
      ],
      ["todo", "doing", "done"],
    );
    expect(text).toBe(
      [
        "set direction=LR",
        'lane lane0 "Ada" {',
        '  node r0 "Design\\n1 – 3 Jun 2026" color=green',
        "}",
        'lane lane1 "Bo" {',
        '  node r1 "Build \\"v2\\"" color=accent',
        "}",
        'node r2 "Ship"',
        "link r0 -> r1",
        "link r1 -> r2",
      ].join("\n"),
    );
    // The flow plugin reads it without a complaint.
    const { parseFlow } = await import("../src/client/flow-parse.js");
    expect(parseFlow(text).errors).toEqual([]);
    expect(parseFlow(text).diagram.groups.map((g) => g.lane)).toEqual([true, true]);
    expect(toggledAfter("Design", "Build")).toBe("Design, Build");
    expect(toggledAfter("Design, build", "Build")).toBe("Design");
    expect(toggledAfter("", "Design")).toBe("Design");
  });

  it("packs the time strip's bars into lanes that do not overlap", () => {
    expect(lanesOf([{ a: 0, b: 4 }, { a: 2, b: 6 }, { a: 5, b: 8 }, { a: 7, b: 9 }])).toEqual([0, 1, 0, 1]);
  });
});
