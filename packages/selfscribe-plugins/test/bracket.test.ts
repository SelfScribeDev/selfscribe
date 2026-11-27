// @vitest-environment happy-dom
// `bracket`: a knockout tournament, a column a round.

import { describe, expect, it } from "vitest";
import { createBracketClient, layBracket, parseBracket, roundName } from "../src/client/bracket.js";

const cup = "# Spring cup\nQuarter-finals\nRavens 3 - 1 Otters\nHerons 0 - 2 Foxes\nSwifts 1 - 1 Badgers | Swifts on penalties\nStoats 2 - 0 Wrens\nSemi-finals\nRavens 1 - 2 > Foxes\nSwifts v Stoats\nFinal";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createBracketClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("bracket: reading", () => {
  it("reads rounds, scores, winners, a draw settled by its note, and the team followed", () => {
    const b = parseBracket(cup);
    expect(b.problems).toEqual([]);
    expect(b.title).toBe("Spring cup");
    expect(b.rounds.map((r) => [r.name, r.matches.length])).toEqual([["Quarter-finals", 4], ["Semi-finals", 2], ["Final", 1]]);
    const qf = b.rounds[0]?.matches ?? [];
    expect(qf.map((m) => m.winner)).toEqual([0, 1, 0, 0]);
    expect(qf[2]?.note).toBe("Swifts on penalties");
    expect(qf[0]?.sides.map((s) => [s.name, s.score])).toEqual([["Ravens", 3], ["Otters", 1]]);
    expect(b.lit).toEqual(["foxes"]);
  });

  it("fills an empty round from the winners, and names a side not yet known", () => {
    const b = parseBracket(cup);
    const final = b.rounds[2]?.matches[0];
    expect(final?.written).toBe(false);
    expect(final?.sides.map((s) => [s.name, s.known])).toEqual([["Foxes", true], ["winner of Swifts v Stoats", false]]);
    expect(b.champion).toBe("");
    // Semi-final sides are matched to the quarter-finals they came from.
    expect(b.rounds[1]?.matches.map((m) => m.feeds)).toEqual([[0, 1], [2, 3]]);
  });

  it("adds the rounds nobody wrote, named as people name them, and crowns a champion", () => {
    const b = parseBracket("A 1 - 0 B\nC 0 - 4 D\nE 2 - 1 F\nG 0 - 1 H");
    expect(b.rounds.map((r) => r.name)).toEqual(["Quarter-finals", "Semi-finals", "Final"]);
    expect(b.rounds[1]?.matches.map((m) => m.sides.map((s) => s.name))).toEqual([["A", "D"], ["E", "H"]]);
    expect(roundName(8)).toBe("Round of 16");
    const done = parseBracket("Final\nLeeds   2-1   York");
    expect(done.champion).toBe("Leeds");
    expect(parseBracket("Semi-finals\nAston Villa vs Port Vale\nBury v bye").rounds[1]?.matches[0]?.sides.map((s) => s.name)).toEqual(["winner of Aston Villa v Port Vale", "Bury"]);
  });

  it("says in plain words what is wrong: a draw with no note, a missing dash, a round that does not halve, a loser playing on", () => {
    const b = parseBracket("Semi-finals\nA 1 - 1 B\nC 3 1 D");
    expect(b.problems.map((p) => [p.line, p.message])).toEqual([
      [2, '"A 1 - 1 B" is a draw: say who went through after a bar, as  | A on penalties'],
      [3, 'put a dash between the scores, as  Ravens 3 - 1 Otters  ("C 3 1 D" has none)'],
    ]);
    const c = parseBracket("Quarter-finals\nA 1 - 0 B\nC 1 - 0 D\nE 1 - 0 F\nG 1 - 0 H\nSemi-finals\nB v C\nE v G\nH v A");
    expect(c.problems.map((p) => [p.line, p.message])).toEqual([
      [6, '"Semi-finals" has 3 matches, but the 4 winners of "Quarter-finals" make 2'],
      [7, 'B lost in "Quarter-finals", so cannot play in "Semi-finals"'],
    ]);
    expect(parseBracket("Round one\nA 1 - 0 B\nC 1 - 0 D\nE 1 - 0 F").problems[0]?.message).toBe('"Round one" has 3 matches, so its winners cannot pair off into the next round: write an even number');
  });
});

describe("bracket: drawing", () => {
  it("lays each match centred on the two it comes from, a column a round", () => {
    const lay = layBracket(parseBracket(cup));
    const [qf = [], sf = [], fin = []] = lay.tops;
    // A note under a card leaves more room between them.
    expect(qf).toEqual([26, 104, 182, 260]);
    expect(sf[0]).toBe(((qf[0] as number) + (qf[1] as number)) / 2);
    expect(fin[0]).toBe(((sf[0] as number) + (sf[1] as number)) / 2);
    const xs = lay.cols.map((c) => c.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(lay.width).toBeGreaterThan((lay.cols[2]?.x ?? 0) + (lay.cols[2]?.w ?? 0));
  });

  it("draws a card a match, winners bold and losers quiet, the team followed lit, and the champion's place", () => {
    const el = draw(cup);
    expect(el.classList.contains("selfp-bracket")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Spring cup");
    expect(texts(el, ".selfp-bk-round")).toEqual(["Quarter-finals", "Semi-finals", "Final"]);
    expect(el.querySelectorAll(".selfp-bk-match")).toHaveLength(7);
    expect(el.querySelectorAll(".selfp-bk-match.is-filled")).toHaveLength(1);
    expect(texts(el, ".selfp-bk-team.is-win")).toEqual(["Ravens", "Foxes", "Swifts", "Stoats", "Foxes"]);
    expect(texts(el, ".selfp-bk-team.is-lose")).toEqual(["Otters", "Herons", "Badgers", "Wrens", "Ravens"]);
    expect(texts(el, ".selfp-bk-team.is-tbd")).toEqual(["winner of Swifts v Stoats"]);
    // Foxes are followed: their three cards are lit, and the two links they travel along.
    expect(el.querySelectorAll(".selfp-bk-match.is-lit")).toHaveLength(3);
    expect(el.querySelectorAll(".selfp-bk-link.is-lit")).toHaveLength(2);
    expect(el.querySelector(".selfp-bk-note")?.textContent).toBe("Swifts on penalties");
    const labels = Array.from(el.querySelectorAll(".selfp-bk-match")).map((g) => g.getAttribute("aria-label"));
    expect(labels[0]).toBe("Quarter-finals: Ravens 3, Otters 1; Ravens went through");
    expect(labels[5]).toBe("Semi-finals: Swifts against Stoats, not yet played");
    expect(el.querySelector(".selfp-bk-champ")?.getAttribute("aria-label")).toBe("Champion: still to be decided");
    // Seven links: six between rounds, one to the champion.
    expect(el.querySelectorAll(".selfp-bk-link")).toHaveLength(7);
    const svg = el.querySelector("svg");
    expect(svg?.getAttribute("viewBox")).toBe(`0 0 ${svg?.getAttribute("width")} ${svg?.getAttribute("height")}`);
  });

  it("shows the first problem under the drawing, and leaves text with no match alone", () => {
    const el = draw("Final\nLeeds 1 - 1 York");
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 2: "Leeds 1 - 1 York" is a draw: say who went through after a bar, as  | Leeds on penalties.');
    const plain = draw("Quarter-finals\nSemi-finals");
    expect(plain.classList.contains("selfp-bracket")).toBe(false);
    expect(plain.textContent).toBe("Quarter-finals\nSemi-finals");
  });
});
