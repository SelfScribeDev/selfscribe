// @vitest-environment happy-dom
// `pricing`: plans side by side as cards, the recommended one raised.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createPricingClient, parsePricing, readCell, splitPrice } from "../src/client/pricing.js";

const plans = "# Plans for Harbour Books\n| Starter | *Team | Company\nPrice: Free | £8 a user a month | Talk to us\nFor: one person | a team of up to 50 | everyone\nProjects: 3 | unlimited | unlimited\nStorage: 1 GB | 50 GB | as much as you need\nSingle sign-on: no | no | yes\nPriority support: no | yes | yes\n=> Every plan starts with a month free.";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createPricingClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("pricing: reading", () => {
  it("reads the plans, the one recommended, the price and for rows, and the features", () => {
    const p = parsePricing(plans);
    expect(p.problems).toEqual([]);
    expect(p.title).toBe("Plans for Harbour Books");
    expect([p.plans, p.pick, p.label]).toEqual([["Starter", "Team", "Company"], 1, "Recommended"]);
    expect(p.prices).toEqual(["Free", "£8 a user a month", "Talk to us"]);
    expect(p.fors).toEqual(["one person", "a team of up to 50", "everyone"]);
    expect(p.rows.map((r) => r.feature)).toEqual(["Projects", "Storage", "Single sign-on", "Priority support"]);
    expect(p.rows[2]?.cells.map((c) => c.mark)).toEqual(["no", "no", "yes"]);
    expect(p.rows[1]?.cells[2]).toEqual({ text: "as much as you need", mark: null });
    expect(p.note).toBe("Every plan starts with a month free.");
  });

  it("splits a price into the amount to draw large and the words to draw small", () => {
    expect(splitPrice("£8 a user a month")).toEqual({ lead: "", amount: "£8", rest: "a user a month" });
    expect(splitPrice("from £9,500")).toEqual({ lead: "from", amount: "£9,500", rest: "" });
    expect(splitPrice("$12.50/seat/month")).toEqual({ lead: "", amount: "$12.50", rest: "/seat/month" });
    expect(splitPrice("€1.2k, billed yearly")).toEqual({ lead: "", amount: "€1.2k", rest: ", billed yearly" });
    expect(splitPrice("Free")).toEqual({ lead: "", amount: "", rest: "Free" });
    expect(splitPrice("Talk to us")).toEqual({ lead: "", amount: "", rest: "Talk to us" });
    expect([readCell("Yes"), readCell("-"), readCell("✓"), readCell("2 a month")].map((c) => c.mark)).toEqual(["yes", "no", "yes", null]);
  });

  it("names a row with too many or too few cells, keeps it, and takes a header with no leading bar and a label", () => {
    const p = parsePricing("Price: £5\nBasic | *Plus\nlabel: Most popular\nStorage: 1 GB\nSeats: 1 | 5 | 10\nno colon here\n> Support: email | phone");
    expect(p.problems.map((x) => [x.line, x.message])).toEqual([
      [1, "name the plans first, each after a bar:  | Starter | *Team | Company"],
      [4, '"Storage" has 1 value for 2 plans: give one for each plan, in order'],
      [5, '"Seats" has 3 values for 2 plans: give one for each plan, in order'],
      [6, 'write a row as  Feature: Starter\'s | Team\'s | Company\'s  ("no colon here" has no colon)'],
    ]);
    expect([p.plans, p.pick, p.label]).toEqual([["Basic", "Plus"], 1, "Most popular"]);
    expect(p.rows.map((r) => [r.feature, r.cells.map((c) => c.text), r.lit])).toEqual([
      ["Storage", ["1 GB", ""], false],
      ["Seats", ["1", "5"], false],
      ["Support", ["email", "phone"], true],
    ]);
  });
});

describe("pricing: drawing", () => {
  it("draws a card a plan with its name, for line, price and features, the recommended one marked", () => {
    const el = draw(plans);
    expect(el.classList.contains("selfp-pricing")).toBe(true);
    const cards = Array.from(el.querySelectorAll(".selfp-pp-plan"));
    expect(cards).toHaveLength(3);
    expect(texts(el, ".selfp-pp-name")).toEqual(["Starter", "Team", "Company"]);
    expect(texts(el, ".selfp-pp-for")).toEqual(["one person", "a team of up to 50", "everyone"]);
    expect(cards[1]?.classList.contains("is-pick")).toBe(true);
    expect(cards[1]?.querySelector(".selfp-pp-ribbon")?.textContent).toBe("Recommended");
    expect(el.querySelectorAll(".selfp-pp-ribbon")).toHaveLength(1);
    expect(cards[1]?.getAttribute("aria-label")).toBe("Team, recommended, £8 a user a month, for a team of up to 50");
    expect(texts(cards[1] as Element, ".selfp-pp-price span")).toEqual(["£8", " a user a month"]);
    expect(cards[1]?.querySelector(".selfp-pp-amount")?.textContent).toBe("£8");
    expect(cards[2]?.querySelector(".selfp-pp-amount.is-words")?.textContent).toBe("Talk to us");
    expect(cards[0]?.querySelector(".selfp-pp-amount.is-words")).toBeNull();
    expect((el.querySelector(".selfp-pp-grid") as HTMLElement).style.getPropertyValue("--pp-rows")).toBe("7");
  });

  it("draws yes as a tick and no as a dash, with the feature's name beside the value", () => {
    const el = draw(plans);
    const team = el.querySelectorAll(".selfp-pp-plan")[1] as Element;
    const rows = Array.from(team.querySelectorAll("li"));
    expect(rows.map((r) => r.textContent)).toEqual(["Projectsunlimited", "Storage50 GB", "Single sign-on", "Priority support"]);
    expect(rows[2]?.classList.contains("is-no")).toBe(true);
    expect(rows[2]?.querySelector(".selfp-pp-mark")?.getAttribute("aria-label")).toBe("not included");
    expect(rows[3]?.querySelector(".selfp-pp-mark")?.getAttribute("aria-label")).toBe("included");
    expect(el.querySelector(".selfp-pp-note")?.textContent).toBe("Every plan starts with a month free.");
  });

  it("shows no price for a plan without one, and no ribbon when none is recommended", () => {
    const el = draw("| Bronze | Silver\nPrice: £5 a month\nSeats: 1 | 5");
    expect(el.querySelectorAll(".selfp-pp-price")[1]?.textContent).toBe("");
    expect(el.querySelector(".selfp-pp-ribbon")).toBeNull();
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 2: "Price" has 1 value for 2 plans: give one for each plan, in order.');
  });

  it("leaves text that is not a price list alone, and reads every example in the catalogue without a problem", () => {
    for (const text of ["Bread: £2\nMilk: £1", "| Starter | Team"]) {
      const plain = draw(text);
      expect(plain.classList.contains("selfp-pricing")).toBe(false);
      expect(plain.textContent).toBe(text);
    }
    const meta = JSON.parse(readFileSync("blocks-meta/pricing.json", "utf8")) as { examples: { body: string }[] };
    expect(meta.examples.length).toBeGreaterThanOrEqual(2);
    for (const e of meta.examples) {
      const p = parsePricing(e.body);
      expect(p.problems).toEqual([]);
      expect(p.plans.length).toBeGreaterThan(1);
      expect(p.pick).toBeGreaterThanOrEqual(0);
    }
  });
});
