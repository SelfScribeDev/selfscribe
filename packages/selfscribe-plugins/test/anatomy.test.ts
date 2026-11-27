// @vitest-environment happy-dom
// `anatomy`: one line taken apart, each part found where it stands and named below.

import { describe, expect, it } from "vitest";
import { TEXTS } from "../src/catalog-texts.js";
import { createAnatomyClient, parseAnatomy } from "../src/client/anatomy.js";

const url = ["https://shop.example.com:8443/orders/42?expand=items", "https: scheme | how to talk to it", "shop.example.com: host", "8443: port | which door | the usual is 443", "/orders/42: path"].join("\n");

describe("reading an anatomy", () => {
  it("finds each part where it stands, with its name and note", () => {
    const a = parseAnatomy(url);
    expect(a.problems).toEqual([]);
    expect(a.subject).toBe("https://shop.example.com:8443/orders/42?expand=items");
    expect(a.parts.map((p) => [p.text, p.start, p.name, p.note])).toEqual([
      ["https", 0, "scheme", "how to talk to it"],
      ["shop.example.com", 8, "host", ""],
      ["8443", 25, "port", "which door | the usual is 443"],
      ["/orders/42", 29, "path", ""],
    ]);
  });

  it("names a part that occurs twice in order, and takes a title and backticks", () => {
    const a = parseAnatomy("# Every weekday\n30 6 * * 1-5\n30: minute\n6: hour\n*: day\n*: month\n1-5: weekday");
    expect(a.title).toBe("Every weekday");
    expect(a.parts.map((p) => p.start)).toEqual([0, 3, 5, 7, 9]);
    const b = parseAnatomy("at 10:30: go\n`10:30`: the time\ngo: what");
    expect(b.parts.map((p) => [p.text, p.name])).toEqual([["10:30", "the time"], ["go", "what"]]);
    // Written out of order, they are still kept in the order they stand.
    expect(parseAnatomy("a b c\nc: third\na: first").parts.map((p) => p.name)).toEqual(["first", "third"]);
  });

  it("says what it cannot place, and draws the rest", () => {
    const a = parseAnatomy("git push origin main\ngit: program\npull: verb\ngit push: both\nno colon here");
    expect(a.parts.map((p) => p.text)).toEqual(["git"]);
    expect(a.problems.map((p) => `${p.line} ${p.message}`)).toEqual(['3 "pull" is not in the first line', '4 "git push" overlaps "git": name parts that do not share letters', '5 write a part as  part: what it is  (and "no colon here" has no colon)']);
  });
});

const code = ["# Adding up a basket", "  total = 0", "  for item in basket:", "      total += item.price", "", "  print(total)", "---", "total: a name | starts at nothing", "for: a loop | once for each thing", "item: each thing in turn", "+=: add to it", "item.price: what it costs"].join("\n");

describe("reading several lines", () => {
  it("takes every line above the --- as the thing, indent kept, and finds the parts through them in order", () => {
    const a = parseAnatomy(code);
    expect(a.problems).toEqual([]);
    expect(a.title).toBe("Adding up a basket");
    expect(a.lines).toEqual(["total = 0", "for item in basket:", "    total += item.price", "", "print(total)"]);
    expect(a.subject).toBe(a.lines.join("\n"));
    expect(a.parts.map((p) => [p.text, p.row, p.column, p.name])).toEqual([
      ["total", 0, 0, "a name"],
      ["for", 1, 0, "a loop"],
      ["item", 1, 4, "each thing in turn"],
      ["+=", 2, 10, "add to it"],
      ["item.price", 2, 13, "what it costs"],
    ]);
  });

  it("drops blank lines before the ---, reads a longer dash line, and says which lines a part is missing from", () => {
    const a = parseAnatomy("git add .\ngit commit -m 'Fix'\n\n-----\ncommit: record it\npush: send it");
    expect(a.lines).toEqual(["git add .", "git commit -m 'Fix'"]);
    expect(a.parts.map((p) => [p.text, p.row, p.column])).toEqual([["commit", 1, 4]]);
    expect(a.problems).toEqual([{ line: 6, message: '"push" is not in the lines above the ---' }]);
    // Without a --- line, the first line alone is the thing, as it always was.
    expect(parseAnatomy("git add .\nadd: stage").lines).toEqual(["git add ."]);
    // A --- with nothing above it leaves nothing to take apart.
    expect(parseAnatomy("---\nx: y").subject).toBe("");
  });
});

