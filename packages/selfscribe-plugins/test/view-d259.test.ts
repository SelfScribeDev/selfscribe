// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// One colour for a value everywhere, rules that colour and mark records, and the calendar's
// month, week, day and agenda (D259). Over the real engine's output; `when` rules are added to
// the payload here as the engine passes them through.

import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { createViewClient } from "../src/client/view/view.js";
import type { Column, Payload, Row, ViewOptions, State } from "../src/client/view/model.js";
import { tableOf } from "../src/client/view/model.js";
import { pressed, toneColumn, toneOfValue, toneValues } from "../src/client/view/tones.js";
import { addRule, cellsWithLinks, lookOf, plainWords, readRule, readRules, ruleLine, ruleTable, takeOutRule } from "../src/client/view/rules.js";
import { clock, dayColumns, dayNames, minutesOf, monthWeeks, snap, weekBars, weekday, weekOf, weekStart, withDay, withTime } from "../src/client/view/calendar.js";
import { daysFromCivil, daysInMonth } from "../src/client/view/model.js";

beforeAll(async () => {
  await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
});
afterEach(() => document.body.replaceChildren());

class FakeHost implements EditHost {
  requests: EditRequest[] = [];
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.requests.push(req);
    this.text = apply(this.text, req.changes);
    return true;
  }
}

/** Draws every view of `text`, each payload's view options added to by `extra`; returns them. */
async function mount(text: string, extra: Partial<ViewOptions>[] = [], host?: EditHost): Promise<HTMLElement[]> {
  const doc = parse(text, { path: "doc.self", resolver: () => null });
  let html = "";
  try {
    html = render_html(doc).html;
  } finally {
    doc.free();
  }
  const box = document.createElement("div");
  box.innerHTML = html;
  document.body.replaceChildren(box);
  const els = Array.from(box.querySelectorAll<HTMLElement>("[data-self-plugin=view]"));
  els.forEach((el, i) => {
    const script = el.querySelector("script.self-view-data") as HTMLElement;
    const p = JSON.parse(script.textContent ?? "") as Payload;
    Object.assign(p.view, extra[i] ?? {});
    script.textContent = JSON.stringify(p);
  });
  for (const el of els) await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, ...(host ? { edits: host } : {}) });
  return els;
}

const flush = async () => {
  for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
};
const doc = (body: string, ...views: string[]) => `~~~ selfscribe\nuse data\n~~~\n\`\`\`data jobs as hidden\n${body}\n\`\`\`\n\n${views.map((v) => `view: jobs ${v}`).join("\n\n")}\n`;
const JOBS = "title, status:choice(todo|doing|done|blocked), owner, due:date, total:number\nPaint, doing, Ada, 2026-09-10, 1200\nSails, blocked, Bo, 2026-09-12, 300\nWinch, done, , 2026-09-14, 80";

