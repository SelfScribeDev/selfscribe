// @vitest-environment happy-dom
// `org`: an organisation chart, an indented outline drawn top down as a tree of cards.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createOrgClient, layOrg, parseOrg, parsePost, roleLines } from "../src/client/org.js";

const chart = "# Who reports to whom\nMaria Okafor | Chief executive\n  James Lindqvist | Finance\n    Accounts | 3 people\n    Payroll\n  > Priya Nair | Operations\n    Warehouse | Leeds\n    Delivery\n  Tom Hale | Sales\n  (Head of marketing)";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createOrgClient().hydrate(pre, {} as never);
  return pre;
};

describe("org: reading", () => {
  it("reads who reports to whom from the indents, with roles, the lit person and the empty post", () => {
    const o = parseOrg(chart);
    expect(o.title).toBe("Who reports to whom");
    expect(o.problems).toEqual([]);
    const [maria] = o.roots;
    expect([maria?.name, maria?.role]).toEqual(["Maria Okafor", "Chief executive"]);
    expect(maria?.kids.map((k) => k.name)).toEqual(["James Lindqvist", "Priya Nair", "Tom Hale", "Head of marketing"]);
    expect(maria?.kids[0]?.kids.map((k) => [k.name, k.role])).toEqual([["Accounts", "3 people"], ["Payroll", ""]]);
    expect(maria?.kids.map((k) => k.lit)).toEqual([false, true, false, false]);
    expect(maria?.kids[3]).toMatchObject({ name: "Head of marketing", vacant: true, role: "" });
  });

  it("is generous about how a post is written", () => {
    expect(parsePost("Buyer | vacant")).toMatchObject({ name: "Buyer", role: "", vacant: true });
    expect(parsePost("(Head of sales) | from June")).toMatchObject({ name: "Head of sales", role: "from June", vacant: true });
    expect(parsePost("(Data lead")).toMatchObject({ name: "Data lead", vacant: true });
    expect(parsePost("vacant | Chief of staff")).toMatchObject({ name: "Chief of staff", vacant: true });
    expect(parsePost("- > Ann Lee: Head of people")).toMatchObject({ name: "Ann Lee", role: "Head of people", lit: true });
    expect(parsePost("Ruth|Legal|part time")).toMatchObject({ name: "Ruth", role: "Legal, part time" });
    expect(parsePost(" | Finance")).toBeNull();
  });

  it("says what a line with no name needs, keeps the rest, and starts a new chart at the left edge", () => {
    const o = parseOrg("Board\n  | Finance\n  Chair\nTrustees\n\tTreasurer");
    expect(o.problems).toEqual([{ line: 2, message: 'write a person as  Name | role  ("| Finance" has no name)' }]);
    expect(o.roots.map((r) => [r.name, r.kids.map((k) => k.name)])).toEqual([["Board", ["Chair"]], ["Trustees", ["Treasurer"]]]);
  });

  it("breaks a long role into two lines between words", () => {
    const p = parsePost("Ana | Head of customer experience and service design for Europe") as never;
    expect(roleLines(p)).toEqual(["Head of customer experience", "and service design for Europe"]);
    expect(roleLines(parsePost("(Buyer)") as never)).toEqual(["Vacant"]);
  });
});

