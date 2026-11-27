// @vitest-environment happy-dom
// `timezones`: one moment in several places.

import { describe, expect, it } from "vitest";
import { bandOf, clockText, createTimezonesClient, drawTimezones, findTime, offsetText, parseTimezones, readDate, stripOf, workOut, zoneOf } from "../src/client/timezones.js";
import { knownPlaces } from "../src/client/timezones-places.js";

const call = "Tuesday 3 March 2026, 15:00 London\nNew York, Toronto, São Paulo, Lagos, Delhi, Sydney";
// Thursday 26 November 2026, at noon in London.
const now = new Date(Date.UTC(2026, 10, 26, 12, 0));

const local = (text: string, reader: string | null = "Asia/Tokyo") => {
  const t = workOut(parseTimezones(text, now), reader, now);
  return t?.rows.map((r) => [r.name, r.at ? `${clockText(r.at.hour, r.at.minute, t.clock)}${r.at.shift ? ` ${r.at.shift > 0 ? "+" : ""}${r.at.shift}` : ""}` : "?", r.at?.band ?? "", r.at ? offsetText(r.at.offset) : ""]);
};

describe("timezones: reading", () => {
  it("reads the moment and the places, by city, country, short name or zone", () => {
    const tz = parseTimezones(call, now);
    expect(tz.problems).toEqual([]);
    expect(tz.moment).toMatchObject({ date: { y: 2026, m: 3, d: 3 }, hour: 15, minute: 0, place: "London", zone: "Europe/London", twelve: false });
    expect(tz.places.map((p) => p.zone)).toEqual(["America/New_York", "America/Toronto", "America/Sao_Paulo", "Africa/Lagos", "Asia/Kolkata", "Australia/Sydney"]);
    expect(["sao paulo", "Europe/Lisbon", "europe/lisbon", "ET", "Korea Republic", "St. John's", "Port Moresby", "Atlantis"].map(zoneOf)).toEqual([
      "America/Sao_Paulo",
      "Europe/Lisbon",
      "Europe/Lisbon",
      "America/New_York",
      "Asia/Seoul",
      "America/St_Johns",
      // Not in the table: found as the last part of a zone's name.
      "Pacific/Port_Moresby",
      null,
    ]);
  });

  it("reads times and dates the ways people write them", () => {
    expect(["15:00", "3pm", "3:30 p.m.", "15h45", "9.15", "noon", "midnight", "12am"].map((s) => findTime(s)).map((c) => c && [c.hour, c.minute, c.twelve])).toEqual([
      [15, 0, false], [15, 0, true], [15, 30, true], [15, 45, false], [9, 15, false], [12, 0, false], [0, 0, false], [0, 0, true],
    ]);
    expect(readDate("Tue 3rd March 2026,", 2025)).toEqual({ date: { y: 2026, m: 3, d: 3 }, weekday: null, plusDays: 0, said: 2 });
    expect(readDate("March 3, 2026", 2025)).toMatchObject({ date: { y: 2026, m: 3, d: 3 } });
    expect(readDate("3 Mar", 2027)).toMatchObject({ date: { y: 2027, m: 3, d: 3 } });
    expect(readDate("2026-03-03 at", 2025)).toMatchObject({ date: { y: 2026, m: 3, d: 3 } });
    expect(readDate("Friday", 2026)).toMatchObject({ date: null, weekday: 5 });
    expect(readDate("tomorrow", 2026)).toMatchObject({ date: null, plusDays: 1 });
    expect(readDate("31 February 2026", 2026)).toEqual({ bad: "31 February 2026" });
    const opts = parseTimezones("# Late call\n7pm Los Angeles\n> Chicago | London\nhours 8:30-18\n24-hour", now);
    expect(opts.title).toBe("Late call");
    expect(opts.work).toEqual([510, 1080]);
    expect(opts.clock).toBe(24);
    expect(opts.places.map((p) => [p.name, p.lit])).toEqual([["Chicago", true], ["London", false]]);
  });

  it("says in plain words what is wrong", () => {
    const tz = parseTimezones("Monday 3 March 2026, 15:00 London\nToronto, Atlantis\n17:00 Toronto", now);
    expect(tz.problems.map((p) => [p.line, p.message])).toEqual([
      [1, "3 March 2026 is a Tuesday, not a Monday"],
      [2, '"Atlantis" is not a place I know: write a city such as Lisbon, or a time zone such as Europe/Lisbon'],
      [3, "a block shows one moment, the one on line 1: put  17:00 Toronto  in a block of its own"],
    ]);
    expect(parseTimezones("Funday the 3rd, 15:00 London", now).problems[0]?.message).toBe('"Funday the 3rd" is not a date I can read: write it as  Tuesday 3 March 2026  or  2026-03-03, or leave it out for today');
    expect(parseTimezones("15:00\nLisbon", now).problems.map((p) => p.message)).toEqual(["say where 15:00 is, as  15:00 London"]);
    expect(parseTimezones("Lisbon, Porto", now).problems.map((p) => p.message)).toEqual(["write the moment on a line of its own, as  Tuesday 3 March 2026, 15:00 London"]);
    const crowd = parseTimezones(`15:00 London\n${Array.from({ length: 70 }, () => "Paris").join(", ")}`, now);
    expect([crowd.places.length, crowd.problems.map((p) => p.message)]).toEqual([60, ["a block shows at most 60 places: start another block for the rest"]]);
    // The place may come first.
    expect(parseTimezones("London, 15:00", now).moment).toMatchObject({ place: "London", zone: "Europe/London", date: null });
  });

  it("knows only zones the browser knows", () => {
    for (const [name, zone] of knownPlaces()) expect(() => new Intl.DateTimeFormat("en", { timeZone: zone }), `${name}: ${zone}`).not.toThrow();
  });
});

