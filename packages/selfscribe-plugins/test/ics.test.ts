// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// A data view as a calendar file (RFC 5545): escaping, folding, all-day and timed events,
// stable UIDs, and the view's "Add to calendar" button.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { Payload } from "../src/client/view/model.js";
import { createViewClient, payloadOf } from "../src/client/view/view.js";
import { calendarOf, escapeText, foldLine, hasCalendar } from "../src/client/view/ics.js";

const WASM = "../selfscribe/wasm/selfscribe_wasm_bg.wasm";

beforeAll(async () => {
  await init(readFileSync(WASM));
});

function payload(body: string, view: string): Payload {
  const doc = parse(`~~~ selfscribe\nuse data\n~~~\n\`\`\`data events\n${body}\n\`\`\`\n\n${view}\n`, { path: "club.self" });
  try {
    const box = document.createElement("div");
    box.innerHTML = render_html(doc).html;
    const views = Array.from(box.querySelectorAll("[data-self-plugin=view]"));
    return payloadOf(views[views.length - 1] as Element) as Payload;
  } finally {
    doc.free();
  }
}

const NOW = new Date(Date.UTC(2026, 8, 27, 10, 30, 0));
const unfold = (t: string) => t.replace(/\r\n /g, "");
const lines = (t: string) => unfold(t).split("\r\n");

describe("iCalendar text", () => {
  it("escapes backslashes, semicolons, commas and line ends", () => {
    expect(escapeText("Fish, chips; peas\\vinegar\nand tea\r\nlater")).toBe("Fish\\, chips\\; peas\\\\vinegar\\nand tea\\nlater");
  });

  it("folds lines at 75 octets without cutting a character", () => {
    const short = "SUMMARY:" + "a".repeat(67);
    expect(foldLine(short)).toBe(short);
    const long = "SUMMARY:" + "b".repeat(200);
    const parts = foldLine(long).split("\r\n");
    expect(new TextEncoder().encode(parts[0]).length).toBe(75);
    for (const p of parts.slice(1)) {
      expect(p.startsWith(" ")).toBe(true);
      expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    }
    expect(unfold(foldLine(long))).toBe(long);
    // Two-byte characters: every piece stays whole and within 75 octets.
    const wide = "SUMMARY:" + "é".repeat(100);
    const w = foldLine(wide).split("\r\n");
    for (const p of w) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
    expect(unfold(foldLine(wide))).toBe(wide);
  });
});

describe("a view as a calendar", () => {
  it("writes all-day events with an exclusive DTEND, the first column as SUMMARY", () => {
    const p = payload("what, day:date, where\nRegatta, 2026-10-03, The harbour; north quay\nQuiz night, 2026-10-09,\nNo date yet, ,", "view: events as calendar by day");
    expect(hasCalendar(p)).toBe(true);
    const cal = calendarOf(p, { now: NOW });
    expect(cal.events).toBe(2);
    expect(cal.skipped).toBe(1);
    expect(cal.text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(cal.text).not.toMatch(/[^\r]\n/);
    const l = lines(cal.text);
    expect(l.slice(0, 3)).toEqual(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Selfscribe//Data view//EN"]);
    expect(l).toContain("DTSTART;VALUE=DATE:20261003");
    expect(l).toContain("DTEND;VALUE=DATE:20261004");
    expect(l).toContain("SUMMARY:Regatta");
    expect(l).toContain("DESCRIPTION:where: The harbour\\; north quay");
    expect(l).toContain("DTSTAMP:20260927T103000Z");
    expect(l.filter((x) => x === "BEGIN:VEVENT")).toHaveLength(2);
  });

  it("makes one event of a range, its DTEND the day after the last", () => {
    const p = payload("trip, from:date, until:date\nSailing week, 2026-10-30, 2026-11-02", "view: events as calendar by from to until");
    const l = lines(calendarOf(p, { now: NOW }).text);
    expect(l).toContain("DTSTART;VALUE=DATE:20261030");
    expect(l).toContain("DTEND;VALUE=DATE:20261103");
  });

  it("writes date-times as timed events: floating without a zone, UTC with one", () => {
    const p = payload('what, at:date, end:date\nTalk, 2026-10-05 19:30, 2026-10-05 21:00\nCall, "2026-10-06T08:00+02:00",\nLunch, 2026-10-07 12:00,', "view: events as calendar by at to end");
    const l = lines(calendarOf(p, { now: NOW }).text);
    expect(l).toContain("DTSTART:20261005T193000");
    expect(l).toContain("DTEND:20261005T210000");
    expect(l).toContain("DTSTART:20261006T060000Z");
    expect(l).toContain("DTEND:20261006T070000Z");
    // No end: an hour.
    expect(l).toContain("DTSTART:20261007T120000");
    expect(l).toContain("DTEND:20261007T130000");
  });

  it("keeps the view's filter, and gives each record the same UID every time", () => {
    const body = "what, day:date, kind\nRegatta, 2026-10-03, race\nQuiz, 2026-10-09, social\nRegatta, 2026-11-07, race";
    const a = calendarOf(payload(body, "view: events as list filter kind = race"), { now: NOW });
    expect(a.events).toBe(2);
    const uids = lines(a.text).filter((x) => x.startsWith("UID:"));
    expect(new Set(uids).size).toBe(2);
    // Adding a record above does not change the others' UIDs.
    const b = calendarOf(payload(`what, day:date, kind\nOpen day, 2026-09-30, race\n${body.split("\n").slice(1).join("\n")}`, "view: events as list filter kind = race"), { now: NOW });
    const again = lines(b.text).filter((x) => x.startsWith("UID:"));
    for (const u of uids) expect(again).toContain(u);
  });

  it("says a view without dates has no calendar", () => {
    const p = payload("name, n:number\nAda, 1", "view: events as table");
    expect(hasCalendar(p)).toBe(false);
    expect(calendarOf(p, { now: NOW }).events).toBe(0);
  });

  it("offers a calendar file under More when the host can save, and asks for ics", async () => {
    const box = document.createElement("div");
    const doc = parse("~~~ selfscribe\nuse data\n~~~\n```data events\nwhat, day:date\nRegatta, 2026-10-03\n```\n", { path: "c.self" });
    const html = render_html(doc).html;
    doc.free();
    box.innerHTML = html;
    document.body.replaceChildren(box);
    const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
    const asked: [Element, string][] = [];
    await createViewClient({ exportBlock: (e, f) => void asked.push([e, f]) }).hydrate(el, { name: "view", root: box, warnOnce: () => undefined });
    const btn = el.querySelector<HTMLButtonElement>('[data-testid="view-ics"]');
    // It says what it makes (a file, not a calendar chosen here), and sits under More.
    expect(btn?.textContent).toBe("Save dates as a calendar file (.ics)");
    expect(btn?.closest(".v-more-list")).not.toBeNull();
    btn?.click();
    expect(asked).toEqual([[el, "ics"]]);
    // Without the host, no button.
    const box2 = document.createElement("div");
    box2.innerHTML = html;
    const el2 = box2.querySelector("[data-self-plugin=view]") as HTMLElement;
    await createViewClient().hydrate(el2, { name: "view", root: box2, warnOnce: () => undefined });
    expect(el2.querySelector('[data-testid="view-ics"]')).toBeNull();
  });
});
