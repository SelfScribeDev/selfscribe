// @vitest-environment happy-dom
// `split`: one whole in named shares, a bar and a legend; and the amount reading `budget` shares.

import { describe, expect, it } from "vitest";
import { createSplitClient, parseSplit, readAmount, sayLike, sayShare } from "../src/client/split.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createSplitClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const pay = "# Where the pay goes\nRent: £900\nFood: £320\n> Travel: £140 | season ticket\nBills: £180\nSavings: £400\nof £2,400";

describe("split", () => {
  it("reads amounts as people write them", () => {
    expect(readAmount("1,200")).toMatchObject({ value: 1200, kind: "" });
    expect(readAmount("£40k")).toMatchObject({ value: 40000, kind: "£", pre: "£", mult: "k" });
    expect(readAmount("-300")?.value).toBe(-300);
    expect(readAmount("35%")).toMatchObject({ value: 35, kind: "%" });
    expect(readAmount("150 ms")).toMatchObject({ value: 0.15, kind: "time", unit: "ms" });
    expect(readAmount("23kg")).toMatchObject({ value: 23, kind: "weight" });
    expect(readAmount("1 h 30 min")).toMatchObject({ value: 5400, kind: "time", unit: "h" });
    expect(readAmount("12k users")).toMatchObject({ value: 12000, kind: "users" });
    expect(readAmount("lots")).toBeNull();
    expect(sayLike(0.035, readAmount("200 ms") as never)).toBe("35 ms");
    expect(sayLike(2060, readAmount("£900") as never)).toBe("£2,060");
    expect(sayLike(12.5, readAmount("£3") as never)).toBe("£12.50");
    expect([sayShare(0.375), sayShare(0.0583), sayShare(0.0004)]).toEqual(["38%", "5.8%", "<0.1%"]);
  });

  it("works out each share of a stated whole and what is left", () => {
    const s = parseSplit(pay);
    expect(s.problems).toEqual([]);
    expect(s.title).toBe("Where the pay goes");
    expect(s.shares.map((x) => [x.name, x.said, x.value, x.lit])).toEqual([
      ["Rent", "£900", 900, false],
      ["Food", "£320", 320, false],
      ["Travel", "£140", 140, true],
      ["Bills", "£180", 180, false],
      ["Savings", "£400", 400, false],
    ]);
    expect(s.shares[2]?.note).toBe("season ticket");
    expect([s.total, s.stated, s.rest]).toEqual([2400, true, 460]);
  });

  it("takes a percentage as that much of the whole, with or without one stated", () => {
    const a = parseSplit("Sleep: 8 h\nWork: 7 h 30 min\nOther: 50%");
    // 15.5 hours are half the whole, so the whole is 31 hours.
    expect(a.total).toBe(31 * 3600);
    expect(a.shares[2]?.value).toBe(15.5 * 3600);
    const b = parseSplit("Protein: 30%\nCarbohydrate: 45%\nFat: 20%");
    expect([b.total, b.rest, b.stated]).toEqual([100, 5, true]);
    const c = parseSplit("Grants: 35%\nDonations: £13k\nof £40k");
    expect(c.shares.map((x) => x.value)).toEqual([14000, 13000]);
    expect(c.rest).toBe(13000);
  });

  it("says what it cannot use, and still draws the rest", () => {
    const s = parseSplit("  Rent :  £900  \nFood: 320 kg\nPets\nRefund: -40\nof lots\nof 2000\nof 3000");
    expect(s.shares.map((x) => x.name)).toEqual(["Rent"]);
    expect(s.problems.map((p) => p.line)).toEqual([3, 4, 5, 7, 2]);
    expect(s.problems.find((p) => p.line === 2)?.message).toBe('"320 kg" is not the same kind of amount as the others');
    expect(s.problems.find((p) => p.line === 3)?.message).toContain('("Pets" has no amount after a colon)');
    expect(s.problems.find((p) => p.line === 4)?.message).toContain("below nought");
    expect(s.problems.find((p) => p.line === 7)?.message).toContain("stated twice");
    const over = parseSplit("Rent: 900\nFood: 320\nof 1000");
    expect(over.problems[0]?.message).toBe("the shares add up to 1,220, more than the whole of 1,000");
    expect([over.total, over.rest]).toEqual([1220, 0]);
  });

  it("draws a bar a share, every share at least a sliver, and the rest as what is left", () => {
    const el = draw(pay);
    const segs = Array.from(el.querySelectorAll<HTMLElement>(".selfp-sp-seg"));
    expect(segs.map((s) => s.getAttribute("style")?.match(/flex:\s*([\d.]+)/)?.[1])).toEqual(["900", "320", "140", "180", "400", "460"]);
    expect(segs[5]?.classList.contains("is-rest")).toBe(true);
    expect(el.querySelectorAll(".selfp-sp-seg.is-lit")).toHaveLength(1);
    expect(el.querySelector(".selfp-sp-bar")?.getAttribute("aria-label")).toBe("Where the pay goes. Rent: £900, 38%; Food: £320, 13%; Travel: £140, 5.8%; Bills: £180, 7.5%; Savings: £400, 17%; left: £460, 19%");
  });

  it("lists each share with its amount as written and its share, then what is left and the whole", () => {
    const el = draw(pay);
    expect(texts(el, ".selfp-sp-name")).toEqual(["Rent", "Food", "Travelseason ticket", "Bills", "Savings", "left", "The whole"]);
    expect(texts(el, ".selfp-sp-said")).toEqual(["£900", "£320", "£140", "£180", "£400", "£460", "£2,400"]);
    expect(texts(el, ".selfp-sp-pct")).toEqual(["38%", "13%", "5.8%", "7.5%", "17%", "19%", "100%"]);
    expect(el.querySelector(".selfp-sp-item.is-lit")?.getAttribute("aria-label")).toBe("Travel: £140, 5.8%");
    const plain = draw("Coffee: 3\nTea: 1");
    expect(texts(plain, ".selfp-sp-name")).toEqual(["Coffee", "Tea", "Together"]);
  });

  it("leaves one amount, or plain text, alone", () => {
    expect(draw("Rent: 900").classList.contains("selfp-split")).toBe(false);
    expect(draw("A note about money.").textContent).toBe("A note about money.");
    expect(draw("Rent: 900\nof 2000").classList.contains("selfp-split")).toBe(true);
  });
});
