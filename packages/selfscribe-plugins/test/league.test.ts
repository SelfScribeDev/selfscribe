// @vitest-environment happy-dom
// `league`: a league or group table worked out from the results.

import { describe, expect, it } from "vitest";
import { createLeagueClient, parseLeague, rankTeams, readOrder, teamKey } from "../src/client/league.js";

const fives = "# Thursday five-a-side\nRavens 3 - 1 Otters\nFoxes 2 - 2 Herons\nRavens 1 - 0 Foxes\nOtters 4 - 2 > Herons\nHerons - Ravens | 4 Dec\nOtters - Foxes | 4 Dec\ntop 2";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createLeagueClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const row = (t: { name: string; played: number; won: number; drawn: number; lost: number; for: number; against: number; points: number; form: string[] }) => [t.name, t.played, t.won, t.drawn, t.lost, t.for, t.against, t.points, t.form.join("")];

describe("league: reading", () => {
  it("works out each team's row and ranks them: points, then goal difference", () => {
    const lg = parseLeague(fives);
    expect(lg.problems).toEqual([]);
    expect(lg.top).toBe(2);
    expect(lg.groups).toHaveLength(1);
    const g = lg.groups[0];
    expect(g?.name).toBe("Thursday five-a-side");
    expect(g?.teams.map(row)).toEqual([
      ["Ravens", 2, 2, 0, 0, 4, 1, 6, "WW"],
      ["Otters", 2, 1, 0, 1, 5, 5, 3, "LW"],
      // Level on a point: Foxes have the better goal difference.
      ["Foxes", 2, 0, 1, 1, 2, 3, 1, "DL"],
      ["Herons", 2, 0, 1, 1, 4, 6, 1, "DL"],
    ]);
    expect(g?.teams.find((t) => t.name === "Herons")?.lit).toBe(true);
    expect(g?.toPlay.map((m) => [m.home, m.away, m.note])).toEqual([["Herons", "Ravens", "4 Dec"], ["Otters", "Foxes", "4 Dec"]]);
  });

  it("splits level teams by the matches between them when the tie-break says so", () => {
    const games = "A 1 - 0 B\nA 0 - 0 C\nB 3 - 0 C\nB 2 - 2 D";
    expect(parseLeague(games).groups[0]?.teams.map((t) => t.name)).toEqual(["B", "A", "D", "C"]);
    const h2h = parseLeague(`tie-break head-to-head\n${games}`);
    expect(h2h.order).toEqual(["points", "head-to-head", "name"]);
    // A beat B; C and D never met, so their names decide.
    expect(h2h.groups[0]?.teams.map((t) => t.name)).toEqual(["A", "B", "C", "D"]);
    expect(readOrder("h2h, gd then goals scored")).toEqual(["points", "head-to-head", "difference", "for", "name"]);
    expect(readOrder("goal difference, luck")).toEqual({ bad: "luck" });
  });

  it("reads other points, several groups, flags, and teams whose names look like settings", () => {
    const lg = parseLeague("points 2 0 0\n# Group one\n🇲🇽 Mexico 2 - 1 South Africa\nMexico - Korea Republic\n# Group two\nTop Rank 2 - 0 Points Ahead\nbottom 1");
    expect(lg.points).toEqual([2, 0, 0]);
    expect(lg.bottom).toBe(1);
    expect(lg.groups.map((g) => g.name)).toEqual(["Group one", "Group two"]);
    // The flag is kept for the name, and the team is the same team without it.
    expect(lg.groups[0]?.teams.map((t) => [t.name, t.points])).toEqual([["🇲🇽 Mexico", 2], ["Korea Republic", 0], ["South Africa", 0]]);
    expect(lg.groups[0]?.toPlay[0]?.home).toBe("🇲🇽 Mexico");
    expect(lg.groups[1]?.teams.map((t) => t.name)).toEqual(["Top Rank", "Points Ahead"]);
    expect(teamKey("🇿🇦  South   Africa")).toBe("south africa");
    // With "##" groups, a "#" line is the block's title.
    const cup = parseLeague("# World Cup\n## Group A\nA 1 - 0 B\n## Group B\nC v D");
    expect([cup.title, ...cup.groups.map((g) => g.name)]).toEqual(["World Cup", "Group A", "Group B"]);
  });

  it("says in plain words what is wrong", () => {
    const lg = parseLeague("Mexico 2 1 South Africa\nRavens 1 - 0 Ravens\npoints 3 1\ntie-break luck\ntop two\nHello there\nA 1 - 0 B");
    expect(lg.problems.map((p) => [p.line, p.message])).toEqual([
      [1, 'put a dash between the scores, as  Ravens 3 - 1 Otters  ("Mexico 2 1 South Africa" has none)'],
      [2, "Ravens cannot play itself"],
      [3, "points needs three numbers, for a win, a draw and a loss, as  points 3 1 0"],
      [4, '"luck" is not a tie-break: write points, goal difference, goals for, head-to-head or name, in the order they count'],
      [5, "top needs a number of places, as  top 2"],
      [6, 'write a result as  Ravens 3 - 1 Otters, or a match still to play as  Ravens - Otters  ("Hello there" is neither)'],
    ]);
    expect(lg.groups[0]?.teams.map((t) => t.name)).toEqual(["A", "B"]);
  });

  it("ranks by name when nothing else splits them", () => {
    const zero = (name: string) => ({ name, key: name.toLowerCase(), played: 0, won: 0, drawn: 0, lost: 0, for: 0, against: 0, points: 0, form: [], lit: false });
    expect(rankTeams([zero("Wrens"), zero("ants"), zero("Bees")], [], ["points", "difference", "for", "head-to-head", "name"], [3, 1, 0]).map((t) => t.name)).toEqual(["ants", "Bees", "Wrens"]);
  });
});

