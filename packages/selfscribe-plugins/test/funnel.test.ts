// @vitest-environment happy-dom
// `funnel`: how many are left at each stage, and the share that went on.

import { describe, expect, it } from "vitest";
import { createFunnelClient, parseFunnel, sayShare } from "../src/client/funnel.js";

const shop = "# From visit to paying customer\nVisited the site: 12,000\nSigned up: 1,800\n> Started a trial: 950 | the week we changed the email\nPaid: 240";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createFunnelClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);
const widths = (el: Element) => Array.from(el.querySelectorAll<HTMLElement>(".selfp-fn-bar")).map((b) => parseFloat(b.style.width));

describe("funnel", () => {
  it("reads stages with their numbers, a lit stage with a note, and a title", () => {
    const f = parseFunnel(shop);
    expect(f.problems).toEqual([]);
    expect(f.title).toBe("From visit to paying customer");
    expect(f.stages.map((s) => [s.name, s.value, s.lit])).toEqual([
      ["Visited the site", 12000, false],
      ["Signed up", 1800, false],
      ["Started a trial", 950, true],
      ["Paid", 240, false],
    ]);
    expect(f.stages[2]?.note).toBe("the week we changed the email");
  });

  it("says shares the way a reader wants them", () => {
    expect(sayShare(0.15)).toBe("15%");
    expect(sayShare(0.5278)).toBe("53%");
    expect(sayShare(0.024)).toBe("2.4%");
    expect(sayShare(0.02)).toBe("2%");
    expect(sayShare(0.001)).toBe("0.1%");
    expect(sayShare(0.000123)).toBe("0.012%");
    expect(sayShare(0)).toBe("0%");
    expect(sayShare(1.25)).toBe("125%");
  });

  it("is forgiving: odd spacing, short numbers, bullets, and plain problems for what it cannot read", () => {
    const f = parseFunnel("  - Applied :2.4k\nInterviewed:   180\nan offer was made\nHired: a few\nLeft: -3\nStarted: 12");
    expect(f.stages.map((s) => [s.name, s.value])).toEqual([["Applied", 2400], ["Interviewed", 180], ["Started", 12]]);
    expect(f.problems.map((p) => p.message)).toEqual([
      'write a stage as  Stage: how many  ("an offer was made" has no number after a colon)',
      '"a few" is not a number: write it as 1,800 or 12k',
      'a stage cannot hold fewer than none ("-3")',
    ]);
    const el = draw("Applied: 2.4k\nInterviewed: 180\nnot a stage");
    expect(texts(el, ".selfp-fn-said")).toEqual(["2.4k", "180"]);
    expect(el.querySelector(".selfp-problem")?.textContent).toBe('Line 3: write a stage as  Stage: how many  ("not a stage" has no number after a colon).');
  });

  it("draws centred bars as wide as their share, words over them, and the share that went on between", () => {
    const el = draw(shop);
    expect(el.classList.contains("selfp-funnel")).toBe(true);
    expect(texts(el, ".selfp-fn-name")).toEqual(["Visited the site", "Signed up", "Started a trial", "Paid"]);
    expect(texts(el, ".selfp-fn-said")).toEqual(["12,000", "1,800", "950", "240"]);
    expect(widths(el)).toEqual([100, 15, 7.92, 2]);
    expect(texts(el, ".selfp-fn-rate")).toEqual(["15% went on", "53% went on", "25% went on"]);
    // From the third stage on, each says its share of the first.
    expect(texts(el, ".selfp-fn-all")).toEqual(["7.9% overall", "2% overall"]);
    // Bands and stages alternate, so each band sits between the two it joins.
    expect(Array.from(el.querySelector(".selfp-fn-list")?.children ?? []).map((c) => c.className.split(" ")[0])).toEqual(["selfp-fn-stage", "selfp-fn-step", "selfp-fn-stage", "selfp-fn-step", "selfp-fn-stage", "selfp-fn-step", "selfp-fn-stage"]);
    // The first band narrows from the full width to 15%.
    expect(el.querySelector(".selfp-fn-neck")?.getAttribute("style")).toContain("polygon(0% 0,100% 0,57.5% 100%,42.5% 100%)");
    expect(el.querySelectorAll(".selfp-fn-list.has-lit .selfp-fn-stage.is-lit")).toHaveLength(1);
    expect(el.querySelector(".selfp-fn-stage.is-lit .selfp-fn-note")?.textContent).toBe("the week we changed the email");
  });

  it("says each stage in words for a reader who cannot see the bars", () => {
    const el = draw(shop);
    const labels = Array.from(el.querySelectorAll(".selfp-fn-stage")).map((s) => s.getAttribute("aria-label"));
    expect(labels[0]).toBe("Visited the site: 12,000");
    expect(labels[1]).toBe("Signed up: 1,800, 15% of Visited the site");
    expect(labels[2]).toBe("Started a trial: 950, 53% of Signed up, 7.9% of Visited the site, the week we changed the email");
    expect(el.querySelector(".selfp-fn-list")?.getAttribute("aria-label")).toBe("From visit to paying customer");
    expect(el.querySelector(".selfp-fn-step")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws a stage larger than the one before as it is, and says so quietly", () => {
    const el = draw("Shortlisted: 40\nInvited back: 60\nHired: 3");
    expect(widths(el)).toEqual([66.67, 100, 5]);
    expect(el.querySelectorAll(".selfp-fn-step.is-more")).toHaveLength(1);
    expect(texts(el, ".selfp-fn-rate")).toEqual(["150%, more than the stage before", "5% went on"]);
  });

  it("keeps a tiny stage readable, handles none, and leaves plain text alone", () => {
    const el = draw("Screened: 100,000\nEnrolled: 100\nCompleted: 0\nCured: 0");
    expect(widths(el)).toEqual([100, 0.1, 0, 0]);
    // The words are never inside the bar, so a sliver still carries its full label.
    expect(el.querySelectorAll(".selfp-fn-stage")[2]?.querySelector(".selfp-fn-words")?.textContent).toBe("Completed00% overall");
    expect(el.querySelectorAll(".selfp-fn-stage")[1]?.getAttribute("aria-label")).toBe("Enrolled: 100, 0.1% of Screened");
    expect(texts(el, ".selfp-fn-rate")).toEqual(["0.1% went on", "0% went on", "none came in"]);
    expect(draw("One stage: 5").querySelectorAll(".selfp-fn-stage")).toHaveLength(1);
    const plain = draw("A list of things\nwith no numbers");
    expect(plain.classList.contains("selfp-funnel")).toBe(false);
    expect(plain.textContent).toBe("A list of things\nwith no numbers");
  });
});