describe("org: layout and drawing", () => {
  it("sets each head centred over its reports, each level in a row, with no cards overlapping", () => {
    const lay = layOrg(parseOrg(chart));
    const at = Object.fromEntries(lay.cards.map((c) => [c.post.name, c]));
    const centre = (n: string) => (at[n]?.x ?? 0) + (at[n]?.w ?? 0) / 2;
    expect(centre("James Lindqvist")).toBeCloseTo((centre("Accounts") + centre("Payroll")) / 2, 0);
    expect(centre("Maria Okafor")).toBeCloseTo((centre("James Lindqvist") + centre("Head of marketing")) / 2, 0);
    expect(new Set(lay.cards.map((c) => c.y))).toEqual(new Set([4, 90, 176]));
    for (const y of [4, 90, 176]) {
      const row = lay.cards.filter((c) => c.y === y).sort((a, b) => a.x - b.x);
      row.slice(1).forEach((c, i) => expect(c.x).toBeGreaterThanOrEqual((row[i]?.x ?? 0) + (row[i]?.w ?? 0) + 14));
    }
    // The CEO is neutral; each department below takes its own tone.
    expect(lay.cards.map((c) => [c.post.name, c.branch]).slice(0, 4)).toEqual([["Maria Okafor", -1], ["James Lindqvist", 0], ["Accounts", 0], ["Payroll", 0]]);
    expect(lay.stacked).toEqual([]);
    // Nine people fit a 760 px page without scrolling.
    expect(lay.width).toBe(682);
  });

  it("stacks a wide row of people with no reports down under their head when the chart would be too wide", () => {
    const team = (n: string, size: number) => Array.from({ length: size }, (_, i) => `    ${n} engineer ${i + 1}`).join("\n");
    const o = parseOrg(`Chief technology officer\n  Platform lead\n${team("Platform", 6)}\n  Mobile lead\n${team("Mobile", 3)}`);
    // Spread out, the six would make it about 1,300 wide; stacking the widest row is enough.
    const lay = layOrg(o);
    expect(lay.stacked.map((p) => p.name)).toEqual(["Platform lead"]);
    expect(lay.width).toBeLessThanOrEqual(900);
    const lead = lay.cards.find((c) => c.post.name === "Platform lead");
    const kids = lay.cards.filter((c) => c.post.name.startsWith("Platform engineer"));
    expect(new Set(kids.map((k) => k.x))).toEqual(new Set([(lead?.x ?? 0) + 24]));
    expect(kids.map((k) => k.y)).toEqual([130, 176, 222, 268, 314, 360]);
    expect(lay.cards.filter((c) => c.post.name.startsWith("Mobile engineer")).map((k) => k.y)).toEqual([156, 156, 156]);
    expect(lay.height).toBe(400);
  });

  it("draws a card a post, the elbow lines, and an indented list for a phone", () => {
    const el = draw(chart);
    expect(el.classList.contains("selfp-org")).toBe(true);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("Who reports to whom");
    const posts = Array.from(el.querySelectorAll(".selfp-og-post"));
    expect(posts).toHaveLength(9);
    expect(posts[0]?.getAttribute("aria-label")).toBe("Maria Okafor, Chief executive, 4 reports");
    expect(el.querySelector(".selfp-og-post.is-lit")?.getAttribute("aria-label")).toBe("Priya Nair, Operations, reports to Maria Okafor, 2 reports");
    expect(el.querySelector(".selfp-og-post.is-vacant")?.getAttribute("aria-label")).toBe("Head of marketing, vacant post, reports to Maria Okafor");
    expect(el.querySelector(".selfp-og-post.is-vacant .selfp-og-role")?.textContent).toBe("Vacant");
    expect(posts[0]?.getAttribute("tabindex")).toBe("0");
    expect(el.querySelectorAll(".selfp-og-link")).toHaveLength(3);
    // The last line drawn runs down from the chief executive to a bar over her four reports.
    const links = Array.from(el.querySelectorAll(".selfp-og-link")).map((l) => l.getAttribute("d"));
    expect(links[2]).toMatch(/^M[\d.]+ 50V70M[\d.]+ 70H[\d.]+(M[\d.]+ 70V90){4}$/);
    const list = el.querySelector("ul.selfp-og-list");
    expect(list?.querySelectorAll("li")).toHaveLength(9);
    expect(list?.querySelectorAll(".selfp-og-item")[1]?.textContent).toBe("James Lindqvist Finance");
    expect(list?.querySelectorAll("ul ul ul .selfp-og-item")[0]?.textContent).toBe("Accounts 3 people");
  });

  it("leaves a flat list alone, and reads every example in the catalogue without a problem", () => {
    const plain = draw("Milk\nEggs\nFlour");
    expect(plain.classList.contains("selfp-org")).toBe(false);
    expect(plain.textContent).toBe("Milk\nEggs\nFlour");
    const meta = JSON.parse(readFileSync("blocks-meta/org.json", "utf8")) as { examples: { body: string }[] };
    expect(meta.examples.length).toBeGreaterThanOrEqual(2);
    for (const e of meta.examples) {
      const o = parseOrg(e.body);
      expect(o.problems).toEqual([]);
      expect(o.roots.some((r) => r.kids.length > 0)).toBe(true);
    }
  });
});