describe("league: drawing", () => {
  it("draws a real table, the places that go through marked and ruled off, and the last results", () => {
    const el = draw(fives);
    expect(el.classList.contains("selfp-league")).toBe(true);
    const table = el.querySelector("table.selfp-lg-table");
    expect(table?.querySelector("caption")?.textContent).toBe("Thursday five-a-side");
    expect(texts(el, "thead th")).toEqual(["#", "Team", "P", "W", "D", "L", "GF", "GA", "GD", "Pts", "Last 5"]);
    expect(el.querySelector("thead abbr[title='Goal difference']")?.textContent).toBe("GD");
    expect(texts(el, "tbody th[scope=row]")).toEqual(["Ravens", "Otters", "Foxes", "Herons"]);
    expect(texts(el, "tbody td.selfp-lg-pts")).toEqual(["6", "3", "1", "1"]);
    expect(texts(el, "tbody td.selfp-lg-gd")).toEqual(["+3", "0", "−1", "−2"]);
    expect(el.querySelectorAll("tr.is-up")).toHaveLength(2);
    expect(el.querySelectorAll("tr.is-cut")).toHaveLength(1);
    expect(el.querySelector("tr.is-lit th")?.textContent).toBe("Herons");
    const first = el.querySelector("tbody tr");
    expect(texts(first as Element, ".selfp-lg-mark")).toEqual(["W", "W"]);
    expect(first?.querySelector(".selfp-lg-form .selfp-sr-only")?.textContent).toBe("Last 2 results, oldest first: won, won");
    expect(el.querySelector(".selfp-lg-key")?.textContent).toBe("The top 2 go through.");
    expect(texts(el, ".selfp-lg-fixtures li")).toEqual(["Herons v Ravens4 Dec", "Otters v Foxes4 Dec"]);
    expect(el.getAttribute("contenteditable")).toBe("false");
  });

  it("draws a table a group, and the first problem under them; text with no match stays as it is", () => {
    const el = draw("# Group one\nA 1 - 0 B\n# Group two\nC 2 - 2 D\nE v F\nbottom one");
    expect(texts(el, "caption")).toEqual(["Group one", "Group two"]);
    expect(el.querySelector(".selfp-lg-groups")?.classList.contains("is-many")).toBe(true);
    expect(el.querySelector(".selfp-problem")?.textContent).toBe("Line 6: bottom needs a number of places, as  bottom 2.");
    const plain = draw("Fixtures to come\nnone yet");
    expect(plain.classList.contains("selfp-league")).toBe(false);
    expect(plain.textContent).toBe("Fixtures to come\nnone yet");
  });

  it("marks the places that go down", () => {
    const el = draw("A 1 - 0 B\nB 1 - 0 C\nA 2 - 0 C\ntop 1\nbottom 1");
    expect(texts(el, "tr.is-up th")).toEqual(["A"]);
    expect(texts(el, "tr.is-down th")).toEqual(["C"]);
    expect(texts(el, "tr.is-cut-down th")).toEqual(["B"]);
    expect(el.querySelector(".selfp-lg-key")?.textContent).toBe("The top team goes through. The bottom team goes down.");
  });
});
