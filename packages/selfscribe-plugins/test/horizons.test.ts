// @vitest-environment happy-dom
// `horizons`: a roadmap in columns, with a card for each piece of work.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHorizonsClient, parseHorizons } from "../src/client/horizons.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createHorizonsClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const heads = (src: string) => parseHorizons(src).columns.map((c) => [c.name, c.cards.length]);

const product = "# Where the product is going\nNow\nFaster search | Ana\n[x] New sign-up flow\n> [>] Invoices in the app\nNext\nOffline mode | needs the sync work first\nTeam accounts\nLater\nA phone app";

describe("horizons", () => {
  it("reads the columns, the cards, their notes, marks and the lit one", () => {
    const hz = parseHorizons(product);
    expect(hz.problems).toEqual([]);
    expect(hz.title).toBe("Where the product is going");
    expect(heads(product)).toEqual([["Now", 3], ["Next", 2], ["Later", 1]]);
    const now = hz.columns[0]?.cards ?? [];
    expect(now.map((c) => [c.name, c.note, c.mark, c.lit])).toEqual([
      ["Faster search", "Ana", "todo", false],
      ["New sign-up flow", "", "done", false],
      ["Invoices in the app", "", "now", true],
    ]);
    expect(hz.sure).toBe(true);
  });

  it("knows a heading by its colon, by the words roadmaps use, or by the cards indented under it", () => {
    expect(heads("Foundations:\nA\nB\nGrowth:\nC")).toEqual([["Foundations", 2], ["Growth", 1]]);
    expect(heads("Q1 2027\nA\nQ2\nB\nH2\nC\n2028\nD\nPhase 3: Build\nE\nSpring\nF\nv2.1\nG")).toEqual([["Q1 2027", 1], ["Q2", 1], ["H2", 1], ["2028", 1], ["Phase 3: Build", 1], ["Spring", 1], ["v2.1", 1]]);
    expect(heads("Foundations\n  Hire a lead\n  Videos\nGrowth\n  Release notes\n  Step up sales")).toEqual([["Foundations", 2], ["Growth", 2]]);
    // Words that only start like a heading stay cards.
    expect(heads("Now\nVideos\nRelease notes\nPhases of the moon")).toEqual([["Now", 3]]);
  });

  it("takes marks in any order with the light, and odd spacing round the bars", () => {
    const cards = parseHorizons("Now\n[x] > Done and lit\n[ ] Still to do|  Ben \n[]Bare\n[X]Shouted").columns[0]?.cards ?? [];
    expect(cards.map((c) => [c.name, c.note, c.mark, c.lit])).toEqual([
      ["Done and lit", "", "done", true],
      ["Still to do", "Ben", "todo", false],
      ["Bare", "", "todo", false],
      ["Shouted", "", "done", false],
    ]);
  });

  it("sets cards in lanes by theme, with marks after the theme, and names a card with no theme", () => {
    const hz = parseHorizons("lanes\nNow:\nSearch: [x] faster results\nBilling: invoices | Ana\nNext:\nSearch: filters\nA loose card");
    expect(hz.lanes).toBe(true);
    expect(hz.themes).toEqual(["Search", "Billing", ""]);
    expect(hz.columns[0]?.cards.map((c) => [c.theme, c.name, c.mark, c.note])).toEqual([["Search", "faster results", "done", ""], ["Billing", "invoices", "todo", "Ana"]]);
    expect(hz.problems).toEqual([{ line: 7, message: 'in lanes, write each card as  Theme: name  ("A loose card" has no theme, so it is set under Other)' }]);
  });

  it("draws columns with a ruled heading, a count, and cards that say their state", () => {
    const el = draw(product);
    expect(el.classList.contains("selfp-horizons")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Where the product is going");
    const board = el.querySelector(".selfp-hz-board") as HTMLElement;
    expect(board.getAttribute("style")).toBe("--hz-n:3");
    expect(board.classList.contains("is-many")).toBe(false);
    expect(texts(el, ".selfp-hz-title")).toEqual(["Now", "Next", "Later"]);
    expect(texts(el, ".selfp-hz-count")).toEqual(["3", "2", "1"]);
    expect(Array.from(el.querySelectorAll(".selfp-hz-col")).map((c) => c.getAttribute("style"))).toEqual(["--hz-c:#2f6fde", "--hz-c:#1f9d6b", "--hz-c:#d9822b"]);
    expect(el.querySelector(".selfp-hz-cards")?.getAttribute("aria-label")).toBe("Now: 3 items");
    const cards = Array.from(el.querySelectorAll(".selfp-hz-card"));
    expect(cards.map((c) => c.getAttribute("aria-label"))).toEqual(["Faster search, Ana", "New sign-up flow, done", "Invoices in the app, under way", "Offline mode, needs the sync work first", "Team accounts", "A phone app"]);
    expect(cards[2]?.className).toBe("selfp-hz-card is-now is-lit");
    expect(el.querySelectorAll(".selfp-hz-mark")).toHaveLength(2);
    expect(texts(el, ".selfp-hz-note")).toEqual(["Ana", "needs the sync work first"]);
  });

  it("scrolls more than five columns sideways, and says when a column is empty", () => {
    const el = draw("Jan\nA\nFeb\nB\nMar\nApr\nC\nMay\nD\nJune\nE");
    expect(el.querySelector(".selfp-hz-board")?.classList.contains("is-many")).toBe(true);
    expect(el.querySelector(".selfp-hz-wrap")?.getAttribute("tabindex")).toBe("0");
    expect(texts(el, ".selfp-hz-none")).toEqual(["nothing yet"]);
  });

  it("draws lanes as a grid of themes against columns", () => {
    const el = draw("lanes\nNow:\nSearch: faster\nBilling: invoices\nNext:\nSearch: filters");
    expect(texts(el, ".selfp-hz-theme")).toEqual(["Search", "Billing"]);
    const cells = Array.from(el.querySelectorAll(".selfp-hz-lanes > .selfp-hz-cards"));
    expect(cells.map((c) => c.getAttribute("aria-label"))).toEqual(["Search, Now: 1 item", "Search, Next: 1 item", "Billing, Now: 1 item", "Billing, Next: 0 items"]);
    expect(cells.map((c) => c.textContent)).toEqual(["faster", "filters", "invoices", ""]);
  });

  it("leaves a plain list alone, and names a card before any heading", () => {
    const plain = draw("Milk\nEggs\nBread");
    expect(plain.classList.contains("selfp-horizons")).toBe(false);
    expect(plain.textContent).toBe("Milk\nEggs\nBread");
    const hz = parseHorizons("[x] Shipped | Ana\nNow\nSearch");
    expect(hz.problems[0]?.message).toBe('start with a heading for the first column, such as  Now  or  Q1:  ("[x] Shipped | Ana" is a card)');
    expect(draw("[x] Shipped | Ana\nNow\nSearch\nGone too").querySelector(".selfp-problem")?.textContent).toMatch(/^Line 1: start with a heading/);
  });

  it("reads every example in the catalogue without a problem", () => {
    const meta = JSON.parse(readFileSync("blocks-meta/horizons.json", "utf8")) as { examples: { body: string }[] };
    for (const e of meta.examples) expect(parseHorizons(e.body).problems).toEqual([]);
    expect(meta.examples.map((e) => heads(e.body))).toEqual([
      [["Now", 3], ["Next", 2], ["Later", 2]],
      [["Q1 2027", 2], ["Q2 2027", 1], ["Q3 2027", 1], ["Q4 2027", 1]],
      [["Now", 2], ["Next", 3], ["Later", 1]],
    ]);
  });
});
