// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseChart, parseNumber, splitRow } from "../src/client/chart-parse.js";
import { formatter, niceTicks, renderChart } from "../src/client/chart.js";

const ok = (text: string) => {
  const r = parseChart(text);
  if (!r.ok) throw new Error(`expected ok: ${r.error.message}`);
  return r;
};
const err = (text: string) => {
  const r = parseChart(text);
  if (r.ok) throw new Error("expected an error");
  return r.error;
};

describe("chart parsing", () => {
  it("reads the header, the columns and the rows", () => {
    const { spec, data } = ok("type: bar\ntitle: Visitors\nx: Month\nMonth, 2025, 2026\nJan, 120, 180\nFeb, 140, 210");
    expect(spec).toMatchObject({ kind: "bar", title: "Visitors", xLabel: "Month", stacked: false });
    expect(data.header).toBe("Month");
    expect(data.categories).toEqual(["Jan", "Feb"]);
    expect(data.series.map((s) => s.name)).toEqual(["2025", "2026"]);
    expect(data.series[1]?.values).toEqual([180, 210]);
  });

  it("defaults to a bar chart and numbers headerless series", () => {
    const { spec, data } = ok("Jan, 1, 2\nFeb, 3, 4");
    expect(spec.kind).toBe("bar");
    expect(data.categories).toEqual(["Jan", "Feb"]);
    expect(data.series.map((s) => s.name)).toEqual(["Series 1", "Series 2"]);
  });

  it("knows the chart types and their aliases", () => {
    expect(ok("type: stacked\nA, B\nx, 1").spec).toMatchObject({ kind: "bar", stacked: true });
    expect(ok("type: bar\nstacked: yes\nA, B\nx, 1").spec.stacked).toBe(true);
    expect(ok("type: horizontal\nA, B\nx, 1").spec.kind).toBe("hbar");
    expect(ok("type: doughnut\nA, B\nx, 1").spec.kind).toBe("donut");
    expect(ok("type: area\nstacked: on\nA, B\nx, 1").spec).toMatchObject({ kind: "area", stacked: true });
    expect(ok("type: scatter\nx, y\n1, 2\n3, 4").data.xs).toEqual([1, 3]);
  });

  it("accepts tabs, semicolons and Markdown tables", () => {
    expect(ok("A\tB\nx\t1").data.series[0]?.values).toEqual([1]);
    expect(ok("A; B\nx; 1,5").data.series[0]?.name).toBe("B");
    const md = ok("| Day | Pages |\n|-----|-------|\n| Mon | 4 |\n| Tue | 6 |");
    expect(md.data.categories).toEqual(["Mon", "Tue"]);
    expect(md.data.series[0]?.values).toEqual([4, 6]);
  });

  it("splits quoted fields and parses written numbers", () => {
    expect(splitRow('"Paris, France", "1,200", 3', ",")).toEqual(["Paris, France", "1,200", "3"]);
    expect(splitRow('"say ""hi""", 1', ",")).toEqual(['say "hi"', "1"]);
    // Read as a data block's line (client/csv.ts): spaces after a closing quote are not kept (was `Q1 `).
    expect(splitRow('"Q1" , 5', ",")).toEqual(["Q1", "5"]);
    expect(parseNumber("1,200")).toBe(1200);
    expect(parseNumber("$12.5")).toBe(12.5);
    expect(parseNumber("-$3")).toBe(-3);
    expect(parseNumber("45%")).toBe(45);
    expect(parseNumber("1_000")).toBe(1000);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("n/a")).toBeNull();
    expect(parseNumber("12a")).toBeUndefined();
    expect(parseNumber("1e3")).toBe(1000);
  });

  it("keeps blank cells as gaps", () => {
    const { data } = ok("type: line\nM, A\nJan, 1\nFeb,\nMar, 3");
    expect(data.series[0]?.values).toEqual([1, null, 3]);
  });

  it("skips comments and blank lines", () => {
    const { data } = ok("# a comment\n\nM, A\n// another\nJan, 1\n\nFeb, 2");
    expect(data.categories).toEqual(["Jan", "Feb"]);
  });

  it("points at the line of a mistake", () => {
    expect(err("type: bar\nM, A\nJan, 1\nFeb, 1O")).toEqual({ message: expect.stringContaining("“1O” is not a number"), line: 4 });
    expect(err("M, A\nJan, 1, 2")).toMatchObject({ line: 2, message: expect.stringContaining("header names 1 series") });
    expect(err("type: bars\nA, B\nx, 1")).toMatchObject({ line: 1, message: expect.stringContaining("Did you mean “bar”") });
    expect(err("titel: Hi\nA, B\nx, 1")).toMatchObject({ line: 1, message: expect.stringContaining("Did you mean “title”") });
    expect(err("stacked: maybe\nA, B\nx, 1").message).toContain("yes or no");
    expect(err("min: 10\nmax: 5\nA, B\nx, 1").message).toContain("less than");
    expect(err("palette: neon\nA, B\nx, 1").message).toContain("Unknown palette");
    expect(err("type: pie\nA, B\nx, -1").message).toContain("negative");
    expect(err("type: pie\nA, B\nx, 0").message).toContain("above zero");
    expect(err("type: scatter\nx, y\none, 2").message).toContain("start with a number");
    expect(err("").message).toContain("No data");
    expect(err("type: bar").message).toContain("No data");
    expect(err("Month, Sales").message).toContain("now add rows");
    expect(err("Alone").message).toContain("at least one value");
  });
});

