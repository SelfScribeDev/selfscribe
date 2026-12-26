// @vitest-environment happy-dom
// The small v1.7 plugins: mind maps, sparklines, meters, days until, polls and heatmaps.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditHost, EditRequest, HydrateContext } from "selfscribe/client";
import { createMindmapClient, layoutMindmap, parseMindmap } from "../src/client/mindmap.js";
import { createSparkClient, parseSpark } from "../src/client/spark.js";
import { createMeterClient, parseMeter } from "../src/client/meter.js";
import { createUntilClient, parseUntil, relative } from "../src/client/until.js";
import { createPollClient, locate, parsePoll, tally, voteChange, votesChange, withVote, withVotes } from "../src/client/poll.js";
import { createHeatmapClient, level, parseHeatmap } from "../src/client/heatmap.js";

const ctx: HydrateContext = { name: "x", root: document, warnOnce: () => undefined };

function marked(tag: string, name: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute("data-self-plugin", name);
  el.textContent = text;
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("mindmap", () => {
  it("reads indentation (bullets or not) into a tree", () => {
    const t = parseMindmap("Trip\n  Pack\n    Passport\n    Charger\n  - Book\n\tTickets");
    expect(t?.text).toBe("Trip");
    expect(t?.children.map((c) => c.text)).toEqual(["Pack", "Book"]);
    expect(t?.children[0]?.children.map((c) => c.text)).toEqual(["Passport", "Charger"]);
    // A tab counts as four spaces.
    expect(t?.children[1]?.children.map((c) => c.text)).toEqual(["Tickets"]);
  });

  it("joins several top-level lines under the title", () => {
    expect(parseMindmap("# Festival\n- Music\n  - Band\n- Food")?.children.map((c) => c.text)).toEqual(["Music", "Food"]);
    expect(parseMindmap("A\nB")?.text).toBe("Mind map");
    expect(parseMindmap("  \n// nothing\n")).toBeNull();
  });

  it("lays leaves one row apart, parents centred, and hides folded branches", () => {
    const t = parseMindmap("Root\n  A\n    A1\n    A2\n  B")!;
    const all = layoutMindmap(t, new Set());
    expect(all.nodes).toHaveLength(5);
    const at = (text: string) => all.nodes.find((n) => n.node.text === text)!;
    expect(at("A").y).toBe((at("A1").y + at("A2").y) / 2);
    expect(at("A1").x).toBeGreaterThan(at("A").x);
    expect(layoutMindmap(t, new Set(["0.0"])).nodes).toHaveLength(3);
  });

  it("draws nodes as text and folds a branch on click and Enter", () => {
    const el = marked("pre", "mindmap", "Root\n  <b>A</b>\n    A1\n  B");
    createMindmapClient().hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-mm-node")).toHaveLength(4);
    expect(el.querySelector("b")).toBeNull();
    const a = el.querySelector('[data-path="0.0"]')!;
    expect(a.getAttribute("aria-expanded")).toBe("true");
    a.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(el.querySelectorAll(".selfp-mm-node")).toHaveLength(3);
    const folded = el.querySelector('[data-path="0.0"]')!;
    expect(folded.getAttribute("aria-expanded")).toBe("false");
    expect(folded.querySelector(".selfp-mm-badge-n")?.textContent).toBe("1");
    folded.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(el.querySelectorAll(".selfp-mm-node")).toHaveLength(4);
  });
});

describe("spark", () => {
  it("reads numbers split by spaces or commas, and bar:", () => {
    expect(parseSpark(" 3 5, 2,8 6 ")).toEqual({ kind: "line", values: [3, 5, 2, 8, 6] });
    expect(parseSpark("bar: 1 -2 3.5")).toEqual({ kind: "bar", values: [1, -2, 3.5] });
    expect(parseSpark("no numbers").values).toEqual([]);
  });

  it("draws a line with min and max dots, and reads values with the keys", () => {
    const el = marked("span", "spark", "3 5 2 8 6");
    createSparkClient().hydrate(el, ctx);
    expect(el.querySelector("polyline")?.getAttribute("points")?.split(" ")).toHaveLength(5);
    expect(el.querySelectorAll(".selfp-spark-dot")).toHaveLength(2);
    expect(el.getAttribute("aria-label")).toContain("lowest 2, highest 8");
    el.dispatchEvent(new FocusEvent("focus"));
    expect(el.querySelector(".selfp-spark-tip")?.textContent).toBe("6 · 5 of 5");
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Home" }));
    expect(el.querySelector(".selfp-spark-tip")?.textContent).toBe("3 · 1 of 5");
  });

  it("draws bars, and leaves text without numbers alone", () => {
    const el = marked("span", "spark", "bar: 4 7 3");
    createSparkClient().hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-spark-bar")).toHaveLength(3);
    const words = marked("span", "spark", "soon");
    createSparkClient().hydrate(words, ctx);
    expect(words.textContent).toBe("soon");
  });
});

describe("meter", () => {
  it("reads a / b, a of b and a percentage", () => {
    expect(parseMeter(" 72 / 100 ")).toMatchObject({ value: 72, max: 100, label: "72 / 100" });
    expect(parseMeter("3 of 8")).toMatchObject({ value: 3, max: 8 });
    expect(parseMeter("45%")).toMatchObject({ value: 45, max: 100, label: "45%" });
    expect(parseMeter("3 / 0")).toBeNull();
    expect(parseMeter("lots")).toBeNull();
  });

  it("draws a bar with the meter role", () => {
    const el = marked("span", "meter", "150 / 100");
    createMeterClient().hydrate(el, ctx);
    expect(el.getAttribute("role")).toBe("meter");
    expect(el.getAttribute("aria-valuenow")).toBe("100");
    expect((el.querySelector(".selfp-meter-fill") as HTMLElement).style.width).toBe("100.0%");
    expect(el.hasAttribute("data-full")).toBe(true);
  });
});

describe("until", () => {
  it("reads a date, a time and a label", () => {
    const u = parseUntil(" 2026-12-24 18:30 Christmas Eve ");
    expect(u?.hasTime).toBe(true);
    expect(u?.label).toBe("Christmas Eve");
    expect(u?.at.getHours()).toBe(18);
    expect(parseUntil("2026-02-30")).toBeNull();
    expect(parseUntil("tomorrow")).toBeNull();
  });

  it("says days, hours and minutes in words", () => {
    const now = new Date(2026, 8, 24, 12, 0);
    const day = (d: string) => relative(parseUntil(d)!, now).text;
    expect(day("2026-12-24")).toBe("in 91 days");
    expect(day("2026-09-25")).toBe("tomorrow");
    expect(day("2026-09-24")).toBe("today");
    expect(day("2026-09-23")).toBe("yesterday");
    expect(day("2026-09-21")).toBe("3 days ago");
    expect(day("2026-09-24 15:00")).toBe("in 3 hours");
    expect(day("2026-09-24 12:01")).toBe("in 1 minute");
    expect(day("2026-09-24 11:15")).toBe("45 minutes ago");
    expect(day("2026-09-26 12:00")).toBe("in 2 days");
  });

  it("draws the label and the distance, with the full date on hover, and keeps counting", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 24, 23, 59, 30));
    const el = marked("span", "until", "2026-09-25 Launch");
    const dispose = createUntilClient().hydrate(el, ctx) as () => void;
    expect(el.textContent).toBe("Launch tomorrow");
    expect(el.getAttribute("title")).toMatch(/2026/);
    expect(el.querySelector("time")?.getAttribute("datetime")).toBe("2026-09-25");
    vi.advanceTimersByTime(60_000);
    expect(el.textContent).toBe("Launch today");
    expect(el.getAttribute("data-when")).toBe("today");
    dispose();
    vi.useRealTimers();
  });
});

