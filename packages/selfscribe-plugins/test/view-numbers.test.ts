// @vitest-environment happy-dom
// How views write figures and which days they show at a glance: numbers grouped in thousands,
// with a currency a column's name carries, to the places its values use; a plain chart with no
// stray totals line, its axes named when both are numbers; tiles, day squares and habit rows
// that end on the latest record when none falls in the days up to today; and a plain view's
// search box as tall as its text.
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost } from "selfscribe/client";
import { civilFromDays, isoDate, localToday } from "../src/client/view/model.js";
import { CURRENCY_VAR, currencyOf, currencyVars, moneyColumns, numberLook, parseCurrency, readCurrency, sayCount, sayNumber, viewPageVars } from "../src/client/view/numbers.js";
import { DATES_VAR, datesVars, parseDates, sayDate } from "../src/client/view/dateshow.js";
import { rangeEnd, sayDay } from "../src/client/view/glance.js";
import { VIEW_CSS } from "../src/client/view/styles.js";
import { createHabitClient } from "../src/client/habit.js";

beforeAll(async () => {
  await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
});

afterEach(() => {
  document.body.innerHTML = "";
});

function render(text: string): { html: string; errors: string[] } {
  const doc = parse(text, { path: "doc.self" });
  try {
    return { html: render_html(doc).html, errors: doc.diagnostics.map((d) => `${d.line}:${d.col} ${d.message}`) };
  } finally {
    doc.free();
  }
}

async function mount(text: string, n = 0): Promise<HTMLElement> {
  return mountIn(text, document.createElement("div"), n);
}

/** Draws view `n` of `text` inside `box` (a page that may carry `--self-currency`). */
async function mountIn(text: string, box: HTMLElement, n = 0, edits?: EditHost): Promise<HTMLElement> {
  vi.resetModules();
  const { createViewClient } = await import("../src/client/view/view.js");
  box.innerHTML = render(text).html;
  document.body.replaceChildren(box);
  const el = box.querySelectorAll("[data-self-plugin=view]")[n] as HTMLElement;
  await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, ...(edits ? { edits } : {}) });
  return el;
}

const head = "~~~ selfscribe\nuse data\n~~~\n";
const todayNum = Math.floor(localToday().key / 86400000);
const day = (back: number): string => isoDate(civilFromDays(todayNum - back));
const tiles = (el: HTMLElement): string[] => Array.from(el.querySelectorAll(".v-stat")).map((t) => `${t.querySelector(".v-stat-figure")?.textContent} ${t.querySelector(".v-stat-caption")?.textContent}`);

describe("a column's currency", () => {
  it("is a sign or a code its name carries, before, after or in brackets", () => {
    expect(currencyOf("€ refunded")).toEqual({ sign: "€", words: "refunded" });
    expect(currencyOf("amount £")).toEqual({ sign: "£", words: "amount" });
    expect(currencyOf("price (£)")).toEqual({ sign: "£", words: "price" });
    expect(currencyOf("cost (CHF)")).toEqual({ sign: "CHF", words: "cost" });
    expect(currencyOf("fare in $")).toEqual({ sign: "$", words: "fare" });
    for (const plain of ["amount", "still to pay", "orders (all)", "price per kg"]) expect(currencyOf(plain), plain).toBeNull();
  });
});

