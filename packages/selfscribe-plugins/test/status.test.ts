// @vitest-environment happy-dom
// `status`: workstreams red, amber or green, with a trend, a note and an owner.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countStates, createStatusClient, parseStatus, readState } from "../src/client/status.js";

const week =
  "# Programme status, week 12\nPayments: green | on track for the March release | Ana\nMobile app: amber, slipping | two weeks behind after the design change | Ben\nData migration: red | blocked on the supplier's export | Chloe\nTraining: green, improving | first sessions done\nWebsite: done";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createStatusClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("status states", () => {
  it("reads every way of writing a state, with or without a trend", () => {
    const read = (t: string) => {
      const r = readState(t);
      return [r.state, r.trend, r.said];
    };
    expect(read("green")).toEqual(["green", null, "green"]);
    expect(read("Amber, slipping")).toEqual(["amber", "down", "amber"]);
    expect(read("amber slipping")).toEqual(["amber", "down", "amber"]);
    expect(read("on track")).toEqual(["green", null, "on track"]);
    expect(read("off-track, down")).toEqual(["red", "down", "off-track"]);
    expect(read("r, up")).toEqual(["red", "up", "red"]);
    expect(read("not started")).toEqual(["todo", null, "not started"]);
    expect(read("on hold, steady")).toEqual(["paused", "steady", "on hold"]);
    expect(read("blocked")).toEqual(["red", null, "blocked"]);
    expect(read("purple")).toEqual([null, null, "purple"]);
    expect(readState("green, sideways").badTrend).toBe("sideways");
  });
});

describe("status", () => {
  it("reads workstreams with their state, trend, note and owner, in the order written", () => {
    const st = parseStatus(week);
    expect(st.problems).toEqual([]);
    expect(st.title).toBe("Programme status, week 12");
    expect(st.rows.map((r) => [r.name, r.state, r.trend, r.note, r.owner])).toEqual([
      ["Payments", "green", null, "on track for the March release", "Ana"],
      ["Mobile app", "amber", "down", "two weeks behind after the design change", "Ben"],
      ["Data migration", "red", null, "blocked on the supplier's export", "Chloe"],
      ["Training", "green", "up", "first sessions done", ""],
      ["Website", "done", null, "", ""],
    ]);
    expect(countStates(st)).toEqual([["red", 1], ["amber", 1], ["green", 2], ["done", 1]]);
  });

  it("sorts worst first when asked, keeping the written order within a state", () => {
    const st = parseStatus(`worst first\n${week}\nHiring: paused\nOffice move: red`);
    expect(st.worstFirst).toBe(true);
    expect(st.rows.map((r) => r.name)).toEqual(["Data migration", "Office move", "Mobile app", "Hiring", "Payments", "Training", "Website"]);
  });

  it("is forgiving: odd spacing, an empty note, and plain problems that list the states", () => {
    const st = parseStatus("  Payments :Green|  |Ana  \nRisks: purple | odd\nHiring: green, sideways\nno colon at all\n=> Mostly fine.");
    expect(st.rows.map((r) => [r.name, r.state, r.note, r.owner])).toEqual([["Payments", "green", "", "Ana"], ["Risks", null, "odd", ""], ["Hiring", "green", "", ""]]);
    expect(st.verdict).toBe("Mostly fine.");
    expect(st.problems.map((p) => p.line)).toEqual([2, 3, 4]);
    expect(st.problems[0]?.message).toBe('"purple" is not a state: write green, amber or red (or on track, at risk, off track), done, not started or paused');
    expect(st.problems[1]?.message).toBe('"sideways" is not a trend: write improving, slipping or steady after the comma');
    expect(st.problems[2]?.message).toContain('("no colon at all" has no state after a colon)');
  });

  it("draws a pill with its word, a trend arrow, the name, note and owner for each row", () => {
    const el = draw(week);
    expect(el.classList.contains("selfp-status")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Programme status, week 12");
    expect(texts(el, ".selfp-rag-pill")).toEqual(["green", "amber", "red", "green", "done"]);
    expect(texts(el, ".selfp-rag-name")).toEqual(["Payments", "Mobile app", "Data migration", "Training", "Website"]);
    expect(texts(el, ".selfp-rag-owner")).toEqual(["Ana", "Ben", "Chloe"]);
    expect(Array.from(el.querySelectorAll(".selfp-rag-row")).map((r) => r.className)).toEqual([
      "selfp-rag-row is-green",
      "selfp-rag-row is-amber",
      "selfp-rag-row is-red",
      "selfp-rag-row is-green",
      "selfp-rag-row is-done",
    ]);
    expect(el.querySelectorAll(".selfp-rag-trend svg")).toHaveLength(2);
    expect(el.querySelector(".selfp-rag-row.is-amber .selfp-rag-trend")?.classList.contains("is-down")).toBe(true);
    // The pill column fits the longest word: five letters.
    expect(el.querySelector(".selfp-rag-list")?.getAttribute("style")).toBe("--rag-w:4.61em");
  });

  it("sums the states above the rows, in proportion, in the writer's own words", () => {
    const el = draw(week);
    const segs = Array.from(el.querySelectorAll<HTMLElement>(".selfp-rag-seg")).map((s) => [s.className, s.style.flex]);
    expect(segs).toEqual([["selfp-rag-seg is-red", "1 1 0px"], ["selfp-rag-seg is-amber", "1 1 0px"], ["selfp-rag-seg is-green", "2 1 0px"], ["selfp-rag-seg is-done", "1 1 0px"]]);
    expect(texts(el, ".selfp-rag-key")).toEqual(["1 red", "1 amber", "2 green", "1 done"]);
    expect(el.querySelector(".selfp-rag-sum")?.getAttribute("aria-label")).toBe("5 workstreams: 1 red, 1 amber, 2 green, 1 done");
    const own = draw("A: on track\nB: at risk\nC: on track");
    expect(texts(own, ".selfp-rag-key")).toEqual(["1 at risk", "2 on track"]);
  });

  it("says each row in words, and draws a row it cannot read without colour", () => {
    const el = draw(`${week}\n> Risks: purple`);
    const labels = Array.from(el.querySelectorAll(".selfp-rag-row")).map((r) => r.getAttribute("aria-label"));
    expect(labels[1]).toBe("Mobile app: amber, slipping. two weeks behind after the design change. Owner: Ben");
    expect(labels[4]).toBe("Website: done");
    expect(labels[5]).toBe("Risks: purple (not a state)");
    expect(el.querySelector(".selfp-rag-row.is-unread.is-lit")).not.toBeNull();
    expect(el.querySelector(".selfp-problem")?.textContent).toContain("Line 7:");
  });

  it("leaves text that is not a status report alone", () => {
    for (const text of ["Milk\nEggs\nBread", "Note: remember the milk"]) {
      const plain = draw(text);
      expect(plain.classList.contains("selfp-status")).toBe(false);
      expect(plain.textContent).toBe(text);
    }
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/status.json", "utf8")) as { examples: { body: string }[] };
    const tallies = meta.examples.map((e) => {
      const st = parseStatus(e.body);
      expect(st.problems).toEqual([]);
      return countStates(st).map(([k, n]) => `${n} ${k}`).join(", ");
    });
    expect(tallies).toEqual(["1 red, 1 amber, 2 green, 1 done", "1 red, 1 amber, 1 green, 1 done, 1 paused, 1 todo", "1 red, 1 amber, 2 green"]);
  });
});
