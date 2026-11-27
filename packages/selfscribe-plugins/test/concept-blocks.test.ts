// @vitest-environment happy-dom
// The small blocks for big ideas: `layers`, `nest`, `scale` and `versus`.

import { describe, expect, it } from "vitest";
import type { ClientPlugin } from "selfscribe/client";
import { createLayersClient, parseLayers } from "../src/client/layers.js";
import { countNest, createNestClient, parseNest } from "../src/client/nest.js";
import { createScaleClient, parseScale, placeOn, sayAmount } from "../src/client/scale.js";
import { createVersusClient, parseCell, parseVersus } from "../src/client/versus.js";

const draw = (client: ClientPlugin, text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void client.hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("layers", () => {
  const net = "# How a page reaches you\nApplication | HTTP, DNS, TLS | what programs say\nTransport | TCP, UDP\n> Internet | IP | finding the machine\nLink";

  it("reads a name, the things in it and a note, a lit layer and a title", () => {
    const l = parseLayers(net);
    expect(l.title).toBe("How a page reaches you");
    expect(l.pyramid).toBe(false);
    expect(l.rows.map((r) => [r.name, r.items, r.note, r.lit])).toEqual([
      ["Application", ["HTTP", "DNS", "TLS"], "what programs say", false],
      ["Transport", ["TCP", "UDP"], "", false],
      ["Internet", ["IP"], "finding the machine", true],
      ["Link", [], "", false],
    ]);
  });

  it("draws a band a layer, each with its tags, and every band has the three columns", () => {
    const el = draw(createLayersClient(), net);
    expect(texts(el, ".selfp-ly-name")).toEqual(["Application", "Transport", "Internet", "Link"]);
    expect(texts(el, ".selfp-ly-band:first-child .selfp-ly-item")).toEqual(["HTTP", "DNS", "TLS"]);
    expect(Array.from(el.querySelectorAll(".selfp-ly-band")).every((b) => b.children.length === 3)).toBe(true);
    expect(el.querySelectorAll(".selfp-ly-band.is-lit")).toHaveLength(1);
    expect(el.querySelector(".selfp-ly-band")?.getAttribute("aria-label")).toBe("Application: HTTP, DNS, TLS: what programs say");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("How a page reaches you");
  });

  it("narrows a pyramid to its top in even steps", () => {
    const el = draw(createLayersClient(), "pyramid\nBy hand\nEnd to end\nUnit | everything");
    expect(el.querySelector(".selfp-ly-box.is-pyramid")).not.toBeNull();
    expect(Array.from(el.querySelectorAll<HTMLElement>(".selfp-ly-band")).map((b) => b.style.getPropertyValue("--ly-w"))).toEqual(["46%", "73%", "100%"]);
    expect(draw(createLayersClient(), "\n").classList.contains("selfp-layers")).toBe(false);
  });
});

describe("nest", () => {
  const where = "Your laptop\n  Browser\n    Tab | your page\n    Extension\n  Editor\nThe data centre\n    App servers | three\n  Database";

  it("puts each line inside the nearest line above that is indented less", () => {
    const n = parseNest(where);
    expect(n.roots.map((r) => r.name)).toEqual(["Your laptop", "The data centre"]);
    expect(n.roots[0]?.kids.map((k) => [k.name, k.kids.map((x) => x.name)])).toEqual([["Browser", ["Tab", "Extension"]], ["Editor", []]]);
    expect(n.roots[0]?.kids[0]?.kids[0]?.note).toBe("your page");
    // Indented further than its sibling, a line is still inside the same box.
    expect(n.roots[1]?.kids.map((k) => k.name)).toEqual(["App servers", "Database"]);
    expect(countNest(n.roots[0] as never)).toBe(4);
  });

  it("draws a box for what holds others and a tile for what does not", () => {
    const el = draw(createNestClient(), `# Where it runs\n${where}`);
    expect(el.querySelectorAll(".selfp-ns-root > .selfp-ns-box")).toHaveLength(2);
    expect(texts(el, ".selfp-ns-leaf > .selfp-ns-name")).toEqual(["Tab", "Extension", "Editor", "App servers", "Database"]);
    const browser = el.querySelector('.selfp-ns-box[data-depth="1"]') as Element;
    expect(browser.querySelector(".selfp-ns-head")?.textContent).toBe("Browser");
    expect(browser.getAttribute("aria-label")).toBe("Browser, holding 2");
    expect(el.querySelector(".selfp-ns-leaf")?.getAttribute("aria-label")).toBe("Tab, your page");
    // Each outermost box has a colour of its own.
    const tones = Array.from(el.querySelectorAll<HTMLElement>(".selfp-ns-root > *")).map((b) => b.style.getPropertyValue("--ns-c"));
    expect(new Set(tones).size).toBe(2);
  });
});

describe("scale", () => {
  const times = "# How long\nRead from memory: 100 ns\nRead from an SSD: 150 us\n> A disk seek: 10 ms\nA person noticing: 0.2 s";

  it("brings units of one kind to one measure, and goes by tens when the spread is wide", () => {
    const s = parseScale(times);
    expect(s.problems).toEqual([]);
    expect(s.kind).toBe("time");
    expect(s.log).toBe(true);
    expect(s.rows.map((r) => r.value)).toEqual([1e-7, 1.5e-4, 0.01, 0.2]);
    expect(s.rows.map((r) => r.lit)).toEqual([false, false, true, false]);
    // Seven decades: a tick every thousandfold, on the units people say.
    expect(s.ticks.map((t) => sayAmount(t, s.kind))).toEqual(["1 ns", "1 µs", "1 ms", "1 s"]);
    expect(placeOn(s, 1e-9)).toBe(0);
    expect(placeOn(s, 1)).toBe(1);
    expect(placeOn(s, 1e-6)).toBeCloseTo(1 / 3, 5);
  });

  it("keeps a plain line for amounts that are close, from nought, with round steps", () => {
    const s = parseScale("January: 12k\nFebruary: 15k\n> April: 31k visitors");
    // The third has a unit the others have not.
    expect(s.problems.map((p) => p.line)).toEqual([3]);
    const t = parseScale("January: 12k\nFebruary: 15k\nApril: 31k");
    expect(t.log).toBe(false);
    expect([t.lo, t.hi]).toEqual([0, 40000]);
    expect(t.ticks.map((v) => sayAmount(v, t.kind))).toEqual(["0", "10k", "20k", "30k", "40k"]);
    expect(parseScale("a: 1\nb: 5000\nlinear").log).toBe(false);
    expect(parseScale("a: 2\nb: 9\nlog").log).toBe(true);
    expect(sayAmount(2500000000, "size")).toBe("2.5 GB");
    expect(sayAmount(1200000, "£")).toBe("£1.2M");
    expect(sayAmount(90, "time")).toBe("1.5 min");
  });

  it("draws a row an amount with a dot where it falls, and says what it could not read", () => {
    const el = draw(createScaleClient(), `${times}\nno amount here`);
    expect(texts(el, ".selfp-sc-name")).toEqual(["Read from memory", "Read from an SSD", "A disk seek", "A person noticing"]);
    expect(texts(el, ".selfp-sc-said")).toEqual(["100 ns", "150 us", "10 ms", "0.2 s"]);
    const dots = Array.from(el.querySelectorAll<HTMLElement>(".selfp-sc-dot")).map((d) => parseFloat(d.style.left));
    expect(dots).toEqual([...dots].sort((a, b) => a - b));
    expect(dots[0]).toBeCloseTo(22.22, 1);
    expect(texts(el, ".selfp-sc-tick")).toEqual(["1 ns", "1 µs", "1 ms", "1 s"]);
    expect(el.querySelectorAll(".selfp-sc-row.is-lit")).toHaveLength(1);
    expect(el.querySelector(".selfp-sc-foot")?.textContent).toContain("1000 times");
    expect(el.querySelector(".selfp-problem")?.textContent).toContain("Line 6");
    // One amount is nothing to compare.
    expect(draw(createScaleClient(), "Only: 5 ms").classList.contains("selfp-scale")).toBe(false);
  });
});

describe("versus", () => {
  const data = "| A server | *One file | Plain files\nSetup: - a server to run | + nothing | + nothing\nMany writers: yes | ~ one at a time | no\nBackups: a dump | copy the file\n=> One file: one writer, and a backup is a copy.";

  it("reads the choices, the one chosen, each point's answers and the verdict", () => {
    const v = parseVersus(data);
    expect(v.problems).toEqual([]);
    expect(v.options).toEqual(["A server", "One file", "Plain files"]);
    expect(v.chosen).toBe(1);
    expect(v.rows.map((r) => r.point)).toEqual(["Setup", "Many writers", "Backups"]);
    expect(v.rows[1]?.cells).toEqual([{ text: "yes", mark: "good" }, { text: "one at a time", mark: "mixed" }, { text: "no", mark: "bad" }]);
    // A point with fewer answers than choices leaves the rest empty.
    expect(v.rows[2]?.cells.map((c) => c.text)).toEqual(["a dump", "copy the file", ""]);
    expect(v.verdict).toBe("One file: one writer, and a backup is a copy.");
    expect(parseCell("- slow")).toEqual({ text: "slow", mark: "bad" });
    expect(parseCell("-5 degrees")).toEqual({ text: "-5 degrees", mark: null });
    expect(parseVersus("Setup: a | b").problems[0]?.message).toContain("name the choices first");
    expect(parseVersus("| A | B\nSetup: a | b | c").problems[0]?.message).toContain("3 answers for 2 choices");
  });

  it("draws a table with the chosen column marked, signs for strengths and weaknesses, and the verdict", () => {
    const el = draw(createVersusClient(), data);
    expect(texts(el, "thead th")).toEqual(["A server", "One filechosen", "Plain files"]);
    expect(texts(el, "tbody th")).toEqual(["Setup", "Many writers", "Backups"]);
    expect(el.querySelectorAll("tbody td.is-chosen")).toHaveLength(3);
    expect(el.querySelectorAll("td.is-good")).toHaveLength(3);
    expect(el.querySelectorAll("td.is-bad")).toHaveLength(2);
    expect(el.querySelector("td.is-mixed .selfp-vs-mark")?.getAttribute("aria-label")).toBe("in between");
    expect(el.querySelector("td.is-bad")?.textContent).toBe("a server to run");
    expect(el.querySelector(".selfp-vs-verdict b")?.textContent).toBe("One file");
    // Text with no choices named is left as it was.
    expect(draw(createVersusClient(), "just: a line").classList.contains("selfp-versus")).toBe(false);
  });
});
