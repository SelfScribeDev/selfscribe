// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// Chart views (D134): the client's numbers agree with the engine's static table, and the chart
// is drawn by the chart plugin, redrawn when a number changes.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { bucketLabel, chartColumns, chartOf, measures } from "../src/client/view/chart.js";
import { rowsOf, tableOf, type Payload } from "../src/client/view/model.js";
import { createViewClient, payloadOf } from "../src/client/view/view.js";

const WASM = "../selfscribe/wasm/selfscribe_wasm_bg.wasm";

beforeAll(async () => {
  await init(readFileSync(WASM));
});

function html(text: string): string {
  const doc = parse(text, { path: "doc.self" });
  try {
    return render_html(doc).html;
  } finally {
    doc.free();
  }
}

function views(text: string): HTMLElement[] {
  const box = document.createElement("div");
  box.innerHTML = html(text);
  document.body.replaceChildren(box);
  return Array.from(box.querySelectorAll("[data-self-plugin=view]")) as HTMLElement[];
}

/** The engine's static table of numbers: header row, then one row per category. */
function staticNumbers(el: Element): string[][] {
  return Array.from(el.querySelectorAll(".self-chart-table tr")).map((tr) => Array.from(tr.children).map((c) => c.textContent ?? ""));
}

/** The client's numbers in the same shape. */
function clientNumbers(el: Element): string[][] {
  const p = payloadOf(el) as Payload;
  const n = chartOf(rowsOf(p), tableOf(p.columns), p.view);
  return [[n.header, ...n.series.map((s) => s.name)], ...n.categories.map((c, i) => [c, ...n.series.map((s) => s.values[i] ?? "")])];
}

const DOC = `~~~ selfscribe
use data
~~~
\`\`\`data expenses as hidden
item, kind:choice(home|food|fun), amount:number, stars:rating, date:date
Rent, home, 950.00, 3, 2026-07-01
Groceries, food, 80.50, 4, 2026-07-12
Cinema, fun, 24, 5, 2026-09-03
Market, food, 19.50, 2, 2026-09-20
Snacks, , 5, 1,
\`\`\`

view: expenses as chart by kind sum amount

view: expenses as chart line by month sum amount avg amount

view: expenses as chart by date week group kind count

view: expenses as chart pie group kind max stars

view: expenses as chart hbar by date quarter
`;

describe("chart numbers", () => {
  it("agree with the engine's static table", () => {
    const els = views(DOC);
    expect(els).toHaveLength(5);
    for (const el of els) {
      expect(staticNumbers(el).length).toBeGreaterThan(1);
      expect(clientNumbers(el)).toEqual(staticNumbers(el));
    }
    expect(staticNumbers(els[1] as Element)[2]).toEqual(["Aug 2026", "0", ""]);
  });

  it("pick the columns and totals as the engine does", () => {
    const [el] = views(DOC);
    const p = payloadOf(el as Element) as Payload;
    const t = tableOf(p.columns);
    expect(chartColumns({ ...p.view, by: null, group: null }, t)).toEqual({ by: 1, group: -1 });
    expect(chartColumns({ ...p.view, by: null, group: "item" }, t)).toEqual({ by: 0, group: -1 });
    expect(measures({ ...p.view, totals: [] }, t)).toEqual([["count", null]]);
    expect(measures({ ...p.view, totals: [["min", "date"], ["sum", "amount"]] }, t)).toEqual([["sum", "amount"]]);
    expect(bucketLabel("month", 2026 * 12 + 8)).toBe("Sep 2026");
    expect(bucketLabel("quarter", 2026 * 4 + 2)).toBe("2026 Q3");
  });
});

class FakeHost implements EditHost {
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.text = apply(this.text, req.changes);
    return true;
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("a chart view", () => {
  const small = "~~~ selfscribe\nuse data\n~~~\n```data t as chart by kind sum n\nname, kind:choice(a|b), n:number\nx, a, 2\ny, b, 5\nz, a, 1\n```\n";

  it("draws the chart plugin's bars, with the value on focus", async () => {
    const [el] = views(small) as [HTMLElement];
    await createViewClient().hydrate(el, { name: "view", root: el.parentElement as HTMLElement, warnOnce: () => undefined });
    const bars = el.querySelectorAll("[data-testid=view-chart] svg .selfp-bar");
    expect(bars).toHaveLength(2);
    // A series of a sum is named by its column, as a heading writes it.
    expect(bars[0]?.getAttribute("aria-label")).toBe("a · N: 3");
    expect(bars[0]?.getAttribute("tabindex")).toBe("0");
    bars[1]?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(el.querySelector(".v-chart-value")?.textContent).toBe("b · N: 5");
    // The kinds switcher offers Chart, and the totals stay under it.
    const kinds = Array.from(el.querySelectorAll(".v-kinds button")).map((b) => b.textContent);
    expect(kinds).toContain("Chart");
    expect(el.querySelector(".v-foot")?.textContent).toContain("N 8");
  });

  it("redraws when a number changes in the table, and keeps the chart when none does", async () => {
    const host = new FakeHost(small);
    const [el] = views(small) as [HTMLElement];
    await createViewClient().hydrate(el, { name: "view", root: el.parentElement as HTMLElement, warnOnce: () => undefined, edits: host });
    const first = el.querySelector("[data-testid=view-chart]");
    // To the table, edit y's number, and back to the chart.
    (Array.from(el.querySelectorAll(".v-kinds button")).find((b) => b.textContent === "Table") as HTMLElement).click();
    const td = el.querySelector('tbody td[data-row="1"][data-col="2"]') as HTMLElement;
    td.click();
    const input = td.querySelector("input") as HTMLInputElement;
    input.value = "9";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    await flush();
    expect(host.text).toContain("y, b, 9");
    (Array.from(el.querySelectorAll(".v-kinds button")).find((b) => b.textContent === "Chart") as HTMLElement).click();
    const bars = el.querySelectorAll("[data-testid=view-chart] svg .selfp-bar");
    expect(bars[1]?.getAttribute("aria-label")).toBe("b · N: 9");
    expect(el.querySelector("[data-testid=view-chart]")).not.toBe(first);
    // Searching for nothing new keeps the same numbers, so the same chart.
    const again = el.querySelector("[data-testid=view-chart]");
    (Array.from(el.querySelectorAll(".v-kinds button")).find((b) => b.textContent === "Chart") as HTMLElement).click();
    expect(el.querySelector("[data-testid=view-chart]")).toBe(again);
  });

  it("writes the chart into the view's line with Save view", async () => {
    const doc = "~~~ selfscribe\nuse data\n~~~\n```data t\nname, kind:choice(a|b), n:number, day:date\nx, a, 2, 2026-01-05\n```\n\nview: t by day month sum n\n";
    const host = new FakeHost(doc);
    const [, el] = views(doc) as [HTMLElement, HTMLElement];
    await createViewClient().hydrate(el, { name: "view", root: el.parentElement as HTMLElement, warnOnce: () => undefined, edits: host });
    (Array.from(el.querySelectorAll(".v-kinds button")).find((b) => b.textContent === "Chart") as HTMLElement).click();
    expect(el.querySelectorAll("[data-testid=view-chart] svg .selfp-bar")).toHaveLength(1);
    (Array.from(el.querySelectorAll(".v-btn")).find((b) => b.textContent === "Save view") as HTMLElement).click();
    await flush();
    expect(host.text).toContain("view: t as chart by day month sum n\n");
  });
});