describe("timezones: working it out", () => {
  it("gives each place its local time, its day and its part of the day, with summer time right for the date", () => {
    expect(local(call)).toEqual([
      ["London", "15:00", "work", "UTC"],
      ["New York", "10:00", "work", "UTC−5"],
      ["Toronto", "10:00", "work", "UTC−5"],
      ["São Paulo", "12:00", "work", "UTC−3"],
      ["Lagos", "16:00", "work", "UTC+1"],
      ["Delhi", "20:30", "evening", "UTC+5:30"],
      ["Sydney", "02:00 +1", "night", "UTC+11"],
      ["Your time", "00:00 +1", "night", "UTC+9"],
    ]);
    // Six weeks on, London and New York are on summer time and Sydney is not.
    expect(local("Tuesday 14 April 2026, 15:00 London\nNew York, Sydney", null)).toEqual([
      ["London", "15:00", "work", "UTC+1"],
      ["New York", "10:00", "work", "UTC−4"],
      ["Sydney", "00:00 +1", "night", "UTC+10"],
    ]);
  });

  it("takes today, or the next day named, when there is no date", () => {
    const t = workOut(parseTimezones("17:00 Berlin\nToronto, Singapore", now), null, now);
    expect(t?.when).toBe("Thursday 26 November 2026, 17:00 in Berlin");
    expect(t?.rows.map((r) => r.at && [r.at.hour, r.at.shift])).toEqual([[17, 0], [11, 0], [0, 1]]);
    expect(workOut(parseTimezones("Friday 9am New York\nLondon", now), null, now)?.when).toBe("Friday 27 November 2026, 9:00 am in New York");
    // 7pm was written, so the clock is 12-hour.
    expect(local("7pm Los Angeles\nLondon", null)?.map((r) => r[1])).toEqual(["7:00 pm", "3:00 am +1"]);
  });

  it("shades the day around the moment and finds where the day changes", () => {
    const t = workOut(parseTimezones(call, now), null, now);
    const london = t?.rows[0];
    const strip = stripOf(london as never, [540, 1020]);
    // From 03:00 to 03:00: night until 07:00, early morning, working hours, evening, night.
    expect(strip.runs.map((r) => [Math.round(r.from * 24), Math.round(r.to * 24), r.band])).toEqual([
      [0, 4, "night"], [4, 6, "early"], [6, 14, "work"], [14, 19, "evening"], [19, 24, "night"],
    ]);
    expect(strip.midnight).toEqual({ at: 21 / 24, label: "Wed" });
    expect(bandOf(6 * 60 + 59, [540, 1020])).toBe("night");
    expect(bandOf(22 * 60, [540, 1020])).toBe("night");
  });
});

