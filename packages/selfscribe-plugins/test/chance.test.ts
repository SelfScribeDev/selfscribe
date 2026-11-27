// @vitest-environment happy-dom
// Habits, dice and picks (v1.7).

import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditHost, EditRequest, HydrateContext } from "selfscribe/client";
import { createHabitClient, dayOf, isoOf, parseHabits, streaks, toggled } from "../src/client/habit.js";
import { createDiceClient, createPickClient, cryptoRandom, describeRoll, parseDice, parsePick, range, roll, shufflePath, type RandomInt } from "../src/client/dice.js";

const ctx: HydrateContext = { name: "x", root: document, warnOnce: () => undefined };

function marked(tag: string, name: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute("data-self-plugin", name);
  el.textContent = text;
  document.body.append(el);
  return el;
}

/** A random source that gives back `values` in turn (each taken modulo n). */
function seq(...values: number[]): RandomInt {
  let i = 0;
  return (n) => (values[i++ % values.length] as number) % n;
}

afterEach(() => {
  document.body.innerHTML = "";
});

const D = (iso: string) => dayOf(iso) as number;

describe("habit", () => {
  it("reads a log, habits: order, own lines, a title and days:", () => {
    const log = parseHabits("# Autumn\nhabits: read, run\ndays: 14\n2026-09-21 run read\n- 2026-09-22: read, stretch\n2026-02-30 run\nwater: 2026-09-20 2026-09-21\n// 2026-09-23 run");
    expect(log.title).toBe("Autumn");
    expect(log.span).toBe(14);
    expect(log.habits.map((h) => h.name)).toEqual(["read", "run", "stretch", "water"]);
    expect([...log.habits[0]!.days].map(isoOf)).toEqual(["2026-09-21", "2026-09-22"]);
    expect([...log.habits[1]!.days].map(isoOf)).toEqual(["2026-09-21"]);
    expect(log.habits[3]?.line).toBe(6);
    expect(log.habits[3]?.days.size).toBe(2);
  });

  it("counts the current streak through yesterday, and the best", () => {
    const days = new Set(["2026-09-10", "2026-09-11", "2026-09-12", "2026-09-13", "2026-09-20", "2026-09-21"].map(D));
    expect(streaks(days, D("2026-09-22"))).toEqual({ current: 2, best: 4 });
    expect(streaks(days, D("2026-09-21"))).toEqual({ current: 2, best: 4 });
    expect(streaks(days, D("2026-09-23"))).toEqual({ current: 0, best: 4 });
    expect(streaks(new Set(), D("2026-09-23"))).toEqual({ current: 0, best: 0 });
  });

  it("marks today done where the habit lives: today's line, a new line, or its own line", () => {
    const t = D("2026-09-22");
    expect(toggled("2026-09-21 run\n2026-09-22 read\n", "run", t, true)).toBe("2026-09-21 run\n2026-09-22 read run\n");
    expect(toggled("2026-09-21 run, read\n", "read", t, true)).toBe("2026-09-21 run, read\n2026-09-22 read\n");
    // Newest first: the new line goes on top.
    expect(toggled("# H\n2026-09-21 run\n2026-09-20 run\n", "run", t, true)).toBe("# H\n2026-09-22 run\n2026-09-21 run\n2026-09-20 run\n");
    expect(toggled("habits: run\n", "run", t, true)).toBe("habits: run\n2026-09-22 run\n");
    expect(toggled("run: 2026-09-21\n", "run", t, true)).toBe("run: 2026-09-21 2026-09-22\n");
  });

  it("takes today out again, and drops a line left with only its date", () => {
    const t = D("2026-09-22");
    expect(toggled("2026-09-22 read run\n", "run", t, false)).toBe("2026-09-22 read\n");
    expect(toggled("2026-09-22: read, run\n", "READ", t, false)).toBe("2026-09-22: run\n");
    expect(toggled("2026-09-21 run\n2026-09-22 run\n", "run", t, false)).toBe("2026-09-21 run\n");
    expect(toggled("run: 2026-09-21 2026-09-22\n", "run", t, false)).toBe("run: 2026-09-21\n");
  });

  it("draws a row per habit and a tick that writes today into the text", async () => {
    let text = "# Habits\n\n```habit\nhabits: run, read\n2026-09-20 run\n2026-09-21 run read\n```\n";
    const requests: EditRequest[] = [];
    const edits: EditHost = {
      read: async () => text,
      propose: async (_el, req) => {
        requests.push(req);
        const c = req.changes[0]!;
        const bytes = new TextEncoder().encode(text);
        const dec = new TextDecoder();
        if (dec.decode(bytes.subarray(c.from, c.to)) !== c.expect) return false;
        text = dec.decode(bytes.subarray(0, c.from)) + c.insert + dec.decode(bytes.subarray(c.to));
        return true;
      },
    };
    const el = marked("pre", "habit", "habits: run, read\n2026-09-20 run\n2026-09-21 run read\n");
    createHabitClient({ days: "14" }, { now: () => new Date(2026, 8, 22, 9) }).hydrate(el, { ...ctx, edits });
    const rows = el.querySelectorAll(".selfp-habit-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.querySelectorAll(".selfp-habit-day")).toHaveLength(14);
    expect(rows[0]?.querySelectorAll(".selfp-habit-day.is-done")).toHaveLength(2);
    expect(rows[0]?.querySelector(".selfp-habit-now")?.textContent).toBe("2 days");
    const tick = el.querySelector<HTMLButtonElement>('button.selfp-habit-tick[data-i="1"]')!;
    expect(tick.getAttribute("aria-pressed")).toBe("false");
    tick.click();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.label).toBe("Habit");
    expect(text).toContain("2026-09-21 run read\n2026-09-22 read\n```");
    expect(el.querySelector('button.selfp-habit-tick[data-i="1"]')?.getAttribute("aria-pressed")).toBe("true");
    // And off again, before the page is drawn again.
    (el.querySelector('button.selfp-habit-tick[data-i="1"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(text).toContain("2026-09-21 run read\n```");
  });

  it("reads a day with the arrow keys, and shows rows without buttons when read-only", () => {
    const el = marked("pre", "habit", "2026-09-21 run\n");
    createHabitClient({}, { now: () => new Date(2026, 8, 22) }).hydrate(el, ctx);
    expect(el.querySelectorAll("button")).toHaveLength(0);
    expect(el.querySelectorAll(".selfp-habit-day")).toHaveLength(28);
    const svg = el.querySelector("svg.selfp-habit-days")!;
    svg.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(el.querySelector(".selfp-habit-read")?.textContent).toBe("run, Tue 22 Sep (today): not done");
    svg.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(el.querySelector(".selfp-habit-read")?.textContent).toBe("run, Mon 21 Sep: done");
  });

  it("explains itself when there are no habits", () => {
    const el = marked("pre", "habit", "nothing here");
    createHabitClient().hydrate(el, ctx);
    expect(el.textContent).toContain("Write one line a day");
  });
});

describe("dice", () => {
  it("reads tabletop notation with a label, and refuses what is not dice", () => {
    expect(parseDice("2d6")).toMatchObject({ notation: "2d6", label: "", terms: [{ sign: 1, count: 2, sides: 6 }] });
    expect(parseDice("d20 + 3 initiative")).toMatchObject({ notation: "d20+3", label: "initiative" });
    expect(parseDice("4d6kh3")?.terms[0]?.keep).toEqual({ high: true, n: 3 });
    expect(parseDice("d%")?.terms[0]?.sides).toBe(100);
    expect(parseDice("1d8+1d6-1")?.terms.map((t) => t.sign)).toEqual([1, 1, -1]);
    for (const bad of ["", "7", "hello", "2d1", "0d6", "2d6kh3", "2d6!", "999d6"]) expect(parseDice(bad), bad).toBeNull();
  });

  it("rolls with the random source it is given, keeping the highest or lowest", () => {
    const r = roll(parseDice("2d6+3")!, seq(2, 3));
    expect(r.total).toBe(3 + 4 + 3);
    expect(describeRoll(r)).toBe("2d6 (3, 4) + 3 = 10");
    const k = roll(parseDice("4d6kh3")!, seq(0, 5, 2, 3));
    expect(k.total).toBe(6 + 3 + 4);
    expect(describeRoll(k)).toBe("4d6kh3 ([1], 6, 3, 4) = 13");
    expect(roll(parseDice("2d20kl1")!, seq(14, 4)).total).toBe(5);
    expect(range(parseDice("2d6-1")!)).toEqual([1, 11]);
  });

  it("draws uniformly from crypto.getRandomValues", () => {
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues");
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) seen.add(cryptoRandom(6));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("is a button that rolls on click and rolls again", () => {
    const el = marked("span", "dice", "d20 initiative");
    createDiceClient({ random: seq(11, 2), motion: false }).hydrate(el, ctx);
    const btn = el.querySelector("button")!;
    expect(btn.getAttribute("aria-label")).toBe("Roll initiative, d20");
    expect(el.querySelector(".selfp-dice-value")?.textContent).toBe("");
    btn.click();
    expect(el.querySelector(".selfp-dice-value")?.textContent).toBe("12");
    expect(btn.title).toContain("1d20 (12) = 12");
    btn.click();
    expect(el.querySelector(".selfp-dice-value")?.textContent).toBe("3");
    expect(el.querySelector("[aria-live]")?.textContent).toContain("initiative, d20: 3");
  });

  it("tumbles for a moment, then shows the chosen total", () => {
    vi.useFakeTimers();
    const el = marked("span", "dice", "1d6");
    createDiceClient({ random: seq(4), motion: true }).hydrate(el, ctx);
    el.querySelector("button")!.click();
    expect(el.classList.contains("is-rolling")).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(el.classList.contains("is-rolling")).toBe(false);
    expect(el.querySelector(".selfp-dice-value")?.textContent).toBe("5");
    vi.useRealTimers();
  });

  it("leaves text that is not dice alone", () => {
    const el = marked("span", "dice", "a lot");
    createDiceClient().hydrate(el, ctx);
    expect(el.textContent).toBe("a lot");
  });
});

describe("pick", () => {
  it("reads a question and bullets, or bare lines", () => {
    expect(parsePick("Dinner?\n- Pasta\n- Soup\n")).toEqual({ title: "Dinner?", options: ["Pasta", "Soup"] });
    expect(parsePick("# Who\nAna\nBen")).toEqual({ title: "Who", options: ["Ana", "Ben"] });
    expect(parsePick("1. One\n2) Two").options).toEqual(["One", "Two"]);
  });

  it("shuffles along a path that ends on the pick and never stays put", () => {
    const path = shufflePath(4, 2, 10, seq(0, 1, 2, 0, 1, 2, 0, 1, 2));
    expect(path).toHaveLength(10);
    expect(path[9]).toBe(2);
    for (let i = 1; i < path.length; i++) expect(path[i]).not.toBe(path[i - 1]);
  });

  it("picks one at once with reduced motion, after a shuffle otherwise", () => {
    const el = marked("pre", "pick", "Dinner?\n- Pasta\n- Curry\n- Soup");
    createPickClient({ random: seq(1), motion: false }).hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-pick-opt")).toHaveLength(3);
    el.querySelector("button")!.click();
    expect(el.querySelector(".is-picked")?.textContent).toBe("Curry");
    expect(el.querySelector(".selfp-pick-read")?.textContent).toBe("Picked: Curry");
    expect(el.querySelector("button")?.textContent).toBe("Pick again");

    vi.useFakeTimers();
    const el2 = marked("pre", "pick", "- A\n- B\n- C");
    createPickClient({ random: seq(2), motion: true }).hydrate(el2, ctx);
    el2.querySelector("button")!.click();
    expect(el2.querySelector(".selfp-pick-root")?.classList.contains("is-shuffling")).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(el2.querySelector(".is-picked")?.textContent).toBe("C");
    expect(el2.querySelectorAll(".is-on")).toHaveLength(0);
    vi.useRealTimers();
  });
});
