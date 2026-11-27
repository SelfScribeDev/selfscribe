// @vitest-environment happy-dom
// `railroad`: a grammar or a command's syntax drawn as a track.

import { describe, expect, it } from "vitest";
import { createRailroadClient, measureRail, parseRail, parseRailroad, sayRail } from "../src/client/railroad.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createRailroadClient().hydrate(pre, {} as never);
  return pre;
};
const none = new Set<string>();
const quiet = () => undefined;

describe("railroad: reading", () => {
  it("reads a command line: words, names in angle brackets, optional parts and a repeat", () => {
    const tree = parseRail("git commit [-a] [-m <message>] [<file>...]", none, quiet);
    expect(tree).toEqual({
      kind: "seq",
      items: [
        { kind: "term", text: "git", ref: false },
        { kind: "term", text: "commit", ref: false },
        { kind: "opt", item: { kind: "term", text: "-a", ref: false } },
        { kind: "opt", item: { kind: "seq", items: [{ kind: "term", text: "-m", ref: false }, { kind: "term", text: "message", ref: true }] } },
        { kind: "opt", item: { kind: "many", item: { kind: "term", text: "file", ref: true } } },
      ],
    });
    expect(sayRail(tree)).toBe('"git", "commit", optionally "-a", optionally ("-m", message), any number of file');
  });

  it("reads grammar rules: quotes, braces, choices, groups, and a bare name that is another rule", () => {
    const rr = parseRailroad('# Numbers\nnumber = [ "-" ] digit { digit } ;\n> digit ::= "0" | "1" | "2"\nsign = ("+" | "-")?\nlist = item ("," item)*\nword = letter+');
    expect(rr.title).toBe("Numbers");
    expect(rr.problems).toEqual([]);
    expect(rr.rules.map((r) => [r.name, r.lit])).toEqual([["number", false], ["digit", true], ["sign", false], ["list", false], ["word", false]]);
    expect(sayRail(rr.rules[0]?.tree as never)).toBe('optionally "-", digit, any number of digit');
    expect(sayRail(rr.rules[1]?.tree as never)).toBe('one of "0", "1" or "2"');
    expect(sayRail(rr.rules[2]?.tree as never)).toBe('optionally one of "+" or "-"');
    expect(sayRail(rr.rules[3]?.tree as never)).toBe('"item", any number of (",", "item")');
    expect(sayRail(rr.rules[4]?.tree as never)).toBe('"letter", once or more');
    expect(sayRail(parseRail('outward " " inward', none, quiet))).toBe('"outward", a space, "inward"');
  });

  it("says in plain words where a line will not parse, and still draws the rest", () => {
    const rr = parseRailroad('cp [-r <source> <dest>\nls ] -l\nsay "hello');
    expect(rr.problems.map((p) => [p.line, p.message])).toEqual([
      [1, 'the "[" after "cp" is never closed: add "]"'],
      [2, 'the "]" after "ls" has nothing to close'],
      [3, 'the quote before "hello" is never closed'],
    ]);
    expect(rr.rules).toHaveLength(3);
    expect(sayRail(rr.rules[1]?.tree as never)).toBe('"ls", "-l"');
    expect(parseRailroad("x = ( a | b }").problems[0]?.message).toBe('the "(" at the start is closed by "}": close it with ")"');
  });
});

describe("railroad: layout and drawing", () => {
  it("measures each piece: boxes from their words, a bypass above, a loop below, choices stacked", () => {
    const word = measureRail({ kind: "term", text: "commit", ref: false });
    expect(word).toEqual({ w: 71, up: 13, down: 13 });
    expect(measureRail({ kind: "opt", item: { kind: "term", text: "commit", ref: false } })).toEqual({ w: 111, up: 22, down: 13 });
    expect(measureRail({ kind: "many", item: { kind: "term", text: "commit", ref: false } })).toEqual({ w: 111, up: 13, down: 22 });
    const pick = parseRail("a | b | c", none, quiet);
    // Three branches 35 apart, each 26 high; a one-letter box is 31 wide, and the turns either side take 40.
    expect(measureRail(pick)).toEqual({ w: 31 + 40, up: 13, down: 70 + 13 });
  });

  it("draws one diagram a rule with its name, words in rounded boxes and names in square ones", () => {
    const el = draw('number = [ "-" ] digit { digit }\ndigit = "0" | "1"');
    expect(el.classList.contains("selfp-railroad")).toBe(true);
    const rules = el.querySelectorAll(".selfp-rr-rule");
    expect(rules).toHaveLength(2);
    expect(Array.from(el.querySelectorAll(".selfp-rr-name")).map((n) => n.textContent)).toEqual(["number", "digit"]);
    expect(Array.from(rules[0]?.querySelectorAll(".selfp-rr-ref-text") ?? []).map((n) => n.textContent)).toEqual(["digit", "digit"]);
    expect(rules[0]?.querySelector("rect.selfp-rr-lit")?.getAttribute("rx")).toBe("13");
    expect(rules[0]?.querySelector("rect.selfp-rr-ref")?.getAttribute("rx")).toBe("3");
    const wrap = rules[0]?.querySelector(".selfp-rr-wrap");
    expect(wrap?.getAttribute("role")).toBe("img");
    expect(wrap?.getAttribute("tabindex")).toBe("0");
    expect(wrap?.getAttribute("aria-label")).toBe('number: optionally "-", digit, any number of digit');
    // A loop and a bypass are drawn with rounded turns.
    expect(rules[0]?.querySelector(".selfp-rr-track")?.getAttribute("d")).toContain("A10 10 0 0 1");
    const svg = rules[0]?.querySelector("svg");
    expect(svg?.getAttribute("viewBox")).toBe(`0 0 ${svg?.getAttribute("width")} ${svg?.getAttribute("height")}`);
  });

  it("draws a command line with no name, and leaves a block with only a title alone", () => {
    const el = draw("git commit [-a] [-m <message>] [<file>...]");
    expect(el.querySelector(".selfp-rr-name")).toBeNull();
    expect(Array.from(el.querySelectorAll(".selfp-rr-lit-text")).map((n) => n.textContent)).toEqual(["git", "commit", "-a", "-m"]);
    expect(el.querySelector("svg")?.getAttribute("width")).toBe("581");
    const plain = draw("# Only a title");
    expect(plain.classList.contains("selfp-railroad")).toBe(false);
  });
});