describe("timezones: drawing", () => {
  it("draws a real table: a row a place, the moment's place first and the reader's last", () => {
    const tz = parseTimezones(`# A call\n${call}`, now);
    const t = workOut(tz, "Asia/Tokyo", now);
    const el = document.createElement("pre");
    document.body.append(el);
    drawTimezones(document, el, tz, t as never);
    const table = el.querySelector("table.selfp-tz-table");
    expect(table?.querySelector("caption")?.textContent).toBe("A callTuesday 3 March 2026, 15:00 in London");
    expect(Array.from(el.querySelectorAll("thead th")).map((th) => th.getAttribute("scope"))).toEqual(["col", "col", "col"]);
    expect(Array.from(el.querySelectorAll("tbody th .selfp-tz-name")).map((n) => n.textContent)).toEqual(["London", "New York", "Toronto", "São Paulo", "Lagos", "Delhi", "Sydney", "Your time"]);
    const sydney = el.querySelectorAll("tbody tr")[6];
    expect(sydney?.querySelector(".selfp-tz-clock")?.textContent).toBe("02:00");
    expect(sydney?.querySelector(".selfp-tz-day")?.textContent).toBe("Wed 4 Mar");
    expect(sydney?.querySelector(".selfp-tz-shift")?.textContent).toBe("+1, the next day");
    expect(sydney?.querySelector(".selfp-tz-band")?.textContent).toBe("night");
    expect(sydney?.querySelector(".selfp-tz-strip")?.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector("tr.is-origin .selfp-tz-name")?.textContent).toBe("London");
    expect(el.querySelector("tr.is-reader .selfp-tz-off")?.textContent).toBe("Tokyo · UTC+9");
    expect(el.querySelectorAll("tr.is-origin .selfp-tz-run")).toHaveLength(5);
    expect(el.querySelectorAll(".selfp-tz-now")).toHaveLength(8);
  });

  it("marks a place it does not know, and leaves text with no moment alone", async () => {
    const el = document.createElement("pre");
    el.textContent = "15:00 London\nAtlantis";
    document.body.append(el);
    await createTimezonesClient().hydrate(el, {} as never);
    expect(el.classList.contains("selfp-timezones")).toBe(true);
    expect(el.querySelector("tr.is-unknown .selfp-tz-unknown")?.textContent).toBe("not a place I know");
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 2: "Atlantis" is not a place I know: write a city such as Lisbon, or a time zone such as Europe/Lisbon.');
    const plain = document.createElement("pre");
    plain.textContent = "New York, Toronto";
    document.body.append(plain);
    await createTimezonesClient().hydrate(plain, {} as never);
    expect(plain.classList.contains("selfp-timezones")).toBe(false);
    expect(plain.textContent).toBe("New York, Toronto");
    const lost = document.createElement("pre");
    lost.textContent = "15:00 Atlantis\nLondon";
    document.body.append(lost);
    await createTimezonesClient().hydrate(lost, {} as never);
    expect(lost.querySelector(".selfp-tz-source")?.textContent).toBe("15:00 Atlantis\nLondon");
    expect(lost.querySelector(".selfp-problem")?.textContent).toContain('"Atlantis" is not a place I know');
  });
});