describe("drawing an anatomy", () => {
  const draw = (text: string) => {
    const pre = document.createElement("pre");
    pre.textContent = text;
    document.body.append(pre);
    void createAnatomyClient().hydrate(pre, {} as never);
    return pre;
  };

  it("keeps the line whole, parts marked in it, with a label and a leader each", () => {
    const el = draw(url);
    expect(el.querySelector(".selfp-an-subject")?.textContent).toBe("https://shop.example.com:8443/orders/42?expand=items");
    expect(Array.from(el.querySelectorAll(".selfp-an-part")).map((p) => p.textContent)).toEqual(["https", "shop.example.com", "8443", "/orders/42"]);
    // The last part's label is first, so the leaders do not cross.
    expect(Array.from(el.querySelectorAll(".selfp-an-name")).map((p) => p.textContent)).toEqual(["path", "port", "host", "scheme"]);
    const leads = Array.from(el.querySelectorAll<HTMLElement>(".selfp-an-lead"));
    expect(leads.map((l) => l.style.left)).toEqual(["34ch", "27ch", "16ch", "2.5ch"]);
    expect(leads.map((l) => parseFloat(l.style.height))).toEqual([20, 48, 76, 104]);
    expect(el.querySelector(".selfp-an-part")?.getAttribute("aria-label")).toBe("https: scheme. how to talk to it");
  });

  it("lights a part with its label, and leaves plain text alone", () => {
    const el = draw(url);
    const part = el.querySelectorAll<HTMLElement>(".selfp-an-part")[1] as HTMLElement;
    part.dispatchEvent(new Event("mouseenter"));
    expect(Array.from(el.querySelectorAll(".is-on")).map((n) => n.className.split(" ")[0])).toEqual(["selfp-an-part", "selfp-an-lead", "selfp-an-label"]);
    expect(el.querySelector(".selfp-an-label.is-on .selfp-an-name")?.textContent).toBe("host");
    part.dispatchEvent(new Event("mouseleave"));
    expect(el.querySelector(".is-on")).toBeNull();
    const plain = draw("just a line");
    expect(plain.textContent).toBe("just a line");
    expect(plain.classList.contains("selfp-anatomy")).toBe(false);
    const dashes = draw("---\nx: y");
    expect(dashes.classList.contains("selfp-anatomy")).toBe(false);
  });

  it("draws several lines, each followed by its own labels, stepping right to left within the line", () => {
    const el = draw(code);
    const inner = el.querySelector(".selfp-an-inner") as HTMLElement;
    expect(inner.classList.contains("is-lines")).toBe(true);
    expect(el.querySelector(".selfp-an-box")?.getAttribute("aria-label")).toBe("Adding up a basket");
    // Line, labels, line, labels, line, labels, then the two lines with no parts, kept as they are.
    expect(Array.from(inner.children).map((c) => (c.className === "selfp-an-subject" ? `"${c.textContent}"` : c.querySelectorAll(".selfp-an-label").length))).toEqual(['"total = 0"', 1, '"for item in basket:"', 2, '"    total += item.price"', 2, '""', '"print(total)"']);
    const third = inner.children[5] as HTMLElement;
    expect(Array.from(third.querySelectorAll(".selfp-an-name")).map((n) => n.textContent)).toEqual(["what it costs", "add to it"]);
    expect(Array.from(third.querySelectorAll<HTMLElement>(".selfp-an-lead")).map((l) => [l.style.left, parseFloat(l.style.height)])).toEqual([
      ["18ch", 20],
      ["11ch", 48],
    ]);
    expect(third.style.height).toBe("62px");
    // Pointing at a part on the third line lights its own label.
    const part = Array.from(el.querySelectorAll<HTMLElement>(".selfp-an-part")).find((p) => p.textContent === "+=") as HTMLElement;
    part.dispatchEvent(new Event("focus"));
    expect(el.querySelector(".selfp-an-label.is-on .selfp-an-name")?.textContent).toBe("add to it");
    expect(document.getElementById("selfscribe-plugins-block-anatomy")?.textContent).toContain(".selfp-an-inner.is-lines");
  });

  it("parses every catalogue example with no problems", () => {
    for (const ex of TEXTS.anatomy?.examples ?? []) {
      const body = ex.body.replace(/^```[^\n]*\n/, "").replace(/\n```\s*$/, "");
      expect(parseAnatomy(body).problems, ex.title).toEqual([]);
    }
  });
});
