// @vitest-environment happy-dom
// `loop`: a cycle of stages, and cause loops with a sign on each arrow.

import { describe, expect, it } from "vitest";
import { createLoopClient, drawLoop, parseLoop, placeStage, ringOf } from "../src/client/loop.js";

const water = "# The water cycle\nEvaporation | the sun lifts water from the sea\nCondensation | it cools into cloud\n> Rain | it falls\nRun-off | rivers carry it back";
const roads = "# Why traffic never eases\nMore roads -> more driving +\nMore driving -> more congestion +\nMore congestion -> more roads +";
const drawn = (text: string) => {
  const el = document.createElement("pre");
  drawLoop(document, el, parseLoop(text));
  return el;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("loop", () => {
  it("reads one stage a line with its note, a lit stage and a title", () => {
    const lp = parseLoop(water);
    expect(lp.problems).toEqual([]);
    expect([lp.title, lp.cause, lp.closed, lp.verdict]).toEqual(["The water cycle", false, true, ""]);
    expect(lp.stages.map((s) => [s.name, s.note, s.lit])).toEqual([
      ["Evaporation", "the sun lifts water from the sea", false],
      ["Condensation", "it cools into cloud", false],
      ["Rain", "it falls", true],
      ["Run-off", "rivers carry it back", false],
    ]);
    // A centre line, and list numbers or dashes the writer put in.
    const pdca = parseLoop("centre: Getting better\n1. Plan\n2. Do\n- Check\n* Act");
    expect([pdca.centre, pdca.stages.map((s) => s.name)]).toEqual(["Getting better", ["Plan", "Do", "Check", "Act"]]);
  });

  it("follows cause links round, keeps each stage's own words, and says the loop reinforces", () => {
    const lp = parseLoop(roads);
    expect(lp.problems).toEqual([]);
    expect(lp.cause).toBe(true);
    expect(lp.stages.map((s) => s.name)).toEqual(["More roads", "More driving", "More congestion"]);
    expect(lp.signs).toEqual(["+", "+", "+"]);
    expect(lp.verdict).toBe("reinforcing");
    // One link that pulls the other way balances; two cancel out.
    expect(parseLoop("Hunger -> eating +\neating -> Hunger −").verdict).toBe("balancing");
    expect(parseLoop("Heat -> ice (-)\nIce -> reflection +\nReflection -> heat -").verdict).toBe("reinforcing");
    expect(parseLoop("Congestion -> road-building +\nRoad-building -> congestion +").stages.map((s) => s.name)).toEqual(["Congestion", "Road-building"]);
  });

  it("says in plain words when a cause loop has no sign, does not close, or wanders off", () => {
    const unsigned = parseLoop("Prices -> demand -\nDemand -> prices");
    expect(unsigned.verdict).toBe("");
    expect(unsigned.problems[0]?.message).toBe('put + or - at the end of "Demand -> prices": + when more of the first brings more of the second, - when it brings less');
    const open = parseLoop("Savings -> interest +\nInterest -> income +\nSide note -> nothing +\njust words");
    expect(open.closed).toBe(false);
    expect(open.stages.map((s) => s.name)).toEqual(["Savings", "Interest", "income"]);
    expect(open.problems.map((p) => [p.line, p.message])).toEqual([
      [2, 'nothing leads from "income" back to "Savings": add a line  income -> Savings +'],
      [3, '"Side note -> nothing" is off the loop: each stage leads to the next, and the last back to the first'],
      [4, 'write each link as  Cause -> effect +  ("just words" has no arrow)'],
    ]);
    const middle = parseLoop("A -> B +\nB -> C +\nC -> B -");
    expect([middle.closed, middle.signs]).toEqual([false, ["+", "+", ""]]);
    expect(middle.problems[0]?.message).toBe('"C -> B" goes back to "B", not to the start, "A"');
  });

  it("places stages clockwise from the top, narrower and further out when there are many", () => {
    expect(placeStage(0, 4)).toEqual([200, 54]);
    expect(placeStage(1, 4)).toEqual([336, 150]);
    expect(placeStage(2, 4)).toEqual([200, 246]);
    expect(ringOf(3).width).toBe(30);
    expect(ringOf(8)).toEqual({ width: 20, rx: 156, ry: 96 });
    // Every arrow head, halfway between two stages, is clear of both boxes (two lines tall) from 3 stages to 8.
    for (let n = 3; n <= 8; n++) {
      const half = (ringOf(n).width * 400) / 200;
      for (let k = 0; k < n; k++) {
        const [mx, my] = placeStage(k + 0.5, n);
        for (const j of [k, k + 1]) {
          const [x, y] = placeStage(j, n);
          expect(Math.abs(mx - x) > half + 4 || Math.abs(my - y) > 22 + 4).toBe(true);
        }
      }
    }
  });

  it("draws a box a stage on the ring, the title in the middle and an arrow head between each", () => {
    const el = drawn(water);
    expect(el.querySelector(".selfp-cap")).toBeNull();
    expect(el.querySelector(".selfp-lp-centre b")?.textContent).toBe("The water cycle");
    expect(texts(el, ".selfp-lp-name")).toEqual(["Evaporation", "Condensation", "Rain", "Run-off"]);
    const stages = Array.from(el.querySelectorAll<HTMLElement>(".selfp-lp-stage"));
    expect(stages.map((s) => [s.style.left, s.style.top])).toEqual([["50%", "18%"], ["84%", "50%"], ["50%", "82%"], ["16%", "50%"]]);
    expect(stages[0]?.getAttribute("aria-label")).toBe("1 of 4: Evaporation, the sun lifts water from the sea, then Condensation");
    expect(stages[3]?.getAttribute("aria-label")).toBe("4 of 4: Run-off, rivers carry it back, then Evaporation");
    expect(stages.map((s) => s.getAttribute("data-after"))).toEqual(["↓", "↓", "↓", "↻ back to Evaporation"]);
    expect(el.querySelectorAll(".selfp-lp-stage.is-lit")).toHaveLength(1);
    expect(el.querySelectorAll(".selfp-lp-ring")).toHaveLength(4);
    expect(el.querySelectorAll(".selfp-lp-head")).toHaveLength(4);
    expect(el.querySelector(".selfp-lp-box")?.getAttribute("style")).toBe("--lp-w:30%");
  });

  it("draws a cause loop with a sign on each arrow and the verdict in the middle", () => {
    const el = drawn(`centre: Induced demand\n${roads.replace("more roads +", "fewer cyclists -").replace("More roads ->", "Fewer cyclists ->")}`);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Why traffic never eases");
    expect(el.querySelector(".selfp-lp-centre b")?.textContent).toBe("Induced demand");
    expect(Array.from(el.querySelectorAll(".selfp-lp-sign")).map((c) => c.getAttribute("class"))).toEqual(["selfp-lp-sign is-plus", "selfp-lp-sign is-plus", "selfp-lp-sign is-minus"]);
    expect(texts(el, ".selfp-lp-signtext")).toEqual(["+", "+", "−"]);
    expect(el.querySelector(".selfp-lp-verdict.is-balancing")?.textContent).toBe("Balancing loop: each turn pulls it back");
    expect(el.querySelector(".selfp-lp-stage")?.getAttribute("aria-label")).toBe("1 of 3: Fewer cyclists, which raises More driving");
    expect(el.querySelectorAll(".selfp-lp-stage")[2]?.getAttribute("data-after")).toBe("↻ back to Fewer cyclists −");
    // A loop that does not close has its last stretch dashed and no verdict.
    const open = drawn("Savings -> interest +\nInterest -> income +");
    expect(open.querySelectorAll(".selfp-lp-ring.is-open")).toHaveLength(1);
    expect(open.querySelector(".selfp-lp-verdict")).toBeNull();
    expect(open.querySelector(".selfp-problem")?.textContent).toContain("Line 2: nothing leads from");
  });

  it("stays legible with eight stages and long names", () => {
    const eight = ["Notice a need", "Talk to the people who have it", "Sketch", "Build the smallest useful thing", "Ship", "Measure", "Learn", "Decide what comes next"].join("\n");
    const el = drawn(eight);
    expect(el.querySelector(".selfp-lp-box.is-many")?.getAttribute("style")).toBe("--lp-w:20%");
    expect(el.querySelectorAll(".selfp-lp-stage")).toHaveLength(8);
    expect(el.querySelector(".selfp-lp-centre")).toBeNull();
  });

  it("leaves a single line alone", () => {
    const pre = document.createElement("pre");
    pre.textContent = "Just one thing";
    void createLoopClient().hydrate(pre, {} as never);
    expect(pre.classList.contains("selfp-loop")).toBe(false);
    expect(pre.textContent).toBe("Just one thing");
    const good = document.createElement("pre");
    good.textContent = water;
    void createLoopClient().hydrate(good, {} as never);
    expect(good.classList.contains("selfp-loop")).toBe(true);
  });
});
