// @vitest-environment happy-dom
// Calculator notes and spaced repetition for flashcards (v1.7).

import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditHost, EditRequest, HydrateContext } from "selfscribe/client";
import { createCalcClient, evaluate, evaluateSheet, formatValue, tokenize, type CalcValue } from "../src/client/calc.js";
import { pullOf, restsOn } from "../src/client/calc-inputs.js";
import { createFlashcardsClient, parseDeck, readSuffix, reviewQueue, schedule, spanText, suffixOf, withSchedule, type Sched } from "../src/client/flashcards.js";
import { dayOf } from "../src/client/habit.js";

const ctx: HydrateContext = { name: "x", root: document, warnOnce: () => undefined };

function marked(tag: string, name: string, text: string, attrs: Record<string, string> = {}): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute("data-self-plugin", name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.textContent = text;
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
});

/** The value of one expression, as the page shows it. */
const calc = (src: string, vars: Record<string, string> = {}): string => {
  const map = new Map<string, CalcValue>();
  for (const [k, v] of Object.entries(vars)) map.set(k, evaluate(v).value);
  const after = new Set<string>();
  return formatValue(evaluate(src, map, after).value, after);
};
const fails = (src: string): string => {
  try {
    evaluate(src);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};

describe("calc: expressions", () => {
  it("works out + - * / % ^ and brackets in the usual order", () => {
    expect(calc("1 + 2 * 3")).toBe("7");
    expect(calc("(1 + 2) * 3")).toBe("9");
    expect(calc("2 ^ 3 ^ 2")).toBe("512");
    expect(calc("-2 ^ 2")).toBe("-4");
    expect(calc("10 % 3")).toBe("1");
    expect(calc("7 / 2")).toBe("3.5");
    expect(calc("1 / 3")).toBe("0.333333");
    expect(calc("2 ^ -1")).toBe("0.5");
    expect(calc("12 × 4 ÷ 2 − 1")).toBe("23");
  });

  it("keeps decimals exact and reads thousands separators", () => {
    expect(calc("0.1 + 0.2")).toBe("0.3");
    expect(calc("1,200.50 + 99.50")).toBe("1,300");
    expect(calc("1_000_000 / 4")).toBe("250,000");
    expect(calc("19.99 * 3")).toBe("59.97");
    expect(calc("1 / 3 * 3")).toBe("1");
  });

  it("reads percentages: of, added, taken off, and as a share", () => {
    expect(calc("20% of 80")).toBe("16");
    expect(calc("80 + 10%")).toBe("88");
    expect(calc("80 - 25%")).toBe("60");
    expect(calc("200 * 15%")).toBe("30");
    expect(calc("12.5%")).toBe("12.5%");
    expect(calc("10% of £45")).toBe("£4.50");
  });

  it("carries a currency written before or after the number, and never mixes two", () => {
    expect(calc("£12 + 3")).toBe("£15");
    expect(calc("£12.5 * 2")).toBe("£25");
    expect(calc("£10 / 3")).toBe("£3.33");
    expect(calc("12 € + 8 €")).toBe("20 €");
    expect(calc("£60 / £20")).toBe("3");
    expect(fails("£12 + 5 €")).toBe("Can't add £ and €");
  });

  it("reads labels before numbers and names defined above", () => {
    expect(calc("rent 900 + bills 120")).toBe("1,020");
    expect(calc("coffee £3.20 * 5")).toBe("£16");
    expect(calc("45 * 4 weeks")).toBe("180");
    expect(calc("total / 3", { total: "1200" })).toBe("400");
    expect(calc("per person * 2", { "per person": "400" })).toBe("800");
    expect(calc("rent % 7", { rent: "900" })).toBe("4");
    expect(evaluate("rent 900 + bills 120").labels.map((l) => l.name)).toEqual(["rent", "bills"]);
  });

  it("has the functions of calculated columns: round, min, max, abs", () => {
    expect(calc("round(2.5)")).toBe("3");
    expect(calc("round(10 / 3; 2)")).toBe("3.33");
    expect(calc("round(£10 / 3, 1)")).toBe("£3.30");
    expect(calc("min(4, 2, 9) + max(1; 7)")).toBe("9");
    expect(calc("abs(3 - 10)")).toBe("7");
    expect(calc("tip round(12.4) * 2")).toBe("24");
    expect(calc("max(rent, 1000)", { rent: "900" })).toBe("1,000");
    expect(evaluate("tip round(12.4) + 1").labels.map((l) => l.name)).toEqual(["tip"]);
    expect(fails("max(£1, 2 €)")).toBe("Can't compare £ and €");
    expect(fails("round(2; 1.5)")).toBe("round's places are a whole number up to 15");
  });

  it("says what is wrong, quietly", () => {
    expect(fails("rent + 5")).toBe("Unknown name “rent”");
    expect(fails("1 / 0")).toBe("Division by zero");
    expect(fails("(1 + 2")).toBe("A bracket is not closed");
    expect(fails("1 + 2)")).toBe("A bracket is not opened");
    expect(fails("3 +")).toBe("Something is missing at the end");
    expect(fails("3 4")).toBe("An operator is missing");
    expect(fails("2 ^ 999")).toBe("Too big");
    expect(fails("")).toBe("Nothing to work out");
    expect(fails("3 & 4")).toBe("Can't read “&”");
    expect(() => tokenize("1 + 2")).not.toThrow();
  });
});

describe("calc: a block of lines", () => {
  it("works the example out from the top down, with labels as names", () => {
    const sheet = evaluateSheet("# Flat\nrent 900 + bills 120 =\nfood 45 * 4 =\ntotal = rent + bills + food\nper person = total / 3\n");
    expect(sheet.title).toBe("Flat");
    const calcs = sheet.lines.filter((l) => l.kind === "calc");
    expect(calcs.map((l) => l.result)).toEqual(["1,020", "180", "1,200", "400"]);
    expect(calcs.map((l) => l.trailing)).toEqual([true, true, false, false]);
    expect(calcs.map((l) => l.name)).toEqual([null, "food", "total", "per person"]);
  });

  it("adds up and averages the results above, back to a blank line", () => {
    const sheet = evaluateSheet("a 5 =\n\nb 10 =\nc 20 =\nsum =\navg =\n");
    expect(sheet.lines.filter((l) => l.kind === "calc").map((l) => l.result)).toEqual(["5", "10", "20", "30", "15"]);
    expect(evaluateSheet("sum =").lines[0]?.error).toBe("Nothing above to add up");
  });

  it("leaves prose and comments alone and notes errors on their line", () => {
    const sheet = evaluateSheet("Shopping for the trip\n// a comment\n2 + 2 = 4\nboots + 1 =\nx = 3 =\n");
    expect(sheet.lines.map((l) => l.kind)).toEqual(["text", "comment", "text", "calc", "calc", "blank"]);
    expect(sheet.lines[3]?.error).toBe("Unknown name “boots”");
    expect(sheet.lines[4]?.result).toBe("3");
  });

  it("shows a currency after the number when the block writes it so", () => {
    const sheet = evaluateSheet("hotel 95 € * 3 =\nhotel / 2 =");
    expect(sheet.lines.map((l) => l.result)).toEqual(["285 €", "142.50 €"]);
  });

  it("draws each result after its line and never changes the text", () => {
    const el = marked("pre", "calc", "rent 900 + bills 120 =\ntotal = rent + bills\nnope =\n");
    createCalcClient().hydrate(el, ctx);
    const results = [...el.querySelectorAll(".selfp-calc-result")].map((r) => r.textContent);
    expect(results).toEqual(["1,020", "1,020"]);
    expect(el.querySelectorAll(".selfp-calc-eq")).toHaveLength(1);
    expect(el.querySelector(".selfp-calc-note")?.textContent).toBe("Unknown name “nope”");
    expect(el.querySelector(".selfp-calc-line")?.textContent).toContain("rent 900 + bills 120 =");
  });

  it("reads boxes, ranges and ticks, and leaves lines that only look like one alone", () => {
    const sheet = evaluateSheet("price [£320,000] 100,000 to 600,000\ndeposit* [10%] 5% to 40% by 5%\n[x] VAT\n[ ] survey\nloan = price - deposit of price\nfee = 200 * VAT + 500 * survey\nsee [1] for more\nsize [big]\n");
    expect(sheet.lines.map((l) => l.kind)).toEqual(["input", "input", "input", "input", "calc", "calc", "text", "input", "blank"]);
    expect(sheet.lines[0]?.input?.range).toEqual({ lo: 100000, hi: 600000, step: 5000, by: false });
    expect(sheet.lines[1]?.input).toMatchObject({ gives: true, range: { lo: 5, hi: 40, step: 5 } });
    expect(sheet.lines[4]?.result).toBe("£288,000");
    expect(sheet.lines[5]?.result).toBe("200");
    expect(sheet.lines[7]?.error).toBe("This is not a number");
  });

  it("adds boxes up with the results", () => {
    expect(evaluateSheet("rent [£900]\nbills [£120]\nsum =").lines[2]?.result).toBe("£1,020");
  });

  const HOUSE = "price [£320,000] 100,000 to 600,000\ndeposit* [10%] 5% to 40%\nyears [25]\nloan = price - deposit of price\nper year = loan / years\n";
  const work = (t: string) => evaluateSheet(t).lines.map((l) => (l.value ? Number(l.result?.replace(/[£,%]/g, "") ?? l.input?.shape?.n) : null));

  it("pulls a result back to the number under it, the starred one first", () => {
    const under = restsOn(HOUSE, work);
    expect(under.get(4)).toEqual([0, 1, 2]);
    const p = pullOf(HOUSE, 4, under.get(4) ?? [], work);
    expect(p?.input).toBe(1);
    // 25 years of £10,240 is £256,000: a fifth down on £320,000.
    expect(p?.to(10240).split("\n")[1]).toBe("deposit* [20%] 5% to 40%");
    // No further than the slider goes.
    expect(p?.to(999999).split("\n")[1]).toBe("deposit* [5%] 5% to 40%");
    const plain = HOUSE.replace("deposit*", "deposit");
    const q = pullOf(plain, 4, under.get(4) ?? [], work);
    expect(q?.to(14400).split("\n")[0]).toBe("price [£400,000] 100,000 to 600,000");
  });

  it("keeps to the writer's own step when a result is pulled", () => {
    const save = "left £1,600 =\na month [£200] 50 to 400 by 10\nmonths = left / a month =\n";
    const p = pullOf(save, 2, [1], work);
    const line = (want: number) => p?.to(want).split("\n")[1];
    expect(line(4)).toBe("a month [£400] 50 to 400 by 10");
    expect(line(10.2)).toBe("a month [£160] 50 to 400 by 10");
    // A pull too small for a step still moves one.
    expect(line(7.9)).toBe("a month [£210] 50 to 400 by 10");
    expect(line(8)).toBe("a month [£200] 50 to 400 by 10");
  });

  it("writes a slid number into the block as one change, in the document's own words", async () => {
    const before = "Résumé £\n\n```calc\nprice [£320,000] 100,000 to 600,000\nhalf = price / 2\n```\n";
    const body = "price [£320,000] 100,000 to 600,000\nhalf = price / 2\n";
    let doc = before;
    const asked: EditRequest[] = [];
    const edits: EditHost = {
      read: async () => doc,
      propose: async (_el, r) => {
        asked.push(r);
        const c = r.changes[0] as EditRequest["changes"][number];
        const bytes = new TextEncoder().encode(doc);
        const dec = new TextDecoder();
        expect(dec.decode(bytes.slice(c.from, c.to))).toBe(c.expect);
        doc = dec.decode(bytes.slice(0, c.from)) + c.insert + dec.decode(bytes.slice(c.to));
        return true;
      },
    };
    const el = marked("pre", "calc", body);
    createCalcClient().hydrate(el, { ...ctx, edits });
    const slider = el.querySelector("input[type=range]") as HTMLInputElement;
    slider.value = "401234";
    slider.dispatchEvent(new Event("input"));
    expect(el.querySelector(".selfp-calc-result")?.textContent).toBe("£200,000");
    expect(asked).toHaveLength(0);
    slider.dispatchEvent(new Event("change"));
    await new Promise((r) => setTimeout(r, 0));
    expect(asked).toHaveLength(1);
    expect(doc).toBe(before.replace("£320,000", "£400,000"));
    // Typed without its pound sign, kept as pounds.
    const box = el.querySelector("input[type=text]") as HTMLInputElement;
    box.value = "250000";
    box.dispatchEvent(new Event("input"));
    box.dispatchEvent(new Event("change"));
    await new Promise((r) => setTimeout(r, 0));
    expect(doc).toBe(before.replace("£320,000", "£250,000"));
    // An arrow key on the result.
    el.querySelector(".is-pulled")?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    await new Promise((r) => setTimeout(r, 0));
    expect(doc).toBe(before.replace("£320,000", "£252,000"));
  });

  it("stands still in an export", () => {
    const el = marked("pre", "calc", "price [£320] 1 to 600\n[x] VAT\nhalf = price / 2\n");
    el.setAttribute("data-self-static", "");
    createCalcClient().hydrate(el, ctx);
    expect(el.querySelectorAll("input, .is-pulled")).toHaveLength(0);
    expect([...el.querySelectorAll(".selfp-calc-result")].map((r) => r.textContent)).toEqual(["£320", "yes", "£160"]);
  });

  it("shows a sum inside a sentence", () => {
    const el = marked("span", "calc", "4 * 5 * £7.50", { kind: "inline" });
    createCalcClient().hydrate(el, ctx);
    expect(el.textContent).toBe("£150");
    expect(el.getAttribute("title")).toBe("4 * 5 * £7.50 = £150");
    const bad = marked("span", "calc", "4 * apples", { kind: "inline" });
    createCalcClient().hydrate(bad, ctx);
    expect(bad.hasAttribute("data-error")).toBe(true);
    expect(bad.textContent).toBe("4 * apples");
  });
});

const D = (iso: string) => dayOf(iso) as number;

describe("flashcards: the schedule", () => {
  it("reads and writes the suffix, and leaves cards without one alone", () => {
    expect(readSuffix("Portugal :: Lisbon  ~ 2026-10-04 6d")).toEqual({ rest: "Portugal :: Lisbon", sched: { due: D("2026-10-04"), ivl: 6, ease: 250 } });
    expect(readSuffix("a :: b ~2026-10-04 12d 230%").sched).toEqual({ due: D("2026-10-04"), ivl: 12, ease: 230 });
    expect(readSuffix("a :: b ~ 2026-10-04").sched?.ivl).toBe(1);
    expect(readSuffix("a :: b ~ 2026-02-30 3d").sched).toBeNull();
    expect(readSuffix("a :: about ~ 30 people").sched).toBeNull();
    expect(suffixOf({ due: D("2026-10-04"), ivl: 6, ease: 250 })).toBe("~ 2026-10-04 6d");
    expect(suffixOf({ due: D("2026-10-04"), ivl: 6, ease: 230 })).toBe("~ 2026-10-04 6d 230%");
    expect(withSchedule("a :: b", { due: D("2026-10-01"), ivl: 1, ease: 250 })).toBe("a :: b  ~ 2026-10-01 1d");
    expect(withSchedule("  a :: b  ~ 2026-09-01 3d  ", { due: D("2026-10-01"), ivl: 8, ease: 250 })).toBe("  a :: b  ~ 2026-10-01 8d");
    const deck = parseDeck("# Caps\nnew: 3\nPortugal :: Lisbon  ~ 2026-10-04 6d\nNorway | Oslo");
    expect(deck.newPerDay).toBe(3);
    expect(deck.cards.map((c) => [c.q, c.a, c.line, c.sched?.ivl ?? null])).toEqual([
      ["Portugal", "Lisbon", 2, 6],
      ["Norway", "Oslo", 3, null],
    ]);
  });

  it("schedules like SM-2: learning steps, then intervals that grow with the ease", () => {
    const t = D("2026-09-29");
    expect(schedule(null, 1, t)).toEqual({ due: t, ivl: 0, ease: 250 });
    expect(schedule(null, 2, t)).toEqual({ due: t + 1, ivl: 1, ease: 250 });
    expect(schedule(null, 3, t)).toEqual({ due: t + 1, ivl: 1, ease: 250 });
    expect(schedule(null, 4, t)).toEqual({ due: t + 4, ivl: 4, ease: 250 });
    const s: Sched = { due: t, ivl: 6, ease: 250 };
    expect(schedule(s, 1, t)).toEqual({ due: t, ivl: 0, ease: 230 });
    expect(schedule(s, 2, t)).toEqual({ due: t + 7, ivl: 7, ease: 235 });
    expect(schedule(s, 3, t)).toEqual({ due: t + 15, ivl: 15, ease: 250 });
    expect(schedule(s, 4, t)).toEqual({ due: t + 20, ivl: 20, ease: 265 });
    expect(schedule({ due: t, ivl: 1, ease: 130 }, 1, t).ease).toBe(130);
    expect(schedule({ due: t, ivl: 30000, ease: 300 }, 3, t).ivl).toBe(36500);
    // The same review always gives the same date.
    expect(schedule(s, 3, t)).toEqual(schedule(s, 3, t));
  });

  it("queues the due cards, oldest first, then a few new ones", () => {
    const t = D("2026-09-29");
    const deck = parseDeck("a :: 1  ~ 2026-09-29 3d\nb :: 2\nc :: 3  ~ 2026-09-20 5d\nd :: 4  ~ 2026-10-10 9d\ne :: 5\nf :: 6");
    expect(reviewQueue(deck.cards, t, 2)).toEqual([2, 0, 1, 4]);
    expect(reviewQueue(deck.cards, t, 0)).toEqual([2, 0]);
    expect(spanText(0)).toBe("now");
    expect(spanText(6)).toBe("6d");
    expect(spanText(90)).toBe("3mo");
    expect(spanText(500)).toBe("1.4y");
  });
});

describe("flashcards: review", () => {
  const editsOf = (get: () => string, set: (t: string) => void, requests: EditRequest[]): EditHost => ({
    read: async () => get(),
    propose: async (_el, req) => {
      requests.push(req);
      const c = req.changes[0]!;
      const text = get();
      const bytes = new TextEncoder().encode(text);
      const dec = new TextDecoder();
      if (dec.decode(bytes.subarray(c.from, c.to)) !== c.expect) return false;
      set(dec.decode(bytes.subarray(0, c.from)) + c.insert + dec.decode(bytes.subarray(c.to)));
      return true;
    },
  });

  it("shows what is due, and grading writes the next date into the card's line", async () => {
    const body = "# Capitals\nPortugal :: Lisbon  ~ 2026-09-28 3d\nNorway :: Oslo  ~ 2026-10-20 9d\nLatvia :: Riga\n";
    let text = `# Deck\n\n\`\`\`flashcards\n${body}\`\`\`\n`;
    const requests: EditRequest[] = [];
    const el = marked("pre", "flashcards", body);
    createFlashcardsClient({ new: "1" }, { now: () => new Date(2026, 8, 29, 9) }).hydrate(el, { ...ctx, edits: editsOf(() => text, (t) => (text = t), requests) });
    expect(el.querySelector(".selfp-fc-count")?.textContent).toBe("2 due today, 2 learned");
    const card = el.querySelector<HTMLButtonElement>(".selfp-fc-card")!;
    expect(card.textContent).toContain("Portugal");
    const good = el.querySelector<HTMLButtonElement>('.selfp-fc-grade[data-grade="3"]')!;
    expect(good.hidden).toBe(true);
    card.click();
    expect(card.textContent).toContain("Lisbon");
    expect(good.hidden).toBe(false);
    expect(good.textContent).toContain("8d");
    good.click();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.label).toBe("Review card");
    expect(text).toContain("Portugal :: Lisbon  ~ 2026-10-07 8d\n");
    // The new card comes next; 1 on the keyboard grades it Again, and it comes round once more.
    await vi.waitFor(() => expect(card.textContent).toContain("Latvia"));
    card.click();
    el.querySelector(".selfp-fc-root")!.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(text).toContain("Latvia :: Riga  ~ 2026-09-29 0d\n");
    await vi.waitFor(() => expect(card.textContent).toContain("Latvia"));
    card.click();
    el.querySelector(".selfp-fc-root")!.dispatchEvent(new KeyboardEvent("keydown", { key: "3", bubbles: true }));
    await vi.waitFor(() => expect(requests).toHaveLength(3));
    expect(text).toContain("Latvia :: Riga  ~ 2026-09-30 1d\n");
    await vi.waitFor(() => expect(card.textContent).toContain("Nothing more to review today"));
    expect(text).toContain("Norway :: Oslo  ~ 2026-10-20 9d\n");
  });

  it("stays the practice deck where nothing can be written, without the dates", () => {
    const el = marked("pre", "flashcards", "Portugal :: Lisbon  ~ 2026-09-28 3d\nNorway :: Oslo\n");
    createFlashcardsClient().hydrate(el, ctx);
    expect(el.querySelectorAll(".selfp-fc-grade")).toHaveLength(0);
    expect(el.querySelector(".selfp-fc-got")).not.toBeNull();
    const card = el.querySelector<HTMLButtonElement>(".selfp-fc-card")!;
    card.click();
    expect(card.textContent).toContain("Lisbon");
    expect(card.textContent).not.toContain("~");
  });
});
