// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countOf, createArgumentClient, markOf, parseArgument, stands } from "../src/client/argument.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createArgumentClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const launch = "# Should the launch move?\nWe should move the launch to May\nbecause: The payments work will not be done in April | two engineers are out\nbecause: May has the trade fair\nbut: Marketing has booked April\n  however: the booking can be moved for £2k\nso: Move it, and pay the fee";

describe("argument", () => {
  it("knows each word for, against and what follows, with or without a colon", () => {
    const side = (t: string, loose = true) => markOf(t, loose)?.side ?? null;
    expect(["because: a", "For: a", "+ a", "since: a"].map((t) => side(t))).toEqual(["for", "for", "for", "for"]);
    expect(["but: a", "Against: a", "- a", "however: a", "But the booking moved"].map((t) => side(t))).toEqual(["against", "against", "against", "against", "against"]);
    expect(["so: a", "therefore: a", "=> a", "=>a", "So we move"].map((t) => side(t))).toEqual(["so", "so", "so", "so", "so"]);
    // Not a mark: another word before a colon, a number, or a bare word on the claim line.
    expect([side("Note: a"), side("-5 degrees"), side("So we move", false), side("+3 more")]).toEqual([null, null, null, null]);
    expect(markOf("because:   two engineers are out ")).toEqual({ word: "because", side: "for", text: "two engineers are out" });
  });

  it("reads the claim, the reasons on each side with their notes and answers, and what follows", () => {
    const a = parseArgument(launch);
    expect(a.problems).toEqual([]);
    expect(a.title).toBe("Should the launch move?");
    expect(a.claim).toBe("We should move the launch to May");
    expect(a.pros.map((r) => [r.text, r.note])).toEqual([["The payments work will not be done in April", "two engineers are out"], ["May has the trade fair", ""]]);
    expect(a.cons.map((r) => r.text)).toEqual(["Marketing has booked April"]);
    expect(a.cons[0]?.answers.map((r) => [r.text, r.side, r.word])).toEqual([["the booking can be moved for £2k", "against", "however"]]);
    expect(a.conclusion).toEqual(["Move it, and pay the fee"]);
    expect(a.pros.map(stands)).toEqual([true, true]);
    expect(a.cons.map(stands)).toEqual([false]);
  });

  it("lets an answer be answered in turn, and counts what still stands on each side", () => {
    const a = parseArgument("Buy the minibus\n- It costs £18,000\n  however: the grant covers half\n    but: the grant is not certain\n- Someone must service it\n  because: none of us can\n+ Away games are far");
    const [cost, service] = a.cons;
    // The grant's answer is itself answered, so the cost stands again.
    expect(stands(cost?.answers[0] as never)).toBe(false);
    expect(stands(cost as never)).toBe(true);
    // Backing a reason up does not answer it.
    expect(service?.answers[0]?.side).toBe("for");
    expect(stands(service as never)).toBe(true);
    expect(countOf(a.cons)).toBe("2 unanswered");
    expect(countOf(a.pros)).toBe("1 unanswered");
    expect(countOf([])).toBe("none given");
    expect(countOf(parseArgument("C\n- x\n  - y\n- z").cons)).toBe("1 of 2 unanswered");
    expect(countOf(parseArgument("C\n- x\n  however: y").cons)).toBe("all answered");
  });

  it("says in plain words what it cannot place, and keeps the rest", () => {
    const a = parseArgument("because: it is cheaper\n  an indented line backs it up\nThe claim came late\nbut:\n  \tso: Go");
    expect(a.claim).toBe("");
    expect(a.problems.map((p) => [p.line, p.message])).toEqual([
      [1, 'the first line is the claim itself, with no word before it ("because: it is cheaper" starts with because)'],
      [3, 'start a reason with because: (for the claim), but: (against it) or so: (what follows), and "The claim came late" has none'],
    ]);
    expect(a.pros.map((r) => r.text)).toEqual(["it is cheaper"]);
    expect(a.pros[0]?.answers.map((r) => [r.text, r.side, r.word])).toEqual([["an indented line backs it up", "for", ""]]);
    expect(a.conclusion).toEqual(["Go"]);
  });

  it("draws the claim on top, a column for and against with answers inside the cards, and what follows under both", () => {
    const el = draw(launch);
    expect(el.classList.contains("selfp-argument")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Should the launch move?");
    const box = el.querySelector(".selfp-arg-box") as Element;
    expect(Array.from(box.children).map((c) => c.className)).toEqual(["selfp-arg-claim", "selfp-arg-cols", "selfp-arg-so"]);
    expect(box.getAttribute("aria-label")).toBe("The claim: We should move the launch to May");
    expect(texts(el, ".selfp-arg-col.is-for > .selfp-arg-card > .selfp-arg-text")).toEqual(["The payments work will not be done in April", "May has the trade fair"]);
    expect(texts(el, ".selfp-arg-col.is-for .selfp-arg-note")).toEqual(["two engineers are out"]);
    expect(texts(el, ".selfp-arg-head")).toEqual(["For2 unanswered", "Againstall answered"]);
    expect(el.querySelector(".selfp-arg-col.is-against")?.getAttribute("aria-label")).toBe("Against: 1 reason, all answered");
    const against = el.querySelector(".selfp-arg-col.is-against .selfp-arg-card") as Element;
    expect(against.className).toBe("selfp-arg-card is-against is-answered");
    expect(against.getAttribute("aria-label")).toBe("Marketing has booked April, answered");
    expect(against.querySelector(".selfp-arg-tag")?.textContent).toBe("answered");
    const answer = against.querySelector(".selfp-arg-answers > .selfp-arg-answer") as Element;
    expect(answer.querySelector(".selfp-arg-word")?.textContent).toBe("however");
    expect(answer.getAttribute("aria-label")).toBe("however: the booking can be moved for £2k");
    expect(texts(el, ".selfp-arg-so p")).toEqual(["Move it, and pay the fee"]);
    expect(el.querySelector(".selfp-problem")).toBeNull();
  });

  it("draws an empty side, a lit line and many reasons, and leaves plain text alone", () => {
    const many = Array.from({ length: 9 }, (_, i) => `because: reason ${i + 1}`).join("\n");
    const el = draw(`Open on Sundays\n${many}\n> + The market is busiest then`);
    expect(el.querySelectorAll(".selfp-arg-col.is-for > .selfp-arg-card")).toHaveLength(10);
    expect(el.querySelectorAll(".selfp-arg-card.is-lit")).toHaveLength(1);
    expect(texts(el, ".selfp-arg-count")).toEqual(["10 unanswered", "none given"]);
    expect(el.querySelector(".selfp-arg-so")).toBeNull();
    const plain = draw("Milk\nEggs\nBread");
    expect(plain.classList.contains("selfp-argument")).toBe(false);
    expect(plain.textContent).toBe("Milk\nEggs\nBread");
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/argument.json", "utf8")) as { examples: { body: string }[] };
    const counts = meta.examples.map((e) => {
      const a = parseArgument(e.body);
      expect(a.problems).toEqual([]);
      return [countOf(a.pros), countOf(a.cons), a.conclusion.length];
    });
    expect(counts).toEqual([["2 unanswered", "all answered", 1], ["2 unanswered", "1 of 2 unanswered", 1], ["2 unanswered", "1 of 2 unanswered", 1]]);
  });
});