describe("a figure", () => {
  const look = (name: string, ...values: string[]) => numberLook({ name, type: "number" }, values);

  it("is grouped in thousands, and a total shows the places the column's values use", () => {
    const plain = look("amount", "1095.00", "18.65", "96.4");
    expect(plain).toEqual({ sign: "", places: 2, pence: true, group: true });
    expect(sayNumber("12500", look("n", "12500"))).toBe("12,500");
    expect(sayNumber("3241.5", plain, "sum")).toBe("3,241.50");
    expect(sayNumber("1234567.125", look("n", "0.125"), "sum")).toBe("1,234,567.125");
    // A cell keeps its own places; a figure that is not a number is left as it is.
    expect(sayNumber("96.4", plain)).toBe("96.4");
    expect(sayNumber("n/a", plain)).toBe("n/a");
    expect(sayNumber("-1500", look("n", "-1500"))).toBe("-1,500");
  });

  it("is money with the column's currency: no pence when every value is whole, else two places", () => {
    const whole = look("revenue €", "12", "3572");
    expect(sayNumber("12500", whole, "sum")).toBe("€12,500");
    expect(sayNumber("162.3636", whole, "avg")).toBe("€162.36");
    const pence = look("€ refunded", "120", "45.5");
    expect(sayNumber("2716.45", pence, "sum")).toBe("€2,716.45");
    expect(sayNumber("120", pence)).toBe("€120.00");
    expect(sayNumber("-82.57", look("left (£)", "1.10"), "sum")).toBe("-£82.57");
    expect(sayNumber("1200", look("cost (CHF)", "1200", "45"))).toBe("CHF 1,200");
    // A third place, where the values have one, is kept.
    expect(sayNumber("1.459", look("fuel £", "1.459", "1.5"))).toBe("£1.459");
  });

  it("leaves a column of years ungrouped, but groups its sum", () => {
    const years = look("year", "1998", "2026");
    expect(years.group).toBe(false);
    expect(sayNumber("2026", years)).toBe("2026");
    expect(sayNumber("4024", years, "sum")).toBe("4,024");
    // Years by their values, whatever the name; one figure alone, or one out of range, is a number.
    expect(look("released", "1998", "2004").group).toBe(false);
    expect(look("wholesale", "1197").group).toBe(true);
    expect(look("wholesale", "1999").group).toBe(true);
    expect(look("price", "1299", "1499").group).toBe(true);
    expect(sayCount(13750)).toBe("13,750");
  });
});

describe("the document's currency (`set currency`)", () => {
  it("is a sign or a code, and may name columns with it or without it", () => {
    expect(parseCurrency("£")).toEqual({ sign: "£", with: [], without: [] });
    expect(parseCurrency("chf with rate, Day Rate without deposit")).toEqual({ sign: "CHF", with: ["rate", "day rate"], without: ["deposit"] });
    for (const bad of ["", "pounds", "12", "££"]) expect(parseCurrency(bad), bad).toBeNull();
  });

  it("reaches the page as a CSS string no document text can end", () => {
    expect(currencyVars("€")).toEqual({ [CURRENCY_VAR]: '"€"' });
    expect(currencyVars('£ with "a"; b\\')).toEqual({ [CURRENCY_VAR]: '"£ with \\"a\\"; b\\\\"' });
    expect(currencyVars("dollars")).toEqual({});
    expect(currencyVars(null)).toEqual({});
  });

  it("applies to the columns that are clearly money, and to those worked out from them", () => {
    const cols = (header: string) =>
      header.split(", ").map((h) => {
        const [name = "", calc] = h.split(" = ");
        return { name, type: "number" as const, ...(calc ? { calc } : {}) };
      });
    const names = (header: string, set = "£") => {
      const c = cols(header);
      return [...moneyColumns(c, parseCurrency(set) as never)].map((i) => c[i]?.name);
    };
    // The budget's plan, and the sales orders.
    expect(names("planned, billed = sum(bills.amount), spent = sum(bills.cleared), still to pay = sum(bills.unpaid), left = planned - sum(bills.amount)")).toEqual(["planned", "billed", "spent", "still to pay", "left"]);
    expect(names("qty, price, cost, revenue = qty * price, margin = qty * (price - cost), orders = 1")).toEqual(["price", "cost", "revenue", "margin"]);
    // Counts, rates, hours, years and a pivot's total are not money; a name of its own is.
    expect(names("hours, rate, total = hours * rate, year, attempts, share %")).toEqual([]);
    expect(names("hours, rate, total = hours * rate", "£ with rate")).toEqual(["rate", "total"]);
    expect(names("amount, tips", "£ without tips")).toEqual(["amount"]);
    expect(names("€ refunded, amount")).toEqual(["amount"]);
    // A yes/no column named `paid` in a sum does not make it money: only number columns count.
    const c = [{ name: "paid", type: "bool" as const }, { name: "late", type: "number" as const, calc: "if(paid; 0; 1)" }];
    expect(moneyColumns(c, parseCurrency("£") as never).size).toBe(0);
  });

  const budget = `${head}\`\`\`data plan as stats sum spent, left, count\ncategory, planned:number, spent:number, left = planned - spent, items:number\nHome, 1480.00, 1317.65, 3\nFun, 150.00, 180.28, 4\n\`\`\`\n\nview: plan as table sum planned, items\n`;

  it("is read from the page the view is drawn in, and a column's own sign wins", async () => {
    const page = document.createElement("div");
    page.style.setProperty(CURRENCY_VAR, '"£"');
    const el = await mountIn(budget, page);
    expect(readCurrency(el)).toEqual({ sign: "£", with: [], without: [] });
    expect(tiles(el)).toEqual(["£1,497.93 spent", "£132.07 left", "2 records"]);
    const table = await mountIn(budget, page, 1);
    expect(Array.from(table.querySelectorAll('tbody td[data-col="3"]')).map((td) => td.textContent)).toEqual(["£162.35", "-£30.28"]);
    expect(Array.from(table.querySelectorAll('tbody td[data-col="4"]')).map((td) => td.textContent)).toEqual(["3", "4"]);
    // Every planned value is whole: whole pounds.
    expect(table.querySelector("tfoot")?.textContent).toBe("sum £1,630sum 7");
    // Without the setting, the same page has no sign.
    expect(tiles(await mount(budget))).toEqual(["1,497.93 spent", "132.07 left", "2 records"]);
  });
});

