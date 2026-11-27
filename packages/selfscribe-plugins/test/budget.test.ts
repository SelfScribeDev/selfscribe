// @vitest-environment happy-dom
// `budget`: parts laid end to end against a limit, with what is left or over.

import { describe, expect, it } from "vitest";
import { createBudgetClient, parseBudget } from "../src/client/budget.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createBudgetClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const left = (el: Element | null) => parseFloat((el as HTMLElement | null)?.style.left ?? "NaN");

const page = "# Loading the page on a phone\nlimit: 1 s\nDNS lookup: 60 ms\nConnect and TLS: 180 ms\n> Server: 320 ms\nDownload: 240 ms\nRender: 150 ms";
const bag = "# Hold luggage\nof 23 kg\nClothes: 9 kg\nShoes: 2.4 kg\nBooks: 6 lb | for the course\nPresents: 8 kg";

describe("budget", () => {
  it("reads the limit and the parts in units of one kind, and what is left", () => {
    const b = parseBudget(page);
    expect(b.problems).toEqual([]);
    expect(b.title).toBe("Loading the page on a phone");
    expect(b.limit).toBe(1);
    expect(b.parts.map((p) => [p.name, p.said, p.lit])).toEqual([
      ["DNS lookup", "60 ms", false],
      ["Connect and TLS", "180 ms", false],
      ["Server", "320 ms", true],
      ["Download", "240 ms", false],
      ["Render", "150 ms", false],
    ]);
    expect(b.used).toBeCloseTo(0.95, 9);
    expect(b.left).toBeCloseTo(0.05, 9);
    expect(b.over).toBe(0);
  });

  it("counts what goes past the limit as over, in mixed units", () => {
    const b = parseBudget(bag);
    expect(b.limit).toBe(23);
    // Six pounds are 2.72 kg: 22.12 kg in all, under the limit.
    expect(b.used).toBeCloseTo(22.12, 2);
    const heavy = parseBudget("of 23 kg\nClothes: 12 kg\nBooks: 14 kg");
    expect([heavy.used, heavy.left, heavy.over]).toEqual([26, 0, 3]);
    // Decimals that add up to the limit are on it, not a hair over.
    expect(parseBudget("limit: 0.3\na: 0.1\nb: 0.2").over).toBe(0);
  });

  it("takes a bare limit in the parts' unit and a percentage as a share of the limit", () => {
    const b = parseBudget("limit: 2000\nBreakfast: 450 kcal\nLunch: 30%\nDinner: 700 kcal");
    expect(b.limit).toBe(2000);
    expect(b.parts.map((p) => p.value)).toEqual([450, 600, 700]);
    expect(b.left).toBe(250);
  });

  it("says what it cannot use, and still draws the rest", () => {
    const b = parseBudget("  Limit :  200 ms  \nDNS: 20 ms\nServer: 2 MB\nRender\nWait: -5 ms\nlimit: 300 ms\nmax: soon");
    expect(b.limit).toBe(0.2);
    expect(b.parts.map((p) => p.name)).toEqual(["DNS"]);
    expect(b.problems.map((p) => p.line).sort()).toEqual([3, 4, 5, 6, 7]);
    expect(b.problems.find((p) => p.line === 3)?.message).toBe('"2 MB" is not the same kind of amount as the others');
    expect(b.problems.find((p) => p.line === 6)?.message).toContain("given twice");
    expect(b.problems.find((p) => p.line === 7)?.message).toContain('("soon" is not one)');
    const none = parseBudget("A: 3\nB: 30%");
    expect(none.problems.map((p) => p.message)).toEqual(["there is no limit: write one first, as  limit: 200 ms", '"30%" is a share of the limit, and there is no limit: write one first, as  limit: 200 ms']);
  });

  it("draws the parts end to end, what is left, and the limit at the end of the track", () => {
    const el = draw(page);
    const segs = Array.from(el.querySelectorAll<HTMLElement>(".selfp-bu-seg"));
    expect(segs.map((s) => s.getAttribute("style")?.match(/flex:\s*([\d.]+)/)?.[1])).toEqual(["0.06", "0.18", "0.32", "0.24", "0.15", "0.05"]);
    expect(segs[5]?.classList.contains("is-left")).toBe(true);
    expect(el.querySelector(".selfp-bu-limit")?.textContent).toBe("limit 1 s");
    expect(left(el.querySelector(".selfp-bu-mark"))).toBe(100);
    expect(texts(el, ".selfp-bu-foot span")).toEqual(["950 ms of 1 s", "50 ms left"]);
    expect(el.querySelector(".selfp-bu-over")).toBeNull();
    expect(el.querySelector(".selfp-bu-track")?.getAttribute("aria-label")).toBe("Loading the page on a phone: 950 ms of a limit of 1 s, 50 ms left. DNS lookup 60 ms; Connect and TLS 180 ms; Server 320 ms; Download 240 ms; Render 150 ms");
  });

  it("marks the limit inside the track when the parts go past it, and says by how much", () => {
    const el = draw("# Hold luggage\nof 23 kg\nClothes: 12 kg\nBooks: 14 kg");
    expect(el.querySelector(".selfp-bu-box.is-over")).not.toBeNull();
    expect(left(el.querySelector(".selfp-bu-mark"))).toBeCloseTo((23 / 26) * 100, 2);
    expect(left(el.querySelector(".selfp-bu-over"))).toBeCloseTo((23 / 26) * 100, 2);
    expect(el.querySelector(".selfp-bu-seg.is-left")).toBeNull();
    expect(texts(el, ".selfp-bu-foot span")).toEqual(["26 kg of 23 kg", "over by 3 kg"]);
    expect(texts(el, ".selfp-bu-pct")).toEqual(["52%", "61%", "113%"]);
  });

  it("lists each part with its amount as written and its share of the limit", () => {
    const el = draw(bag);
    expect(texts(el, ".selfp-bu-name")).toEqual(["Clothes", "Shoes", "Booksfor the course", "Presents", "Together"]);
    expect(texts(el, ".selfp-bu-said")).toEqual(["9 kg", "2.4 kg", "6 lb", "8 kg", "22.12 kg"]);
    expect(el.querySelector(".selfp-bu-item")?.getAttribute("aria-label")).toBe("Clothes: 9 kg, 39% of the limit");
  });

  it("leaves text with nothing to count alone", () => {
    expect(draw("limit: 200 ms").classList.contains("selfp-budget")).toBe(false);
    expect(draw("Some words about money.").textContent).toBe("Some words about money.");
  });
});
