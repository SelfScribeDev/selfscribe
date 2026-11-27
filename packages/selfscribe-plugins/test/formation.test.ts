// @vitest-environment happy-dom
// `formation`: players placed on a pitch or court.

import { describe, expect, it } from "vitest";
import { createFormationClient, fitName, layFormation, parseFormation } from "../src/client/formation.js";

const side = "# How we line up\nfootball 4-3-3\n1 Okafor\n2 Lindqvist | 3 Marsh | 5 Adeyemi | 6 Barros\n8 Nakata | 4 Silva | 10 Rowe\n7 Ito | > 9 Hartmann | 11 Diallo";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createFormationClient().hydrate(pre, {} as never);
  return pre;
};

describe("formation: reading", () => {
  it("reads the sport, the shape and each line of players from the back", () => {
    const f = parseFormation(side);
    expect(f.title).toBe("How we line up");
    expect(f.sport).toBe("football");
    expect(f.problems).toEqual([]);
    expect(f.teams).toHaveLength(1);
    expect(f.teams[0]?.shape).toEqual([4, 3, 3]);
    expect(f.teams[0]?.lines.map((l) => l.players.map((p) => p.number))).toEqual([["1"], ["2", "3", "5", "6"], ["8", "4", "10"], ["7", "9", "11"]]);
    expect(f.teams[0]?.lines[3]?.players[1]).toEqual({ number: "9", name: "Hartmann", lit: true });
  });

  it("is forgiving: soccer, a shape on its own, names with no numbers, a second side against the first", () => {
    expect(parseFormation("soccer\n1 A\n2 B").sport).toBe("football");
    expect(parseFormation("4-4-2\nKeeper\nA | B | C | D").teams[0]?.shape).toEqual([4, 4, 2]);
    const f = parseFormation("basketball\nAnna Berg | Cleo\nDee\nagainst Lions 2-1\nEve | Fay\nGus");
    expect(f.sport).toBe("basketball");
    expect(f.teams.map((t) => [t.name, t.shape])).toEqual([["", []], ["Lions", [2, 1]]]);
    expect(f.teams[0]?.lines[0]?.players[0]).toEqual({ number: "", name: "Anna Berg", lit: false });
    expect(f.problems).toEqual([]);
  });

  it("says when the shape and the lines disagree, a side is too big, or a sport is not drawn", () => {
    const f = parseFormation("football 4-3-3\n1 Okafor\n2 A | 3 B | 5 C | 6 D\n8 E | 4 F | 10 G | 14 H | 15 I\n7 J | 9 K | 11 L");
    expect(f.problems.map((p) => [p.line, p.message])).toEqual([
      [1, "a football side has 11 players on the pitch, and this one has 13"],
      [4, "the shape 4-3-3 puts 3 in this line, but it has 5 (E, F, G, H, I)"],
    ]);
    expect(parseFormation("football 4-4-2\n1 A\n2 B | 3 C").problems[0]?.message).toBe("the shape 4-4-2 makes 3 lines in front of the goalkeeper, but 1 are written");
    const net = parseFormation("netball\nGK Ann | GD Bea");
    expect(net.sport).toBe("plain");
    expect(net.problems[0]?.message).toContain("netball is not drawn yet");
  });
});

describe("formation: layout and drawing", () => {
  it("spreads each line evenly across the pitch and the lines from the home goal to the front", () => {
    const lay = layFormation(parseFormation(side));
    expect([lay.width, lay.height]).toEqual([340, 515]);
    const ys = [...new Set(lay.spots.map((s) => s.y))];
    expect(ys).toHaveLength(4);
    // The goalkeeper is nearest the bottom, and each line further up than the one behind it.
    expect(ys).toEqual([...ys].sort((a, b) => b - a));
    const backs = lay.spots.filter((s) => s.row === 1).map((s) => s.x);
    expect(backs).toEqual([50, 130, 210, 290]);
    expect(lay.spots[0]?.x).toBe(170);
  });

  it("mirrors a second side into the other half", () => {
    const lay = layFormation(parseFormation("football\n1 A\n2 B | 3 C\nagainst\n1 X\n2 Y | 3 Z"));
    const home = lay.spots.filter((s) => s.team === 0).map((s) => s.y);
    const away = lay.spots.filter((s) => s.team === 1).map((s) => s.y);
    expect(Math.min(...home)).toBeGreaterThan(lay.height / 2);
    expect(Math.max(...away)).toBeLessThan(lay.height / 2);
    // Each away player stands where the home player would, turned end to end (the pitch is 514.1 tall before rounding up).
    expect((home[0] as number) + (away[0] as number)).toBeCloseTo(514.1, 1);
  });

  it("fits a long name in one line or two, cut where it must be", () => {
    expect(fitName("Hartmann", 12, true)).toEqual(["Hartmann"]);
    expect(fitName("Jan Vertonghen-Smith", 12, true)).toEqual(["Jan", "Vertonghen-…"]);
    expect(fitName("Mohamed Salah Hamed", 14, true)).toEqual(["Mohamed Salah", "Hamed"]);
    expect(fitName("Mohamed Salah Hamed", 14, false)).toEqual(["Mohamed Salah…"]);
  });

  it("draws the pitch, a numbered disc a player with the name under it, and the one lit", () => {
    const el = draw(side);
    expect(el.classList.contains("selfp-formation")).toBe(true);
    const svg = el.querySelector("svg.selfp-fn-svg.is-grass");
    expect(svg?.getAttribute("aria-label")).toBe("Football pitch, 4-3-3");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 340 515");
    expect(el.querySelectorAll(".selfp-fn-player")).toHaveLength(11);
    expect(Array.from(el.querySelectorAll(".selfp-fn-num")).map((n) => n.textContent).slice(0, 3)).toEqual(["1", "2", "3"]);
    const lit = el.querySelector(".selfp-fn-player.is-lit");
    expect(lit?.querySelector(".selfp-fn-name")?.textContent).toBe("Hartmann");
    expect(lit?.querySelector(".selfp-fn-halo")).not.toBeNull();
    expect(lit?.getAttribute("aria-label")).toBe("9 Hartmann, up front");
    expect(el.querySelector(".selfp-fn-player")?.getAttribute("aria-label")).toBe("1 Okafor, in goal");
    expect(el.querySelector(".selfp-fn-line")?.getAttribute("d")?.length).toBeGreaterThan(200);
    expect(el.querySelector(".selfp-fn-key")).toBeNull();
  });

  it("names both sides under a shared pitch, shows initials with no number, and leaves one name alone", () => {
    const el = draw("basketball\nAnna Berg | Cleo\nagainst Lions\nEve | Fay");
    expect(el.querySelector("svg")?.classList.contains("is-court")).toBe(true);
    expect(el.querySelector(".selfp-fn-num")?.textContent).toBe("AB");
    expect(el.querySelector(".selfp-fn-key")?.textContent).toBe("HomeLions");
    expect(el.querySelectorAll(".selfp-fn-player.is-away")).toHaveLength(2);
    // A side of one line has no back and front to speak of.
    expect(el.querySelector(".selfp-fn-player.is-away")?.getAttribute("aria-label")).toBe("Eve, Lions");
    expect(el.querySelector(".selfp-fn-player")?.getAttribute("aria-label")).toBe("Anna Berg, Home");
    expect(draw("football\n1 Okafor").classList.contains("selfp-formation")).toBe(false);
  });
});