describe("figures in views", () => {
  const impact = `${head}\`\`\`data impact as stats sum failed, "€ refunded", attempts avg attempts\nregion, attempts:number, failed:number, € refunded:number\nNorth, 6250, 2350, 1240.50\nSouth, 7500, 2837, 1475.95\n\`\`\`\n`;

  it("tiles are grouped and carry the column's currency, which leaves their words", async () => {
    expect(render(impact).errors).toEqual([]);
    expect(tiles(await mount(impact))).toEqual(["5,187 failed", "€2,716.45 refunded", "13,750 attempts", "6,875 avg attempts"]);
  });

  it("a code in brackets is part of a name the engine takes", async () => {
    const text = `${head}\`\`\`data fees as stats sum "fee (CHF)"\nitem, fee (CHF):number\nVisa, 1200\nPass, 45.50\n\`\`\`\n`;
    expect(render(text).errors).toEqual([]);
    expect(tiles(await mount(text))).toEqual(["CHF 1,245.50 fee"]);
  });

  it("a table's cells, its totals and its groups agree with the tiles", async () => {
    const text = `${head}\`\`\`data bills group kind sum "amount £"\nitem, kind:choice(home|fun), amount £:number\nRent, home, 1095.00\nWater, home, 41.2\nConcert, fun, 2058\n\`\`\`\n`;
    expect(render(text).errors).toEqual([]);
    const el = await mount(text);
    const cells = Array.from(el.querySelectorAll('tbody td[data-col="2"]')).map((td) => td.textContent);
    expect(cells).toEqual(["£1,095.00", "£41.20", "£2,058.00"]);
    expect(Array.from(el.querySelectorAll(".v-group-meta")).map((m) => m.textContent)).toEqual(["2 · Amount £1,136.20", "1 · Amount £2,058.00"]);
    expect(el.querySelector("tfoot")?.textContent).toContain("sum £3,194.20");
  });

  it("a list's line and a plain table's sum read the same way", async () => {
    const text = `${head}\`\`\`data lines as list columns item, total\nitem, hours:number, rate:number, total = hours * rate\nMenu design, 12, 60\nWebsite, 20, 650\n\`\`\`\n\nview: lines as table plain sum total\n`;
    const list = await mount(text);
    expect(Array.from(list.querySelectorAll(".v-meta")).map((m) => m.textContent)).toEqual(["720", "13,000"]);
    const table = await mount(text, 1);
    expect(Array.from(table.querySelectorAll("tfoot td")).map((td) => td.textContent)).toContain("13,720");
  });
});

describe("a chart view", () => {
  const trials = `${head}\`\`\`data trials as hidden\ntemperature:number, mean:number, rate = round(1000 / mean)\n20, 98\n30, 51\n40, 27\n\`\`\`\n\nview: trials as chart line by temperature max rate plain\n\nview: trials as chart line by temperature max rate\n\nview: trials as chart by temperature sum mean, rate plain\n`;

  it("plain, shows no totals line under the chart; with its bar, keeps it", async () => {
    expect(render(trials).errors).toEqual([]);
    const plain = await mount(trials, 0);
    expect(plain.querySelector("[data-testid=view-chart]")).not.toBeNull();
    expect(plain.querySelector(".v-foot")).toBeNull();
    expect(plain.textContent).not.toContain("Highest rate 37");
    const barred = await mount(trials, 1);
    expect(barred.querySelector(".v-foot")?.textContent).toContain("Highest rate 37");
  });

  it("names both axes as headings when the categories are numbers, and only the bottom one for several series", async () => {
    const one = await mount(trials, 0);
    expect(Array.from(one.querySelectorAll(".selfp-axis-title")).map((t) => t.textContent)).toEqual(["Temperature", "Rate"]);
    const two = await mount(trials, 2);
    expect(Array.from(two.querySelectorAll(".selfp-axis-title")).map((t) => t.textContent)).toEqual(["Temperature"]);
    // Categories that are words name themselves: no axis titles.
    const words = await mount(`${head}\`\`\`data t as chart by kind sum n plain\nkind, n:number\na, 2\nb, 5\n\`\`\`\n`);
    expect(words.querySelectorAll(".selfp-axis-title")).toHaveLength(0);
  });

  it("writes the measured column's currency on its value axis", async () => {
    const el = await mount(`${head}\`\`\`data t as chart by kind sum "amount £" plain\nkind, amount £:number\na, 1200\nb, 500\n\`\`\`\n`);
    const ticks = Array.from(el.querySelectorAll(".selfp-axis-y text")).map((t) => t.textContent);
    expect(ticks).toContain("£1,200");
  });
});

