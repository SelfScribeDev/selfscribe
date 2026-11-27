// @vitest-environment happy-dom
// `quadrant`: things placed on two axes, with the four corners named.

import { describe, expect, it } from "vitest";
import { createQuadrantClient, layoutQuadrant, parseQuadrant, quarterOf, wrapLabel } from "../src/client/quadrant.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createQuadrantClient().hydrate(pre, {} as never);
  return pre;
};

const build = "# What to build next\nacross: Effort | low | high\nup: Impact | low | high\ncorners: Quick wins | Big bets | Fill-ins | Money pits\nDark mode: 2, 8\nOffline sync: 9, 9\n> New onboarding: 4, 7";

describe("quadrant", () => {
  it("reads the axes, the corners, each thing and the lit one", () => {
    const q = parseQuadrant(build);
    expect(q.problems).toEqual([]);
    expect(q.title).toBe("What to build next");
    expect(q.across).toEqual({ name: "Effort", low: "low", high: "high" });
    expect(q.up).toEqual({ name: "Impact", low: "low", high: "high" });
    expect(q.corners).toEqual(["Quick wins", "Big bets", "Fill-ins", "Money pits"]);
    expect(q.things.map((t) => [t.name, t.x, t.y, t.lit])).toEqual([["Dark mode", 0.2, 0.8, false], ["Offline sync", 0.9, 0.9, false], ["New onboarding", 0.4, 0.7, true]]);
    expect(q.things.map(quarterOf)).toEqual([0, 1, 0]);
  });

  it("reads percentages, words, odd spacing, and 0 to 100 when a number is over 10", () => {
    const q = parseQuadrant("Hiring:30%,80%\nRent :  high  low | the lease ends in May\nPark: mid / mid");
    expect(q.problems).toEqual([]);
    expect(q.things.map((t) => [t.x, t.y])).toEqual([[0.3, 0.8], [0.8, 0.2], [0.5, 0.5]]);
    expect(q.things[1]?.note).toBe("the lease ends in May");
    expect(parseQuadrant("A: 20, 90\nB: 5, 50").things.map((t) => [t.x, t.y])).toEqual([[0.2, 0.9], [0.05, 0.5]]);
    // An axis with only its name, or only its ends.
    expect(parseQuadrant("across: Cost\nup: rare | often\nA: 1, 1").up).toEqual({ name: "", low: "rare", high: "often" });
    expect(parseQuadrant("across: Cost\nA: 1, 1").across).toEqual({ name: "Cost", low: "", high: "" });
  });

  it("says in plain words what it could not place, and still draws the rest", () => {
    const q = parseQuadrant("Fine: 2, 2\nno colon here\nVague: somewhere\nFar: 150, 5\ncorners: a | b | c | d | e");
    expect(q.things.map((t) => t.name)).toEqual(["Fine", "Far"]);
    expect(q.problems.map((p) => p.line)).toEqual([2, 3, 4, 5]);
    expect(q.problems[0]?.message).toContain('"no colon here" has no colon');
    expect(q.problems[1]?.message).toContain("Vague: 3, 7");
    expect(q.problems[2]?.message).toContain("off the plot");
    expect(q.things[1]?.x).toBe(1);
    expect(q.problems[3]?.message).toContain("this line has 5");
  });

  it("wraps a long label into two lines and cuts what is left", () => {
    expect(wrapLabel("Dark mode")).toEqual(["Dark mode"]);
    expect(wrapLabel("A new way to sign in with a passkey")).toEqual(["A new way to sign in", "with a passkey"]);
    expect(wrapLabel("Supercalifragilisticexpialidocious")).toEqual(["Supercalifragilistic", "expialidocious"]);
    expect(wrapLabel("Move every customer over to the new billing system this year")[1]).toMatch(/…$/);
  });

  it("puts a label right of its dot in the left half and left of it in the right half, inside the plot", () => {
    const L = layoutQuadrant(parseQuadrant(build));
    const [dark, sync] = L.places;
    expect(dark?.anchor).toBe("start");
    expect(dark?.tx).toBeGreaterThan(dark?.cx ?? 0);
    expect(sync?.anchor).toBe("end");
    expect(sync?.tx).toBeLessThan(sync?.cx ?? 0);
    for (const p of L.places) {
      expect(p.box.x).toBeGreaterThanOrEqual(L.x0);
      expect(p.box.x + p.box.w).toBeLessThanOrEqual(L.x0 + 360);
    }
  });

  it("spreads things at the same place apart and keeps their labels off each other", () => {
    const q = parseQuadrant("One: 3, 3\nTwo: 3, 3\nThree: 3.1, 3\nFour: 3, 3.6\nFive: 3.2, 3.4");
    const L = layoutQuadrant(q);
    const dots = L.places.map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`);
    expect(new Set(dots).size).toBe(5);
    for (let i = 0; i < L.places.length; i++)
      for (let j = i + 1; j < L.places.length; j++) {
        const a = (L.places[i] as { box: { x: number; y: number; w: number; h: number } }).box;
        const b = (L.places[j] as { box: { x: number; y: number; w: number; h: number } }).box;
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart).toBe(true);
      }
    expect(L.places.some((p) => p.lead)).toBe(true);
  });

  it("draws a plot with a cross, corner names, axis words, and a reachable dot for each thing", () => {
    const el = draw(build);
    expect(el.classList.contains("selfp-quadrant")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("What to build next");
    const svg = el.querySelector("svg.selfp-qd-svg") as SVGElement;
    expect(svg.getAttribute("viewBox")).toBe("0 0 392 392");
    expect(svg.classList.contains("has-lit")).toBe(true);
    expect(Array.from(el.querySelectorAll(".selfp-qd-corner")).map((n) => n.textContent)).toEqual(["Quick wins", "Big bets", "Fill-ins", "Money pits"]);
    expect(Array.from(el.querySelectorAll(".selfp-qd-axis.is-name")).map((n) => n.textContent)).toEqual(["Effort", "Impact"]);
    expect(el.querySelector(".selfp-qd-axis[transform]")?.getAttribute("transform")).toMatch(/^rotate\(-90/);
    const things = Array.from(el.querySelectorAll(".selfp-qd-thing"));
    expect(things.map((g) => g.getAttribute("tabindex"))).toEqual(["0", "0", "0"]);
    expect(things[0]?.getAttribute("aria-label")).toBe("Dark mode: Effort 2, Impact 8, in Quick wins");
    expect(el.querySelectorAll(".selfp-qd-thing.is-lit .selfp-qd-ring")).toHaveLength(1);
    expect(el.querySelector(".selfp-problem")).toBeNull();
  });

  it("leaves text with nothing placed alone, and shows the first problem with a count", () => {
    expect(draw("Just a note: about something").classList.contains("selfp-quadrant")).toBe(false);
    const el = draw("A: 1, 1\nB: here\nC: there");
    expect(el.querySelector(".selfp-problem")?.textContent).toMatch(/^Line 2: .*\(1 more\)$/);
    expect(el.querySelectorAll(".selfp-qd-thing")).toHaveLength(1);
  });
});