describe("chart scales", () => {
  it("chooses nice ticks", () => {
    expect(niceTicks(0, 260).ticks).toEqual([0, 50, 100, 150, 200, 250, 300]);
    expect(niceTicks(-3.4, 23.5).step).toBe(5);
    expect(niceTicks(0, 1).ticks.at(-1)).toBe(1);
    expect(niceTicks(5, 5).ticks.length).toBeGreaterThan(1);
    const t = niceTicks(0.1, 0.9);
    expect(t.ticks.every((v) => Number.isFinite(v))).toBe(true);
  });

  it("steps by 1, 2 or 5 times a power of ten, and by whole numbers on whole data", () => {
    // Points 0 to 15 read 0 3 5 8 10 13 15 with a step of 2.5.
    expect(niceTicks(0, 15).ticks).toEqual([0, 5, 10, 15]);
    for (let hi = 0.3; hi < 5000; hi *= 1.37) {
      const step = niceTicks(0, hi).step;
      const mantissa = Number((step / 10 ** Math.floor(Math.log10(step))).toPrecision(6));
      expect([1, 2, 5], `0..${hi}`).toContain(mantissa);
    }
    expect(niceTicks(0, 3).step).toBe(0.5);
    expect(niceTicks(0, 3, 5, true).ticks).toEqual([0, 1, 2, 3]);
    expect(niceTicks(4, 4, 5, true).ticks.every(Number.isInteger)).toBe(true);
  });

  it("labels a whole-number axis with whole, different numbers", () => {
    const fig = renderChart(document, "type: hbar\nRound, Points\nGroup 1, 15\nGroup 2, 9\nRound of 16, 3", "theme");
    const labels = Array.from(fig.querySelectorAll(".selfp-axis-x text")).map((t) => t.textContent);
    expect(labels).toEqual(["0", "5", "10", "15"]);
  });

  it("formats values with prefix, unit and compact notation", () => {
    expect(formatter({ prefix: "$", unit: "" }, 500)(1500)).toBe("$1,500");
    expect(formatter({ prefix: "", unit: "%" }, 10)(40)).toBe("40%");
    expect(formatter({ prefix: "", unit: "kg" }, 10)(40)).toBe("40 kg");
    expect(formatter({ prefix: "", unit: "" }, 10000)(25000)).toBe("25K");
    expect(formatter({ prefix: "", unit: "" }, 0.25)(0.5)).toBe("0.5");
    expect(formatter({ prefix: "$", unit: "" }, 1)(-3)).toBe("-$3");
  });
});