describe("the days a view at a glance shows", () => {
  it("end today while a record falls in them, else on the latest record", () => {
    expect(rangeEnd([100, 120], 125, 14)).toBe(125);
    expect(rangeEnd([100, 105], 125, 14)).toBe(105);
    expect(rangeEnd([], 125, 14)).toBe(125);
    // Records only ahead of today: the days end on the last of them.
    expect(rangeEnd([140, 150], 125, 14)).toBe(150);
    expect(sayDay(20782, "en-GB")).toBe("25 Nov 2026");
  });

  /** A record a day from `from` days ago to `to` days ago, every switch on. */
  const log = (from: number, to: number, view: string): string => {
    const rows: string[] = [];
    for (let back = from; back >= to; back--) rows.push(`${day(back)}, yes, 4`);
    return `${head}\`\`\`data days ${view}\nday:date, walk:toggle, mood:rating\n${rows.join("\n")}\n\`\`\`\n`;
  };

  it("tiles: the run and the two weeks of bars end on the latest record, and say so", async () => {
    // Live: the last record was yesterday, so the bars end today.
    const live = await mount(log(10, 1, "as stats columns walk"));
    expect(tiles(live)[0]).toBe("10 days in a row");
    expect(live.querySelector(".v-stat-bars")?.getAttribute("aria-label")).toBe("The last 14 days: 10 complete");
    // Kept from long ago: nothing in the last two weeks.
    const old = await mount(log(60, 50, "as stats columns walk"));
    expect(tiles(old)[0]).toBe(`11 days in a row to ${sayDay(todayNum - 50)}`);
    const bars = Array.from(old.querySelectorAll(".v-stat-bar"));
    expect(bars.filter((b) => b.classList.contains("is-full"))).toHaveLength(11);
    expect(bars.at(-1)?.getAttribute("data-day")).toBe(day(50));
    expect(old.querySelector(".v-stat-bars")?.getAttribute("aria-label")).toBe(`The 14 days to ${sayDay(todayNum - 50)}: 11 complete`);
  });

  it("a square per day: the weeks end on the latest record, which the view names", async () => {
    const live = await mount(log(10, 0, "as heat by day columns walk"));
    expect(live.querySelector(".v-heat-day.is-today")).not.toBeNull();
    expect(live.querySelector(".v-foot")?.textContent ?? "").not.toContain("the last day with records");
    const old = await mount(log(200, 190, "as heat by day columns walk"));
    expect(old.querySelectorAll(".v-heat-day.has")).toHaveLength(11);
    expect(old.querySelector(".v-heat-day.is-today")).toBeNull();
    expect(old.querySelector(".v-heat")?.getAttribute("aria-label")).toBe(`5 weeks to ${sayDay(todayNum - 190)}, a square per day`);
    expect(old.querySelector(".v-foot")?.textContent).toBe(`Up to ${sayDay(todayNum - 190)}, the last day with records`);
  });

  it("a habit's row ends on the last day written, and comes back to today with a tick", () => {
    const now = new Date(2026, 11, 28, 9);
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "habit");
    el.textContent = "habits: run\n2026-11-24 run\n2026-11-25 run\n";
    document.body.append(el);
    createHabitClient({}, { now: () => now }).hydrate(el, { name: "habit", root: document, warnOnce: () => undefined });
    const days = Array.from(el.querySelectorAll(".selfp-habit-day"));
    expect(days).toHaveLength(28);
    expect(days.filter((d) => d.classList.contains("is-done"))).toHaveLength(2);
    expect(days.at(-1)?.querySelector("title")?.textContent).toBe("2026-11-25: done");
    expect(el.querySelector(".selfp-habit-read")?.textContent).toBe(`These are the 28 days to ${sayDay(20782)}, the last day written.`);
    // A live log keeps ending today.
    const live = document.createElement("pre");
    live.setAttribute("data-self-plugin", "habit");
    live.textContent = "2026-12-20 run\n";
    document.body.append(live);
    createHabitClient({}, { now: () => now }).hydrate(live, { name: "habit", root: document, warnOnce: () => undefined });
    expect(live.querySelector(".selfp-habit-day.is-today")).not.toBeNull();
    expect(live.querySelector(".selfp-habit-read")?.textContent).toBe("The last 28 days.");
  });
});

