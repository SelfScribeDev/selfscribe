// @vitest-environment happy-dom
// `steps`: a process in a few numbered stages, drawn across the page.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createStepsClient, parseSteps } from "../src/client/steps.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createStepsClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const rows = (src: string) => parseSteps(src).steps.map((s) => [s.name, s.what, s.when, s.state]);

const work = "# How we work with you\n[x] Brief | we agree what is wanted and what it costs\n[x] Design | two directions, one round of changes | 2 weeks\n> Build | weekly previews\nLaunch | we stay for a month after";

describe("steps", () => {
  it("reads each stage, its description, its time and its state", () => {
    const st = parseSteps(work);
    expect(st.problems).toEqual([]);
    expect(st.title).toBe("How we work with you");
    expect(rows(work)).toEqual([
      ["Brief", "we agree what is wanted and what it costs", "", "done"],
      ["Design", "two directions, one round of changes", "2 weeks", "done"],
      ["Build", "weekly previews", "", "now"],
      ["Launch", "we stay for a month after", "", "todo"],
    ]);
  });

  it("draws every stage alike when none is marked, and reads trail's marks in any order", () => {
    expect(parseSteps("Brief | agree\nDesign | draw").steps.map((s) => s.state)).toEqual(["plain", "plain"]);
    expect(rows("1. [x] One\n[x] 2. Two\n[>] Three\n3) > Four\n[ ] Five\n[X]Six")).toEqual([
      ["One", "", "", "done"],
      ["Two", "", "", "done"],
      ["Three", "", "", "now"],
      ["Four", "", "", "now"],
      ["Five", "", "", "todo"],
      ["Six", "", "", "done"],
    ]);
  });

  it("takes a colon in place of a bar, a lone length as the time, and odd spacing", () => {
    expect(rows("Brief: we agree what it costs\nSurvey|2 weeks\nBuild |  weekly previews  |  about 6 weeks\nWait | 8 weeks from validation")).toEqual([
      ["Brief", "we agree what it costs", "", "plain"],
      ["Survey", "", "2 weeks", "plain"],
      ["Build", "weekly previews", "about 6 weeks", "plain"],
      ["Wait", "8 weeks from validation", "", "plain"],
    ]);
  });

  it("names a stage with no name, and one with too many cells, and keeps the rest", () => {
    const st = parseSteps("| a lost description\nBuild | previews | 6 weeks | Ana | Ben\nLaunch");
    expect(st.steps.map((s) => s.name)).toEqual(["Build", "Launch"]);
    expect(st.problems[0]).toEqual({ line: 1, message: 'a stage needs a name before its bar, as  Design | two directions  ("| a lost description" has none)' });
    expect(st.problems[1]?.message).toBe('"Build" has 5 cells: write  Name | what happens | when  (the rest is added to what happens)');
    expect(st.steps[0]?.what).toBe("previews, Ana, Ben");
  });

  it("draws numbered discs with names, descriptions and the lines that are solid", () => {
    const el = draw(work);
    expect(el.classList.contains("selfp-steps")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("How we work with you");
    const list = el.querySelector("ol.selfp-stp-list") as HTMLElement;
    expect(list.className).toBe("selfp-stp-list has-time");
    expect(list.getAttribute("style")).toBe("--stp-n:4");
    expect(list.getAttribute("aria-label")).toBe("How we work with you: 4 stages, 2 done");
    const stages = Array.from(el.querySelectorAll("li.selfp-stp-stage"));
    expect(stages.map((s) => s.className)).toEqual([
      "selfp-stp-stage is-done in-on out-on is-first",
      "selfp-stp-stage is-done in-on out-on",
      "selfp-stp-stage is-now in-on",
      "selfp-stp-stage is-todo is-last",
    ]);
    expect(texts(el, ".selfp-stp-n")).toEqual(["1", "2", "3", "4"]);
    expect(texts(el, ".selfp-stp-name")).toEqual(["Brief", "Design", "Build", "Launch"]);
    expect(texts(el, ".selfp-stp-time")).toEqual(["", "2 weeks", "", ""]);
    expect(stages[1]?.getAttribute("aria-label")).toBe("Stage 2 of 4, Design: two directions, one round of changes. 2 weeks. Done.");
    expect(stages[2]?.getAttribute("aria-label")).toBe("Stage 3 of 4, Build: weekly previews. Under way.");
    expect(stages[3]?.getAttribute("aria-label")).toBe("Stage 4 of 4, Launch: we stay for a month after. To come.");
  });

  it("runs more than five stages down the page, and leaves out the time row when no stage has one", () => {
    const el = draw("One\nTwo\nThree\nFour\nFive\nSix");
    const list = el.querySelector("ol.selfp-stp-list") as HTMLElement;
    expect(list.classList.contains("is-down")).toBe(true);
    expect(el.querySelectorAll(".selfp-stp-time")).toHaveLength(0);
    expect(el.querySelectorAll(".selfp-stp-what")).toHaveLength(0);
    expect(list.getAttribute("aria-label")).toBe("A process: 6 stages");
    expect(el.querySelectorAll("li.is-plain")).toHaveLength(6);
  });

  it("leaves one line alone, and shows the first problem with a count", () => {
    const one = draw("Just one stage | here");
    expect(one.classList.contains("selfp-steps")).toBe(false);
    expect(one.textContent).toBe("Just one stage | here");
    const el = draw("| nameless\n| nameless too\nA\nB");
    expect(el.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 1: a stage needs a name.*\(1 more\)$/);
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/steps.json", "utf8")) as { examples: { body: string }[] };
    const read = meta.examples.map((e) => parseSteps(e.body));
    for (const st of read) expect(st.problems).toEqual([]);
    expect(read.map((st) => st.steps.map((s) => s.state.charAt(0)).join(""))).toEqual(["ddnt", "pppp", "dddnttt"]);
    expect(read[2]?.steps.map((s) => s.when)).toEqual(["2 weeks", "5 weeks", "", "3 weeks", "", "", ""]);
  });
});
