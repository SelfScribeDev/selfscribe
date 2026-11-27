// @vitest-environment happy-dom
// `hours`: a day as a ring, or a week as seven rows.

import { describe, expect, it } from "vitest";
import { createClockClient, drawClock, lastsFor, parseClock, readDays, readTime, sayLength } from "../src/client/hours.js";

const nurse = "# A nurse on days\nSleep: 22:30 to 06:30\n> Shift: 07:00 to 19:30\nPills: 8am, 8pm | with food";
const drawn = (text: string) => {
  const el = document.createElement("pre");
  drawClock(document, el, parseClock(text));
  return el;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("clock", () => {
  it("reads spans, moments, a lit thing and a note, and runs a span over midnight", () => {
    const c = parseClock(nurse);
    expect(c.problems).toEqual([]);
    expect(c.mode).toBe("24");
    expect(c.things.map((t) => [t.name, t.said, t.lit, t.note, lastsFor(t)])).toEqual([
      ["Sleep", "22:30 to 06:30", false, "", "8 h"],
      ["Shift", "07:00 to 19:30", true, "", "12 h 30 min"],
      ["Pills", "08:00, 20:00", false, "with food", "twice"],
    ]);
    expect(c.things[0]?.parts[0]).toMatchObject({ from: 1350, to: 1830, point: false });
    expect(c.things[2]?.parts.map((p) => [p.from, p.point])).toEqual([[480, true], [1200, true]]);
    expect(parseClock("All day: 0 to 24").things[0]?.parts[0]).toMatchObject({ from: 0, to: 1440 });
  });

  it("reads a time as people write it, and refuses what is not one", () => {
    const cases: [string, number][] = [["7", 420], ["7am", 420], ["07:00", 420], ["7.30pm", 1170], ["7 p.m.", 1140], ["12am", 0], ["12pm", 720], ["noon", 720], ["Midnight", 0], ["0730", 450], ["19h", 1140]];
    expect(cases.map(([t]) => readTime(t))).toEqual(cases.map(([, m]) => m));
    for (const t of ["25", "13pm", "7:75", "soon", ""]) expect(readTime(t)).toBeNull();
    expect(sayLength(45)).toBe("45 min");
  });

  it("puts things whose times overlap on separate rings", () => {
    const c = parseClock("Sleep: 23:00 to 07:00\nWork: 09:00 to 17:30\nGym: 17:00 to 18:00\nTea: 18:00 to 19:00\nAlarm: 06:45");
    expect(c.things.map((t) => t.parts[0]?.ring)).toEqual([0, 0, 1, 0, 0]);
    expect(c.rings).toBe(2);
    // On a twelve-hour face, the night meets the working day.
    const twelve = parseClock("12 hours\nWork: 09:00 to 17:30\nSleep: 23:00 to 07:00");
    expect(twelve.mode).toBe("12");
    expect(twelve.things.map((t) => t.parts[0]?.ring)).toEqual([0, 1]);
  });

  it("reads days, and draws a week of seven rows when a line names them", () => {
    expect(readDays("Mon to Fri").days).toEqual([0, 1, 2, 3, 4]);
    expect(readDays("sat, SUN").days).toEqual([5, 6]);
    expect(readDays("Fri-Mon").days).toEqual([0, 4, 5, 6]);
    expect(readDays("weekends").days).toEqual([5, 6]);
    expect(readDays("Funday").bad).toBe("funday");
    const week = "Work: Mon to Fri 09:00 to 17:30\nSwim: Sat, Sun 7am\nParty: Fri 22:00 to 02:00\nSleep: midnight to 7";
    const c = parseClock(week);
    expect(c.mode).toBe("week");
    expect(c.things.map((t) => t.said)).toEqual(["Mon to Fri 09:00 to 17:30", "Sat, Sun 07:00", "Fri 22:00 to 02:00", "00:00 to 07:00"]);
    const el = drawn(week);
    expect(texts(el, ".selfp-ck-day")).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(el.querySelector(".selfp-ck-dial")).toBeNull();
    const tracks = Array.from(el.querySelectorAll(".selfp-ck-track"));
    expect(tracks.map((t) => t.querySelectorAll(".selfp-ck-seg").length)).toEqual([2, 2, 2, 2, 3, 2, 1]);
    // The party's last two hours fall on Saturday morning.
    const sat = Array.from(tracks[5]?.querySelectorAll<HTMLElement>(".selfp-ck-seg") ?? []).map((s) => [s.style.left, s.style.width]);
    expect(sat).toContainEqual(["0%", "8.33%"]);
    expect(tracks[6]?.querySelectorAll(".selfp-ck-pip")).toHaveLength(1);
    expect(texts(el, ".selfp-ck-at")).toEqual(["00:00", "06:00", "12:00", "18:00", "24:00"]);
  });

  it("says in plain words what it could not read, and draws the rest", () => {
    const c = parseClock("Work: 9 to 5\nLunch: 12 to 12\nGym: 25:00\nChurch: Sinday 10am\nno colon");
    expect(c.things.map((t) => t.name)).toEqual(["Work"]);
    expect(c.problems.map((p) => p.message)).toEqual([
      '"Lunch" starts and ends at 12:00: write two different times',
      '"25:00" is not a time: write 07:00, 7am or 7.30pm',
      '"sinday" is not a day: write Mon to Fri, Sat, Sun, or weekdays',
      'write each line as  What: 09:00 to 17:30  ("no colon" has no times after a colon)',
    ]);
    // `9 to 5` runs through the night: no am or pm says otherwise.
    expect(lastsFor(c.things[0] as never)).toBe("20 h");
    expect(drawn("Work: 9 to 5\nGym: 25:00").querySelector(".selfp-problem")?.textContent).toBe('Line 2: "25:00" is not a time: write 07:00, 7am or 7.30pm.');
  });

  it("draws a dial with midnight at the top, an arc a span, a dot a moment, and a legend", () => {
    const el = drawn(nurse);
    const dial = el.querySelector(".selfp-ck-dial") as Element;
    expect(dial.getAttribute("viewBox")).toBe("-132 -132 264 264");
    expect(texts(dial, ".selfp-ck-hour")).toEqual(["0", "6", "12", "18"]);
    expect(dial.querySelectorAll(".selfp-ck-tick")).toHaveLength(24);
    expect(dial.querySelectorAll(".selfp-ck-arc")).toHaveLength(2);
    expect(dial.querySelectorAll(".selfp-ck-dot")).toHaveLength(2);
    // Shift: 07:00 is low on the right, 19:30 high on the left, the long way round.
    expect(dial.querySelectorAll(".selfp-ck-arc")[1]?.getAttribute("d")).toBe("M67.61 18.12A70 70 0 1 1 -64.67 -26.79");
    expect(dial.querySelector(".selfp-ck-dot")?.getAttribute("cx")).toBe("74.48");
    expect(el.querySelector(".selfp-ck-box.has-lit .selfp-ck-thing.is-lit")).not.toBeNull();
    expect(texts(el, ".selfp-ck-legend b")).toEqual(["Sleep", "Shift", "Pills"]);
    expect(Array.from(el.querySelectorAll(".selfp-ck-legend li")).map((li) => li.getAttribute("aria-label"))).toEqual([
      "Sleep: 22:30 to 06:30, 8 h",
      "Shift: 07:00 to 19:30, 12 h 30 min",
      "Pills: 08:00, 20:00, twice. with food",
    ]);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("A nurse on days");
  });

  it("draws a twelve-hour face with 12 at the top", () => {
    const el = drawn("12 hours\nNap: 1pm to 3pm");
    expect(texts(el, ".selfp-ck-hour")).toEqual(["12", "3", "6", "9"]);
    expect(el.querySelectorAll(".selfp-ck-tick")).toHaveLength(12);
    expect(el.querySelector(".selfp-ck-dial")?.getAttribute("aria-label")).toBe("A 12-hour clock face, midnight at the top");
  });

  it("leaves text with no times alone", () => {
    const pre = document.createElement("pre");
    pre.textContent = "Note: buy milk";
    void createClockClient().hydrate(pre, {} as never);
    expect(pre.classList.contains("selfp-hours")).toBe(false);
    expect(pre.textContent).toBe("Note: buy milk");
    const good = document.createElement("pre");
    good.textContent = nurse;
    void createClockClient().hydrate(good, {} as never);
    expect(good.querySelectorAll(".selfp-ck-legend li")).toHaveLength(3);
  });
});