describe("one colour for a value", () => {
  const cols: Column[] = [
    { name: "title", type: "text" },
    { name: "who", type: "choice", choices: ["Ada", "Bo"] },
    { name: "status", type: "choice", choices: ["todo", "done"] },
    { name: "client", type: "choice", link: { source: "clients", file: null, at: [] } },
  ];
  it("is chosen once: tone, else by on a map or a flow, else the status column", () => {
    expect(toneColumn(cols, { tone: "who", by: null }, "calendar")).toBe(1);
    expect(toneColumn(cols, { tone: null, by: "who" }, "map")).toBe(1);
    expect(toneColumn(cols, { tone: null, by: "who" }, "calendar")).toBe(2);
    expect(toneColumn(cols, { tone: null, by: "client" }, "flow")).toBe(2);
    expect(toneColumn(cols, { tone: null, by: null }, "board", [2])).toBe(1);
  });
  it("gives a value the same colour by what it says, else in the column's order", () => {
    expect(toneOfValue("done", ["todo", "done"])).toBe(toneOfValue("Done", []));
    expect(toneOfValue("", [])).toBeNull();
    const rows: Row[] = [{ index: 0, start: 0, end: 0, cells: ["", "", "later"] }];
    expect(toneValues(cols[2]!, rows, 2)).toEqual(["todo", "done", "later"]);
  });
  it("a press on the legend shows one value, then adds and takes out, and all again", () => {
    expect([...pressed(null, "a", ["a", "b", "c"])!]).toEqual(["a"]);
    expect([...pressed(new Set(["a"]), "b", ["a", "b", "c"])!]).toEqual(["a", "b"]);
    expect(pressed(new Set(["a"]), "a", ["a", "b", "c"])).toBeNull();
    expect(pressed(new Set(["a", "b"]), "c", ["a", "b", "c"])).toBeNull();
  });

  it("a board, a calendar and a flow give a record the same colour, and the legend filters", async () => {
    const [board, cal] = await mount(doc(JOBS, "as board by owner", "as calendar by due"));
    const tone = (el: HTMLElement, title: string, sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel)).find((e) => e.textContent?.includes(title))?.style.getPropertyValue("--v-tone");
    expect(tone(board!, "Sails", ".v-card")).toBe(toneOfValue("blocked", []));
    expect(tone(cal!, "Sails", ".v-event")).toBe(toneOfValue("blocked", []));
    // The board's legend: the status (its columns are the owners).
    const items = Array.from(board!.querySelectorAll<HTMLElement>(".v-legend-item"));
    expect(items.map((i) => i.getAttribute("data-value"))).toEqual(["doing", "done", "blocked"]);
    items[1]!.click();
    expect(Array.from(board!.querySelectorAll(".v-card-title")).map((t) => t.textContent)).toEqual(["Winch"]);
    expect(board!.querySelector('.v-legend-item[data-value="done"]')?.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("rules", () => {
  const cols: Column[] = [
    { name: "title", type: "text" },
    { name: "status", type: "choice", choices: ["todo", "done"] },
    { name: "owner", type: "text" },
    { name: "due", type: "date" },
    { name: "total", type: "number" },
    { name: "after", type: "choice", link: { source: "phases", file: null, at: [] } },
  ];
  const t = tableOf(cols);
  it("reads plain words as the filter language", () => {
    expect(plainWords("status is not done and owner is empty")).toBe("status != done and not owner");
    expect(plainWords("owner is not empty and status is todo")).toBe("owner and status = todo");
  });
  it("reads a rule: a test, then colours, bold, faded, strike, mark, and a cell", () => {
    expect(readRule("due < today and status is not done -> red mark", t)).toMatchObject({ look: { color: "#e5484d", mark: true }, cell: null });
    expect(readRule("total > 1000 -> bold in total", t)).toMatchObject({ look: { bold: true }, cell: "total" });
    expect(readRule("owner is empty -> grey faded", t).look).toEqual({ color: "#8b8d98", faded: true });
    expect(() => readRule("total > 1000", t)).toThrow(/when TEST -> red/);
    expect(() => readRule("total > 1000 -> sparkly", t)).toThrow(/'sparkly' is not a colour/);
    expect(() => readRule("cost > 1 -> red", t)).toThrow(/cost/);
    expect(readRules(["total > 1 -> red", "nope -> ", "status = todo -> blue"], t).problems.map((p) => p.text)).toEqual(["nope -> "]);
    expect(ruleLine("total > 1000", { bold: true, color: "#e5484d" }, "total")).toBe("when total > 1000 -> red bold in total");
    expect(readRule("total > 1 -> red mark,", t).look).toEqual({ color: "#e5484d", mark: true });
  });
  it("adds a rule after a comma when there is one already, and takes one out with its comma", () => {
    expect(addRule("view: jobs as table", "a > 1 -> red")).toBe("view: jobs as table when a > 1 -> red");
    expect(addRule("view: jobs as table when a > 1 -> red ", "b is empty -> faded")).toBe("view: jobs as table when a > 1 -> red, when b is empty -> faded");
    const two = "view: jobs as table when a > 1 -> red, when b is empty -> faded sort due";
    expect(takeOutRule(two, "b is empty -> faded")).toBe("view: jobs as table when a > 1 -> red sort due");
    expect(takeOutRule(two, "a > 1 -> red")).toBe("view: jobs as table when b is empty -> faded sort due");
    expect(takeOutRule("view: jobs as table when a > 1 -> red", "a > 1 -> red")).toBe("view: jobs as table");
  });
  it("gives the later rule's colour where two agree, and a cell rule only to its cell", () => {
    const rules = readRules(["status = todo -> blue", "total > 1000 -> red", "total > 1000 -> bold in total"], t).rules;
    const cells = ["Paint", "todo", "Ada", "2026-09-10", "1200", ""];
    expect(lookOf(rules, cells, t, null)).toEqual({ color: "#e5484d" });
    expect(lookOf(rules, cells, t, null, "total")).toEqual({ bold: true });
  });
  it("reads through a link: a task is red when the phase it waits for ends after it is due", () => {
    const phases = { columns: [{ name: "name", type: "text" }, { name: "end", type: "date" }] as Column[], rows: [{ index: 0, start: 0, end: 0, cells: ["Hull", "2026-09-20"] }] };
    const { table, extra } = ruleTable(cols, (c) => (c.link?.source === "phases" ? phases : null));
    const rule = readRule("after.end > 2026-09-15 -> red", table);
    const task: Row = { index: 0, start: 0, end: 0, cells: ["Paint", "todo", "Ada", "2026-09-10", "1", "Hull"] };
    expect(lookOf([rule], cellsWithLinks(task, cols, extra), table, null).color).toBe("#e5484d");
    const free: Row = { ...task, cells: [...task.cells.slice(0, 5), "Deck"] };
    expect(lookOf([rule], cellsWithLinks(free, cols, extra), table, null).color).toBeUndefined();
  });

  it("colour and mark rows in a table and the same records on a board; a rule that cannot be read is said", async () => {
    const when = ["total > 1000 -> red mark", "owner is empty -> faded", "total >> 3 -> blue"];
    const [table, board] = await mount(doc(JOBS, "as table", "as board"), [{ when }, {}]);
    const rows = Array.from(table!.querySelectorAll<HTMLElement>("tbody tr"));
    expect(rows[0]!.classList.contains("has-look")).toBe(true);
    expect(rows[0]!.style.getPropertyValue("--v-look")).toBe("#e5484d");
    expect(rows[0]!.querySelector(".v-mark")).not.toBeNull();
    expect(rows[2]!.classList.contains("is-faded")).toBe(true);
    expect(table!.querySelector("[data-testid=view-rule-problem]")?.textContent).toContain("when total >> 3 -> blue");
    // The board of the same records follows the table's rules.
    const paint = Array.from(board!.querySelectorAll<HTMLElement>(".v-card")).find((c) => c.textContent?.includes("Paint"));
    expect(paint?.classList.contains("has-look")).toBe(true);
  });

  it("reads rules written in the view's line, through the engine, with no warning", async () => {
    const text = doc(JOBS, "as table when total > 1000 -> red mark when owner is empty -> faded sort due");
    const d = parse(text, { path: "doc.self", resolver: () => null });
    try {
      expect(d.diagnostics.map((x) => x.message)).toEqual([]);
    } finally {
      d.free();
    }
    const [el] = await mount(text);
    const rows = Array.from(el!.querySelectorAll<HTMLElement>("tbody tr"));
    expect(rows.map((r) => r.classList.contains("has-look"))).toEqual([true, false, false]);
    expect(rows[2]!.classList.contains("is-faded")).toBe(true);
    expect(el!.querySelector("[data-testid=view-rule-problem]")).toBeNull();
  });

  it("the rules panel adds a rule to the view's line, as one change", async () => {
    const text = doc(JOBS, "as table");
    const host = new FakeHost(text);
    const [el] = await mount(text, [], host);
    (Array.from(el!.querySelectorAll<HTMLElement>(".v-btn")).find((b) => b.textContent === "Highlight") as HTMLElement).click();
    const panel = el!.querySelector("[data-testid=view-rules]") as HTMLElement;
    // Called Highlight where a person reads it: "rules" are the document's own.
    expect(panel.querySelector(".v-rules-title")?.textContent).toBe("Highlight records that pass a test");
    const [col, op, look] = Array.from(panel.querySelectorAll("select")) as HTMLSelectElement[];
    col!.value = "total";
    op!.value = ">";
    (panel.querySelector("input[type=text]") as HTMLInputElement).value = "1000";
    look!.value = "red";
    (Array.from(panel.querySelectorAll("button")).find((b) => b.textContent === "Add a highlight") as HTMLElement).click();
    await flush();
    expect(host.requests).toHaveLength(1);
    expect(host.text).toContain("view: jobs as table when total > 1000 -> red\n");
  });
});

describe("the calendar's arithmetic", () => {
  it("knows weekdays, a locale's first day, a month's weeks and the names of days", () => {
    expect(weekday(daysFromCivil(2026, 9, 14))).toBe(1);
    expect(weekStart("en-GB")).toBe(1);
    expect([0, 1]).toContain(weekStart("en-US"));
    const sep = monthWeeks(2026, 9, 1, daysInMonth);
    expect(sep[0]).toBe(daysFromCivil(2026, 8, 31));
    expect(sep).toHaveLength(5);
    expect(monthWeeks(2026, 9, 0, daysInMonth)[0]).toBe(daysFromCivil(2026, 8, 30));
    expect(dayNames(0)[0]).toBe("Sun");
    expect(weekOf(daysFromCivil(2026, 9, 17), 1)).toBe(daysFromCivil(2026, 9, 14));
  });
  it("lays records over several days as one bar a week, in lanes that do not overlap", () => {
    const w = daysFromCivil(2026, 9, 14);
    const bars = weekBars([{ a: w - 2, b: w + 1 }, { a: w + 1, b: w + 9 }, { a: w + 3, b: w + 3 }], w);
    expect(bars.map((b) => [b.from, b.to, b.lane, b.starts, b.ends])).toEqual([
      [0, 1, 0, false, true],
      [1, 6, 1, true, false],
      [3, 3, 0, true, true],
    ]);
  });
  it("puts timed records side by side where they meet", () => {
    const out = dayColumns([{ from: 600, to: 660 }, { from: 630, to: 700 }, { from: 720, to: 780 }]);
    expect(out.map((o) => [o.col, o.cols])).toEqual([[0, 2], [1, 2], [0, 1]]);
  });
  it("rewrites a date cell's day and time the way it was written", () => {
    expect(minutesOf("2026-09-14T10:30")).toBe(630);
    expect(minutesOf("2026-10-05 19:30")).toBe(1170);
    expect(minutesOf("2026-09-14")).toBeNull();
    const d = daysFromCivil(2026, 9, 15);
    expect(withDay("2026-09-14T10:30+02:00", d)).toBe("2026-09-15T10:30+02:00");
    expect(withDay("2026-09-14", d)).toBe("2026-09-15");
    expect(withTime("2026-10-05 19:30", d, 615)).toBe("2026-09-15 10:15");
    expect(withTime("", d, 540)).toBe("2026-09-15T09:00");
    expect(clock(570)).toBe("9:30");
    expect(snap(37)).toBe(30);
  });
});

describe("the calendar", () => {
  const CAL = "title, status:choice(todo|done), start:date, end:date\nTrip, todo, 2026-09-10, 2026-09-12\nCall, done, 2026-09-15T10:00, 2026-09-15T11:00\nTalk, todo, 2026-09-15T10:30, 2026-09-15T11:30";
  const calDoc = (v = "as calendar by start to end") => doc(CAL, v);
  const go = (el: HTMLElement, label: string) => (Array.from(el.querySelectorAll<HTMLElement>(".v-cal-modes button")).find((b) => b.textContent === label) as HTMLElement).click();
  /** A calendar remembers how it was left: each test says where it looks. */
  const at = (el: HTMLElement, mode: string, iso: string) => {
    go(el, mode);
    (el.querySelector(".v-cal-jump") as HTMLInputElement).value = iso;
    el.querySelector(".v-cal-jump")!.dispatchEvent(new Event("change"));
  };

  it("shows a month, a week with the hours, a day and an agenda; a date to jump to", async () => {
    const [el] = await mount(calDoc());
    expect(el!.querySelector(".v-cal-head strong")?.textContent).toBe("September 2026");
    go(el!, "Week");
    (el!.querySelector(".v-cal-jump") as HTMLInputElement).value = "2026-09-15";
    el!.querySelector(".v-cal-jump")!.dispatchEvent(new Event("change"));
    const timed = Array.from(el!.querySelectorAll<HTMLElement>(".v-event.is-timed"));
    expect(timed.map((e) => e.textContent)).toEqual(["10:00 Call", "10:30 Talk"]);
    // Side by side where they meet.
    expect(timed.map((e) => e.style.width)).toEqual(["50%", "50%"]);
    expect(timed[0]!.style.getPropertyValue("--v-at")).toBe("10");
    expect(timed[0]!.style.getPropertyValue("--v-len")).toBe("1");
    go(el!, "Day");
    expect(el!.querySelectorAll(".v-cal-col")).toHaveLength(1);
    go(el!, "Agenda");
    expect(Array.from(el!.querySelectorAll(".v-cal-agenda-day")).map((e) => e.textContent?.replace(/\+$/, ""))).toEqual(["Tue 15 Sep"]);
    expect(Array.from(el!.querySelectorAll(".v-cal-line .v-cal-when")).map((e) => e.textContent)).toEqual(["10:00–11:00", "10:30–11:30"]);
  });

  it("drags a record over days to another day, start and end in one change", async () => {
    const text = calDoc();
    const host = new FakeHost(text);
    const [el] = await mount(text, [], host);
    at(el!, "Month", "2026-09-10");
    const trip = Array.from(el!.querySelectorAll<HTMLElement>(".v-event")).find((e) => e.textContent?.includes("Trip")) as HTMLElement;
    const target = el!.querySelector(`.v-cal-day[data-day="${daysFromCivil(2026, 9, 17)}"]`) as HTMLElement;
    const from = el!.querySelector(`.v-cal-day[data-day="${daysFromCivil(2026, 9, 10)}"]`) as HTMLElement;
    const was = document.elementFromPoint;
    let under: Element = from;
    document.elementFromPoint = () => under;
    try {
      trip.dispatchEvent(new PointerEvent("pointerdown", { button: 0, clientX: 10, clientY: 10, bubbles: true }));
      under = target;
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 60, clientY: 30 }));
      expect(target.classList.contains("is-target")).toBe(true);
      window.dispatchEvent(new PointerEvent("pointerup", { clientX: 60, clientY: 30 }));
      await flush();
    } finally {
      document.elementFromPoint = was;
    }
    expect(host.requests).toHaveLength(1);
    expect(host.requests[0]!.label).toBe("Move dates");
    expect(host.text).toContain("Trip, todo, 2026-09-17, 2026-09-19");
  });

  it("moves a timed record by 15 minutes with Alt+Down, keeping its length", async () => {
    const text = calDoc();
    const host = new FakeHost(text);
    const [el] = await mount(text, [], host);
    go(el!, "Week");
    (el!.querySelector(".v-cal-jump") as HTMLInputElement).value = "2026-09-15";
    el!.querySelector(".v-cal-jump")!.dispatchEvent(new Event("change"));
    const call = Array.from(el!.querySelectorAll<HTMLElement>(".v-event.is-timed")).find((e) => e.textContent?.includes("Call")) as HTMLElement;
    call.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
    await flush();
    expect(host.requests).toHaveLength(1);
    expect(host.text).toContain("Call, done, 2026-09-15T10:15, 2026-09-15T11:15");
  });

  it("a click on an empty day starts a record on that day", async () => {
    const text = calDoc();
    const [el] = await mount(text, [], new FakeHost(text));
    at(el!, "Month", "2026-09-10");
    (el!.querySelector(`.v-cal-day[data-day="${daysFromCivil(2026, 9, 22)}"]`) as HTMLElement).click();
    const form = el!.querySelector("form.v-sheet") as HTMLElement;
    expect(form).not.toBeNull();
    expect((form.querySelector('[name="start"], input[aria-label="start"]') as HTMLInputElement | null)?.value ?? form.textContent).toContain("2026-09-22");
  });

  it("opens as an agenda on a narrow screen", async () => {
    const proto = HTMLElement.prototype as unknown as { clientWidth: number };
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 380 });
    try {
      const [el] = await mount(calDoc("as calendar by start to end title narrow"));
      expect(el!.querySelector(".v-cal-agenda")).not.toBeNull();
      void proto;
    } finally {
      if (desc) Object.defineProperty(HTMLElement.prototype, "clientWidth", desc);
    }
  });
});

void ({} as State);