describe("poll", () => {
  it("reads the question and votes as tally marks or numbers", () => {
    const p = parsePoll("Tea or coffee?\n- Tea |||\n- Coffee (2)\n- Water\n- Juice ||||| ||");
    expect(p.question).toBe("Tea or coffee?");
    expect(p.options.map((o) => [o.text, o.votes, o.style])).toEqual([
      ["Tea", 3, "tally"],
      ["Coffee", 2, "number"],
      ["Water", 0, "none"],
      ["Juice", 7, "tally"],
    ]);
    expect(tally(7)).toBe("||||| ||");
  });

  it("adds a vote in the style of the line, or of the poll", () => {
    expect(withVote("- Tea ||||", "tally")).toBe("- Tea |||||");
    expect(withVote("  * Coffee (9)", "tally")).toBe("  * Coffee (10)");
    expect(withVote("- Water", "tally")).toBe("- Water |");
    expect(withVote("- Water", "number")).toBe("- Water (1)");
  });

  it("finds its block in the document and changes one line, in bytes", () => {
    const text = "Café ☕\n```poll\nQ?\n- A |\n- B (2)\n```\n";
    const block = locate(text, "Q?\n- A |\n- B (2)\n")!;
    expect(text.slice(block.from, block.to)).toBe("Q?\n- A |\n- B (2)\n");
    const c = voteChange(text, block, 2, "number")!;
    expect(c).toMatchObject({ insert: "- B (3)", expect: "- B (2)" });
    const bytes = new TextEncoder().encode(text);
    expect(new TextDecoder().decode(bytes.subarray(c.from, c.to))).toBe("- B (2)");
    // Windows line ends in the file, plain ones on the page.
    const crlf = "```poll\r\nQ?\r\n- A |\r\n```\r\n";
    const b2 = locate(crlf, "Q?\n- A |\n")!;
    expect(voteChange(crlf, b2, 1, "tally")).toMatchObject({ insert: "- A ||", expect: "- A |" });
  });

  it("draws bars, and a click proposes one vote as one change", async () => {
    let text = "# Lunch\n\n```poll\nWhere?\n- Café |||\n- Noodles |\n```\n";
    const requests: EditRequest[] = [];
    const edits: EditHost = {
      read: async () => text,
      propose: async (_el, req) => {
        requests.push(req);
        const bytes = new TextEncoder().encode(text);
        const c = req.changes[0]!;
        const dec = new TextDecoder();
        text = dec.decode(bytes.subarray(0, c.from)) + c.insert + dec.decode(bytes.subarray(c.to));
        return true;
      },
    };
    const el = marked("pre", "poll", "Where?\n- Café |||\n- Noodles |\n");
    createPollClient().hydrate(el, { ...ctx, edits });
    expect(el.querySelector(".selfp-poll-q")?.textContent).toBe("Where?");
    const buttons = el.querySelectorAll<HTMLButtonElement>("button.selfp-poll-opt");
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.textContent).toContain("3 · 75%");
    expect(buttons[0]?.classList.contains("is-top")).toBe(true);
    buttons[1]?.click();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.label).toBe("Vote");
    expect(text).toContain("- Noodles ||\n");
    expect(el.querySelector('[data-i="1"]')?.textContent).toContain("2 · 40%");
    expect(el.querySelector('[data-i="1"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(el.querySelector(".is-mine .selfp-poll-mine")?.textContent).toBe("Your vote");
    // One vote each: another option moves it, as one change over both lines.
    (el.querySelector('[data-i="0"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.changes).toHaveLength(1);
    expect(text).toContain("- Café ||||\n- Noodles |\n");
    expect(el.querySelector('[data-i="0"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(el.querySelector('[data-i="1"]')?.getAttribute("aria-pressed")).toBe("false");
    // A poll drawn again from the new text (in place of the old one) still knows whose vote it is.
    el.remove();
    const again = marked("pre", "poll", "Where?\n- Café ||||\n- Noodles |\n");
    createPollClient().hydrate(again, { ...ctx, edits });
    expect(again.querySelector('[data-i="0"]')?.getAttribute("aria-pressed")).toBe("true");
    // Your own vote again takes it back.
    (again.querySelector('[data-i="0"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(requests).toHaveLength(3));
    expect(text).toContain("- Café |||\n- Noodles |\n");
    expect(again.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(again.querySelector(".selfp-poll-foot")?.textContent).toBe("4 votes · click an option to vote");
  });

  it("takes a vote back in the style of the line, and moves one in a single change", () => {
    expect(withVotes("- Tea ||||| |", "tally", -1)).toBe("- Tea |||||");
    expect(withVotes("- Tea |", "tally", -1)).toBe("- Tea");
    expect(withVotes("- Coffee (1)", "tally", -1)).toBe("- Coffee (0)");
    expect(withVotes("- Water", "number", -1)).toBe("- Water (0)");
    const crlf = "```poll\r\nQ?\r\n- A ||\r\n- B\r\n- C (4)\r\n```\r\n";
    const block = locate(crlf, "Q?\n- A ||\n- B\n- C (4)\n")!;
    const c = votesChange(crlf, block, [{ line: 1, delta: -1 }, { line: 3, delta: 1 }], "tally")!;
    expect(c).toMatchObject({ expect: "- A ||\r\n- B\r\n- C (4)", insert: "- A |\r\n- B\r\n- C (5)" });
  });

  it("shows bars without buttons where the output is read-only", () => {
    const el = marked("pre", "poll", "Q?\n- A (1)\n- B (0)");
    createPollClient().hydrate(el, ctx);
    expect(el.querySelectorAll("button")).toHaveLength(0);
    expect(el.querySelectorAll(".selfp-poll-opt")).toHaveLength(2);
  });
});

describe("heatmap", () => {
  it("reads dates with values, dates alone, and a title", () => {
    const m = parseHeatmap("# Runs\n2026-09-14 5\n2026-09-15\n2026-09-15\n- 2026-09-16: 2.5\nnot a date\n2026-02-31 4");
    expect(m.title).toBe("Runs");
    expect([...m.days.values()]).toEqual([5, 2, 2.5]);
    expect(level(0, 5)).toBe(0);
    expect(level(1, 8)).toBe(1);
    expect(level(8, 8)).toBe(4);
  });

  it("draws whole weeks, darker for more, and reads a day with the keys", () => {
    const el = marked("pre", "heatmap", "2026-09-14 4\n2026-09-16 1\n2026-09-23 2");
    createHeatmapClient().hydrate(el, ctx);
    // Monday 14 September to Sunday 27 September: two weeks.
    expect(el.querySelectorAll(".selfp-hm-cell")).toHaveLength(14);
    expect(el.querySelector('[data-day] title')?.textContent).toBe("2026-09-14: 4");
    expect(el.querySelectorAll(".selfp-hm-l4")).toHaveLength(2);
    const svg = el.querySelector("svg")!;
    svg.dispatchEvent(new FocusEvent("focus"));
    expect(el.querySelector(".selfp-hm-read")?.textContent).toBe("Wed 23 Sep 2026: 2");
    svg.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    expect(el.querySelector(".selfp-hm-read")?.textContent).toBe("Wed 16 Sep 2026: 1");
  });

  it("starts weeks on Sunday when set", () => {
    const el = marked("pre", "heatmap", "2026-09-14");
    createHeatmapClient({ weekstart: "sun" }).hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-hm-cell")).toHaveLength(7);
    expect(el.querySelector(".selfp-hm-cell title")?.textContent).toBe("2026-09-13: 0");
  });
});