describe("chart rendering", () => {
  it("draws an accessible SVG with a hidden data table and a legend", () => {
    const fig = renderChart(document, "type: bar\ntitle: Visitors\nMonth, 2025, 2026\nJan, 120, 180\nFeb, 140, 210", "theme");
    const svg = fig.querySelector("svg");
    expect(svg?.getAttribute("role")).toBe("img");
    expect(svg?.getAttribute("aria-label")).toBe("Grouped bar chart: Visitors");
    expect(svg?.getAttribute("viewBox")).toMatch(/^0 0 640 \d+$/);
    expect(fig.querySelectorAll("path.selfp-bar")).toHaveLength(4);
    expect(fig.querySelector("path.selfp-bar title")?.textContent).toBe("Jan · 2025: 120");
    const table = fig.querySelector(".selfp-sr-only table");
    expect(table?.querySelector("caption")?.textContent).toBe("Visitors");
    expect(table?.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(fig.querySelectorAll(".selfp-legend button")).toHaveLength(2);
    expect(fig.classList.contains("selfp-pal-theme")).toBe(true);
  });

  it("draws every kind", () => {
    const rows = "M, A, B\nJan, 1, 2\nFeb, 3, 1\nMar, 2, 4";
    const kinds: [string, string][] = [
      ["stacked", "path.selfp-bar.selfp-seg"],
      ["hbar", "path.selfp-bar"],
      ["line", "path.selfp-line"],
      ["area", "path.selfp-area"],
      ["pie", "path.selfp-slice"],
      ["donut", "path.selfp-slice"],
    ];
    for (const [type, sel] of kinds) {
      const fig = renderChart(document, `type: ${type}\n${rows}`, "vivid");
      expect(fig.querySelector(sel), type).not.toBeNull();
      expect(fig.querySelector(".selfp-card-error"), type).toBeNull();
    }
    const sc = renderChart(document, "type: scatter\nx, y\n1, 2\n2, 3", "pastel");
    expect(sc.querySelectorAll("circle.selfp-point")).toHaveLength(2);
    const donut = renderChart(document, "type: donut\nprefix: $\nItem, Spent\nRent, 1450\nFood, 620", "theme");
    expect(donut.querySelector(".selfp-donut-total")?.textContent).toBe("$2,070");
  });

  it("uses the chart's own palette over the setting", () => {
    expect(renderChart(document, "palette: mono\nA, B\nx, 1", "vivid").classList.contains("selfp-pal-mono")).toBe(true);
  });

  it("shows an error card with the source and the bad line", () => {
    const card = renderChart(document, "M, A\nJan, x", "theme");
    expect(card.classList.contains("selfp-card-error")).toBe(true);
    expect(card.textContent).toContain("“x” is not a number");
    expect(card.querySelector(".selfp-line-bad")?.textContent).toBe("Jan, x");
  });

  it("cannot be used to inject markup", () => {
    const evil = 'type: bar\ntitle: <img src=x onerror=alert(1)>\nM, "<script>alert(1)</script>"\n"<svg onload=alert(1)>", 3\njavascript:alert(1), 4';
    const fig = renderChart(document, evil, "theme");
    document.body.replaceChildren(fig);
    expect(document.querySelectorAll("script, img, iframe").length).toBe(0);
    for (const el of Array.from(document.querySelectorAll("*"))) {
      for (const a of Array.from(el.attributes)) expect(a.name.startsWith("on"), `${el.tagName} ${a.name}`).toBe(false);
    }
    expect(fig.querySelector(".selfp-chart-title")?.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(fig.querySelector("svg")?.querySelectorAll("svg").length).toBe(0);
  });

  it("legend buttons dim their series", () => {
    const fig = renderChart(document, "M, A, B\nJan, 1, 2", "theme");
    document.body.replaceChildren(fig);
    const btn = fig.querySelector<HTMLButtonElement>('.selfp-legend button[data-series="1"]');
    btn?.click();
    expect(btn?.getAttribute("aria-pressed")).toBe("false");
    expect(fig.querySelector('path[data-series="1"]')?.classList.contains("selfp-off")).toBe(true);
    btn?.click();
    expect(fig.querySelector('path[data-series="1"]')?.classList.contains("selfp-off")).toBe(false);
  });
});
