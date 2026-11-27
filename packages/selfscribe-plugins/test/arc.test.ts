// @vitest-environment happy-dom
// `arc`: one smooth curve over named beats.

import { describe, expect, it } from "vitest";
import { arcPath, arcPoints, createArcClient, parseArc } from "../src/client/arc.js";

const story = "# The shape of the story\nOrdinary world: 2\nThe call: 4\nTrials: 6\n> The ordeal: 9 | the darkest hour\nThe road back: 5\nHome, changed: 3";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createArcClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
/** The grid columns and row each name takes, as written in its style. */
const slots = (el: Element) => Array.from(el.querySelectorAll<HTMLElement>(".selfp-ar-name")).map((n) => n.getAttribute("style"));

describe("arc", () => {
  it("reads beats with their heights, a lit beat with a note, and a title", () => {
    const a = parseArc(story);
    expect(a.problems).toEqual([]);
    expect(a.title).toBe("The shape of the story");
    expect(a.beats.map((b) => [b.name, b.value, b.lit])).toEqual([
      ["Ordinary world", 2, false],
      ["The call", 4, false],
      ["Trials", 6, false],
      ["The ordeal", 9, true],
      ["The road back", 5, false],
      ["Home, changed", 3, false],
    ]);
    expect(a.beats[3]?.note).toBe("the darkest hour");
  });

  it("is forgiving: any numbers, odd spacing, bullets, and plain problems for what it cannot read", () => {
    const a = parseArc("  - Monday :  -2.5\nTuesday:40\nRest day\nWednesday: hard\nThursday: 1,200");
    expect(a.beats.map((b) => [b.name, b.value])).toEqual([["Monday", -2.5], ["Tuesday", 40], ["Thursday", 1200]]);
    expect(a.problems.map((p) => p.message)).toEqual([
      'write a beat as  Beat: height  ("Rest day" has no number after a colon)',
      '"hard" is not a number: give each beat a height, such as 3 or 7.5',
    ]);
  });

  it("places beats evenly along and scales their heights to the range", () => {
    const pts = arcPoints(parseArc(story));
    expect(pts.map((p) => p.x)).toEqual([83.33, 250, 416.67, 583.33, 750, 916.67]);
    // The lowest sits just over the floor and the highest just under the top.
    expect(pts[0]?.y).toBe(270);
    expect(pts[3]?.y).toBe(50);
    expect(pts[1]?.y).toBeCloseTo(270 - (2 / 7) * 220, 1);
    // All level: the line runs across the middle.
    expect(arcPoints(parseArc("a: 5\nb: 5\nc: 5")).map((p) => p.y)).toEqual([160, 160, 160]);
  });

  it("draws a curve that passes through every dot and never bends past the highest or lowest", () => {
    const pts = arcPoints(parseArc(story));
    const d = arcPath(pts);
    expect(d.startsWith("M83.33 270C")).toBe(true);
    expect(d.endsWith(`${pts[5]?.x} ${pts[5]?.y}`)).toBe(true);
    const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const ys = nums.filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(50);
    expect(Math.max(...ys)).toBeLessThanOrEqual(270);
    // At the peak the curve is level, so it does not overshoot it.
    expect(d).toContain("583.33 50C");
    expect(d).toMatch(/C\d+(\.\d+)? 50 /);
    expect(arcPath([{ x: 1, y: 1 }])).toBe("");
  });

  it("draws a dot a beat, says each in words, and names the beats under the line", () => {
    const el = draw(story);
    expect(el.classList.contains("selfp-arc")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("The shape of the story");
    const dots = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ar-dot"));
    expect(dots).toHaveLength(6);
    expect(dots.map((d) => parseFloat(d.style.top))).toEqual([90, 69.05, 48.1, 16.67, 58.57, 79.52]);
    expect(dots.every((d) => d.getAttribute("tabindex") === "0")).toBe(true);
    expect(dots[3]?.getAttribute("aria-label")).toBe("The ordeal: 9, the highest. the darkest hour");
    expect(dots[0]?.getAttribute("aria-label")).toBe("Ordinary world: 2, the lowest");
    expect(dots[3]?.classList.contains("is-lit")).toBe(true);
    expect(dots[3]?.getAttribute("data-v")).toBe("9");
    expect(texts(el, ".selfp-ar-word")).toEqual(["Ordinary world", "The call", "Trials", "The ordeal", "The road back", "Home, changed"]);
    expect(el.querySelector(".selfp-ar-name.is-lit .selfp-ar-note")?.textContent).toBe("the darkest hour");
    expect(el.querySelectorAll(".selfp-ar-line, .selfp-ar-fill")).toHaveLength(2);
    expect(el.querySelectorAll(".selfp-ar-drop")).toHaveLength(6);
  });

  it("gives each name its own slot with few beats, and two staggered rows with many", () => {
    const three = draw("Calm: 1\nStorm: 8\nAfter: 3");
    expect(three.querySelector(".selfp-ar-names.is-staggered")).toBeNull();
    expect(slots(three)).toEqual(["grid-column:1 / 3;grid-row:1", "grid-column:3 / 5;grid-row:1", "grid-column:5 / 7;grid-row:1"]);
    const week = draw(Array.from({ length: 12 }, (_, i) => `Week ${i + 1}: ${(i * 7) % 10}`).join("\n"));
    expect(week.querySelector(".selfp-ar-names.is-staggered")).not.toBeNull();
    const cells = slots(week).map((st) => (/grid-column:(\d+) \/ (\d+);grid-row:(\d)/.exec(st ?? "") ?? []).slice(1).map(Number));
    expect(cells[0]).toEqual([1, 4, 1]);
    expect(cells[1]).toEqual([2, 6, 2]);
    expect(cells[11]).toEqual([22, 25, 2]);
    // Names on the same row never share a column.
    for (let i = 2; i < cells.length; i++) expect((cells[i]?.[0] ?? 0) >= (cells[i - 2]?.[1] ?? 0)).toBe(true);
  });

  it("draws one beat as a dot alone, and leaves text that is not an arc alone", () => {
    const one = draw("Only: 4");
    expect(one.querySelectorAll(".selfp-ar-dot")).toHaveLength(1);
    expect(one.querySelector(".selfp-ar-line")).toBeNull();
    const plain = draw("A story in words,\nwith no heights.");
    expect(plain.classList.contains("selfp-arc")).toBe(false);
    expect(plain.textContent).toBe("A story in words,\nwith no heights.");
    expect(draw(`${story}\nnot a beat`).querySelector(".selfp-problem")?.textContent).toContain("Line 8:");
  });
});
