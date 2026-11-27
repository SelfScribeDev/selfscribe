// @vitest-environment happy-dom
// `facts`: a panel of key facts, labels beside values, in groups.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createFactsClient, parseFacts } from "../src/client/facts.js";

const bridge = "# Harbour footbridge\nClient: Harbour Trust\nLocation: Old Quay, Port Maren\n> Value: £1.8M\nStart: March 2026\nFinish: November 2026 | weather permitting\nTeam\nEngineer: Okafor & Lind\nContractor: Bexley Civil";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createFactsClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

describe("facts: reading", () => {
  it("reads labels, values, notes, the lit fact and the groups", () => {
    const f = parseFacts(bridge);
    expect(f.problems).toEqual([]);
    expect([f.title, f.across, f.aside]).toEqual(["Harbour footbridge", false, false]);
    expect(f.groups.map((g) => [g.heading, g.facts.map((x) => x.label)])).toEqual([
      ["", ["Client", "Location", "Value", "Start", "Finish"]],
      ["Team", ["Engineer", "Contractor"]],
    ]);
    const [first] = f.groups;
    expect(first?.facts[4]).toMatchObject({ value: "November 2026", note: "weather permitting", lit: false });
    expect(first?.facts[2]).toMatchObject({ label: "Value", value: "£1.8M", lit: true });
  });

  it("keeps times and web addresses whole, and takes a label with a colon and nothing after as a heading", () => {
    const f = parseFacts("Opens: 10:30\nWeb: https://harbour.org/bridge\nEmail:info@harbour.org\nContacts:\nPress: Ann Lee | mornings | not Fridays");
    expect(f.groups.map((g) => [g.heading, g.facts.map((x) => [x.label, x.value, x.note])])).toEqual([
      ["", [["Opens", "10:30", ""], ["Web", "https://harbour.org/bridge", ""], ["Email", "info@harbour.org", ""]]],
      ["Contacts", [["Press", "Ann Lee", "mornings, not Fridays"]]],
    ]);
  });

  it("reads the across and aside lines, and says what a heading with nothing under it or a fact with no label needs", () => {
    const f = parseFacts("aside\nACROSS\nClient: Harbour Trust\n: £2M\nBudget 1.8M");
    expect([f.across, f.aside]).toEqual([true, true]);
    expect(f.problems).toEqual([
      { line: 4, message: 'write a fact as  Label: value  (": £2M" has no label)' },
      { line: 5, message: '"Budget 1.8M" has no facts under it: write each as  Label: value, or put a colon after a label' },
    ]);
    expect(f.groups).toHaveLength(1);
  });
});

describe("facts: drawing", () => {
  it("draws a panel with the title as its head and the facts as a list of terms, groups under their headings", () => {
    const el = draw(bridge);
    expect(el.classList.contains("selfp-facts")).toBe(true);
    const panel = el.querySelector(".selfp-kf-panel");
    expect(panel?.getAttribute("role")).toBe("group");
    expect(panel?.getAttribute("aria-label")).toBe("Harbour footbridge");
    expect(el.querySelector(".selfp-kf-panel > .selfp-kf-head")?.textContent).toBe("Harbour footbridge");
    expect(texts(el, "dt")).toEqual(["Client", "Location", "Value", "Start", "Finish", "Engineer", "Contractor"]);
    expect(texts(el, ".selfp-kf-value").slice(0, 3)).toEqual(["Harbour Trust", "Old Quay, Port Maren", "£1.8M"]);
    expect(texts(el, ".selfp-kf-note")).toEqual(["weather permitting"]);
    expect(texts(el, ".selfp-kf-gh")).toEqual(["Team"]);
    expect(el.querySelectorAll(".selfp-kf-group")).toHaveLength(2);
    expect(el.querySelectorAll("dl")[1]?.getAttribute("aria-label")).toBe("Team");
    expect(texts(el, ".selfp-kf-fact.is-lit dt")).toEqual(["Value"]);
  });

  it("draws addresses and emails as plain text, never as links", () => {
    const el = draw("Web: https://harbour.org\nEmail: info@harbour.org");
    expect(el.querySelector("a")).toBeNull();
    expect(texts(el, ".selfp-kf-value")).toEqual(["https://harbour.org", "info@harbour.org"]);
    expect(el.querySelector(".selfp-kf-head")).toBeNull();
    expect(el.querySelector(".selfp-kf-panel")?.getAttribute("aria-label")).toBe("Key facts");
  });

  it("marks the across strip and the aside panel, and takes the aside mark off when the line goes", () => {
    const el = draw(`aside\nacross\n${bridge}`);
    expect(el.classList.contains("selfp-kf-aside")).toBe(true);
    expect(el.querySelector(".selfp-kf-panel.is-across")).not.toBeNull();
    el.textContent = bridge;
    void createFactsClient().hydrate(el, {} as never);
    expect(el.classList.contains("selfp-kf-aside")).toBe(false);
    expect(el.querySelector(".selfp-kf-panel.is-across")).toBeNull();
  });

  it("leaves prose alone, and reads every example in the catalogue without a problem", () => {
    const plain = draw("A paragraph about the bridge\nand another line");
    expect(plain.classList.contains("selfp-facts")).toBe(false);
    expect(plain.textContent).toBe("A paragraph about the bridge\nand another line");
    const meta = JSON.parse(readFileSync("blocks-meta/facts.json", "utf8")) as { examples: { body: string }[] };
    const modes = meta.examples.map((e) => {
      const f = parseFacts(e.body);
      expect(f.problems).toEqual([]);
      return [f.across, f.aside, f.groups.length];
    });
    expect(modes).toEqual([[false, false, 2], [true, false, 1], [false, true, 2]]);
  });
});