describe("dates in views", () => {
  it("read in the reader's short form with the year, a time as written, ISO when asked", () => {
    expect(sayDate("2026-07-14", "short", "en-GB")).toBe("14 Jul 2026");
    expect(sayDate("2026-07-14", "short", "en-US")).toBe("Jul 14, 2026");
    expect(sayDate("2026-07-14", "weekday", "en-GB")).toMatch(/^Tue,? 14 Jul 2026$/);
    expect(sayDate("2026-07-14T09:30", "short", "en-GB")).toBe("14 Jul 2026, 09:30");
    expect(sayDate("2026-07-14", "iso", "en-GB")).toBe("2026-07-14");
    expect(sayDate("soon", "short", "en-GB")).toBe("soon");
    // The first of a month stays the first in any time zone: the date is shown as written.
    expect(sayDate("2026-01-01", "short", "en-GB")).toBe("1 Jan 2026");
  });

  it("take `set dates` from the page: weekday or ISO, for every column or the ones named", () => {
    expect(parseDates("weekday for due, Start")).toEqual({ style: "weekday", only: ["due", "start"] });
    expect(parseDates("iso")).toEqual({ style: "iso", only: [] });
    expect(parseDates("long")).toBeNull();
    expect(datesVars("iso")).toEqual({ [DATES_VAR]: '"iso"' });
    expect(datesVars("whenever")).toEqual({});
    expect(viewPageVars((k) => ({ currency: "€", dates: "weekday" })[k] ?? null)).toEqual({ [CURRENCY_VAR]: '"€"', [DATES_VAR]: '"weekday"' });
  });

  const tasks = `${head}\`\`\`data tasks as table\ntask, start:date, due:date\nBrief, 2026-07-14, 2026-07-20\n\`\`\`\n\nview: tasks as list columns task, due\n`;

  it("show in tables and lists, keep ISO on the element and in the editing box", async () => {
    const edits = { read: async () => tasks, propose: async () => true };
    const el = await mountIn(tasks, document.createElement("div"), 0, edits);
    const due = el.querySelector('tbody td[data-col="2"]') as HTMLElement;
    expect(due.textContent).toBe(sayDate("2026-07-20"));
    expect(due.textContent).not.toBe("2026-07-20");
    expect(due.querySelector("time")?.getAttribute("datetime")).toBe("2026-07-20");
    due.click();
    expect((due.querySelector("input") as HTMLInputElement).value).toBe("2026-07-20");
    const list = await mount(tasks, 1);
    expect(list.querySelector(".v-meta")?.textContent).toBe(sayDate("2026-07-20"));
  });

  it("follow the page's `set dates`", async () => {
    const page = document.createElement("div");
    page.style.setProperty(DATES_VAR, '"iso"');
    const iso = await mountIn(tasks, page);
    expect(iso.querySelector('tbody td[data-col="2"]')?.textContent).toBe("2026-07-20");
    page.style.setProperty(DATES_VAR, '"weekday for due"');
    const some = await mountIn(tasks, page);
    expect(some.querySelector('tbody td[data-col="2"]')?.textContent).toBe(sayDate("2026-07-20", "weekday"));
    expect(some.querySelector('tbody td[data-col="1"]')?.textContent).toBe(sayDate("2026-07-14"));
  });
});

describe("a plain view's search box", () => {
  it("is not stretched to the bar's flex basis in its column", () => {
    const rule = /\.selfp-view \.v-find \.v-search\{([^}]*)\}/.exec(VIEW_CSS)?.[1] ?? "";
    expect(rule).toContain("flex:none");
  });
});
