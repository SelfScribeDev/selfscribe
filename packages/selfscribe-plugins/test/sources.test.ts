// @vitest-environment happy-dom
// `sources`: citations numbered in the order they are made, and the list of what is cited.

import { afterEach, describe, expect, it } from "vitest";
import type { EditHost, HydrateContext } from "selfscribe/client";
import { buildModel, createSourcesClient, entryNodes, familyNames, parseCite, parseSources, readSource, scanDocument, shortNames } from "../src/client/sources.js";

const LIST = "[smith2021] Smith, J. (2021). Street trees and summer heat. *Journal of Urban Ecology* 7(2). https://doi.org/10.1093/jue/juab012\n[lee2019] Lee, K., & Park, S. (2019). Canyon streets at noon. *Urban Climate* 28.\n[park2020] Park, S. (2020). Shade maps. doi:10.1000/shade.2020";

afterEach(() => {
  document.body.innerHTML = "";
});

/** A page: paragraphs whose `[@…]` become citation spans, and blocks that are lists. */
function page(parts: (string | { list: string })[]): HTMLElement {
  const root = document.createElement("div");
  root.className = "self-doc";
  for (const part of parts) {
    if (typeof part === "string") {
      const p = document.createElement("p");
      let last = 0;
      for (const m of part.matchAll(/\[@([^\]]+)\]/g)) {
        p.append(part.slice(last, m.index));
        const span = document.createElement("span");
        span.setAttribute("data-self-plugin", "sources");
        span.textContent = m[1] as string;
        p.append(span);
        last = (m.index ?? 0) + m[0].length;
      }
      p.append(part.slice(last));
      root.append(p);
    } else {
      const div = document.createElement("div");
      div.setAttribute("data-self-plugin", "sources");
      div.textContent = part.list;
      root.append(div);
    }
  }
  document.body.append(root);
  return root;
}

async function hydrateAll(root: Element, edits?: EditHost): Promise<void> {
  const client = createSourcesClient();
  const ctx: HydrateContext = { name: "sources", root, warnOnce: () => undefined, ...(edits ? { edits } : {}) };
  await Promise.all(Array.from(root.querySelectorAll('[data-self-plugin="sources"]')).map((el) => client.hydrate(el, ctx)));
}

const cites = (root: Element) => Array.from(root.querySelectorAll("span[data-self-plugin]")).map((s) => s.textContent);
const entries = (root: Element) => Array.from(root.querySelectorAll(".selfp-src-entry")).map((li) => [li.id, li.querySelector(".selfp-src-num")?.textContent ?? "", li.querySelector(".selfp-src-back")?.textContent ?? ""]);

describe("sources: reading", () => {
  it("reads a citation's items: keys, locators and words before them", () => {
    expect(parseCite("smith2021, p. 4")).toEqual([{ key: "smith2021", prefix: "", locator: "p. 4" }]);
    expect(parseCite("a; see @b:x., ch. 2; @c")).toEqual([
      { key: "a", prefix: "", locator: "" },
      { key: "b:x", prefix: "see", locator: "ch. 2" },
      { key: "c", prefix: "", locator: "" },
    ]);
  });

  it("reads the names and year of a reference as people write it", () => {
    expect(familyNames("Smith, J., Jones, K., & Lee, M.")).toEqual({ names: ["Smith", "Jones", "Lee"], etAl: false });
    expect(familyNames("Oke, T. R.").names).toEqual(["Oke"]);
    expect(familyNames("Bowler, Diana E.; Buyung-Ali, Lisette").names).toEqual(["Bowler", "Buyung-Ali"]);
    expect(familyNames("Jane Smith and Bob Lee").names).toEqual(["Smith", "Lee"]);
    expect(familyNames("World Health Organization").names).toEqual(["World Health Organization"]);
    expect(familyNames("Ziter, C. D., et al.")).toEqual({ names: ["Ziter"], etAl: true });
    const s = readSource("smith2021", "Smith, J. (2021). Street trees.", 1);
    expect([s.names, s.year, shortNames(s)]).toEqual([["Smith"], "2021", "Smith"]);
    expect(shortNames(readSource("k", "Knuth, D. E., & Levy, S. 1984. Literate programming.", 1))).toBe("Knuth and Levy");
    expect(shortNames(readSource("z", "Ziter, C. D., Pedersen, E. J., & Turner, M. G. (2019). Scale.", 1))).toBe("Ziter et al.");
    expect(readSource("n", "Lovelace, A. (n.d.). Notes.", 1).year).toBe("n.d.");
  });

  it("reads a list: a title, a style, all, a reference carried on, and what is wrong", () => {
    const l = parseSources("# Sources\nstyle author-year\nall\n[a] Ash, B. (2001). One.\n   Carried on.\n[a] Again.\nnot a source\nstyle fancy");
    expect([l.title, l.style, l.all]).toEqual(["Sources", "author-year", true]);
    expect(l.sources.map((s) => [s.key, s.text])).toEqual([["a", "Ash, B. (2001). One. Carried on."]]);
    expect(l.problems.map((p) => [p.line, p.message])).toEqual([
      [6, "[a] is already the source on line 4, and that one is used"],
      [7, 'write a source as  [smith2021] Smith, J. (2021). Title.  ("not a source" has no [key] in front)'],
      [8, '"fancy" is not a style: write numbered, superscript or author-year'],
    ]);
  });

  it("finds the citations and lists in a document's text the way its rules do", () => {
    const text = [
      "~~~ selfscribe",
      "inline  [@_]  -> sources  verbatim",
      "inline  [@tbl:_]  -> ref kind=table",
      "~~~",
      "Heat [@lee2019] and shade [@smith2021, p. 4]; see [@tbl:bands].",
      "Code is not a citation: `[@park2020]`.",
      "```",
      "[@park2020]",
      "```",
      "Again [@smith2021; @nobody].",
      "```sources",
      LIST,
      "```",
    ].join("\n");
    const found = scanDocument(text);
    expect(found.cites).toEqual(["lee2019", "smith2021, p. 4", "smith2021; @nobody"]);
    expect(found.lists).toEqual([LIST]);
    const m = buildModel(found);
    expect(m.order).toEqual(["lee2019", "smith2021"]);
    expect([...m.uses]).toEqual([["lee2019", 1], ["smith2021", 2]]);
    expect(m.unknown).toEqual(["nobody"]);
    expect(m.style).toBe("numbered");
    // A document's own patterns: a block named otherwise, and another inline form.
    const own = scanDocument("~~~ selfscribe\ninline  <<_>>  -> sources  verbatim\nblock  ::: refs ... :::  -> sources  verbatim\n~~~\nAs <<a>> said.\n::: refs\n[a] A. (2000).\n:::");
    expect(own).toEqual({ cites: ["a"], lists: ["[a] A. (2000)."] });
  });

  it("turns italics, web addresses and DOIs in a reference into emphasis and links", () => {
    const nodes = entryNodes(document, "Park (2020). *Shade maps*. https://example.org/a. doi:10.1000/x.1");
    const box = document.createElement("span");
    box.append(...nodes);
    expect(box.querySelector("em")?.textContent).toBe("Shade maps");
    expect(Array.from(box.querySelectorAll("a")).map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["https://example.org/a", "https://example.org/a"],
      ["https://doi.org/10.1000/x.1", "doi:10.1000/x.1"],
    ]);
    expect(box.textContent).toBe("Park (2020). Shade maps. https://example.org/a. doi:10.1000/x.1");
  });
});

describe("sources: drawing", () => {
  it("numbers citations in the order first made, links them, and lists only what is cited, with back-links", async () => {
    const root = page(["Shade [@smith2021].", "Streets [@lee2019; @smith2021, p. 4] and [@nobody].", { list: `# References\n${LIST}` }]);
    await hydrateAll(root);
    expect(cites(root)).toEqual(["[1]", "[2; 1, p. 4]", "[nobody?]"]);
    const links = Array.from(root.querySelectorAll("a.selfp-src-ref"));
    expect(links.map((a) => [a.getAttribute("href"), a.id])).toEqual([
      ["#cite-smith2021", "cite-smith2021-1"],
      ["#cite-lee2019", "cite-lee2019-1"],
      ["#cite-smith2021", "cite-smith2021-2"],
    ]);
    expect(links[0]?.getAttribute("title")).toBe("Smith, J. (2021). Street trees and summer heat. Journal of Urban Ecology 7(2). https://doi.org/10.1093/jue/juab012");
    expect(links[0]?.getAttribute("aria-label")).toBe("source 1, Smith 2021");
    expect(root.querySelector(".selfp-src-bad")?.getAttribute("title")).toBe("No source called nobody in the sources list");
    expect(root.querySelector(".selfp-src-title")?.textContent).toBe("References");
    expect(root.querySelector("ol.selfp-src-list")).not.toBeNull();
    // Park is not cited, so not listed; Smith is cited twice.
    expect(entries(root)).toEqual([["cite-smith2021", "[1]", "↑ab"], ["cite-lee2019", "[2]", "↑"]]);
    expect(Array.from(root.querySelectorAll(".selfp-src-back a")).map((a) => a.getAttribute("href"))).toEqual(["#cite-smith2021-1", "#cite-smith2021-2", "#cite-lee2019-1"]);
    expect(root.querySelector(".selfp-src-entry em")?.textContent).toBe("Journal of Urban Ecology");
    expect(root.querySelector("div[data-self-plugin] .selfp-problem")?.textContent).toBe("Cited but not in the list: nobody.");
  });

  it("cites by name and year and sorts the list by name, or raises the numbers", async () => {
    const root = page(["Shade [@smith2021].", "Streets [@lee2019; @smith2021, p. 4].", { list: `style author-year\n${LIST}\nall` }]);
    await hydrateAll(root);
    expect(cites(root)).toEqual(["(Smith 2021)", "(Lee and Park 2019; Smith 2021, p. 4)"]);
    expect(root.querySelector("ul.selfp-src-list")).not.toBeNull();
    // With all, Park is listed too, marked as not cited.
    expect(entries(root).map((e) => e[0])).toEqual(["cite-lee2019", "cite-park2020", "cite-smith2021"]);
    expect(root.querySelector(".is-uncited .selfp-src-note")?.textContent).toBe("not cited");
    const sup = page(["Shade [@smith2021].", { list: `style superscript\n${LIST}` }]);
    await hydrateAll(sup);
    expect(sup.querySelector("sup.selfp-src-sup")?.textContent).toBe("1");
    expect(entries(sup)).toEqual([["cite-smith2021", "1.", "↑"]]);
  });

  it("reads the whole text where the host offers it, so a list not on screen still counts", async () => {
    // The preview has only the second paragraph on screen; the text has all of it.
    const root = page(["Streets [@lee2019]."]);
    const text = `~~~ selfscribe\ninline  [@_]  -> sources  verbatim\n~~~\nShade [@smith2021].\n\nStreets [@lee2019].\n\n\`\`\`sources\n${LIST}\n\`\`\`\n`;
    const edits: EditHost = { read: async () => text, propose: async () => false };
    await hydrateAll(root, edits);
    expect(cites(root)).toEqual(["[2]"]);
    expect(root.querySelector("a.selfp-src-ref")?.getAttribute("title")).toContain("Canyon streets at noon");
  });

  it("draws them all again when a citation leaves the page", async () => {
    const root = page(["First [@park2020].", "Then [@smith2021].", { list: LIST }]);
    await hydrateAll(root);
    expect(cites(root)).toEqual(["[1]", "[2]"]);
    root.querySelector("p")?.remove();
    await new Promise((r) => setTimeout(r, 400));
    expect(cites(root)).toEqual(["[1]"]);
    expect(entries(root).map((e) => e[0])).toEqual(["cite-smith2021"]);
  });

  it("says when nothing is cited, and when there is nothing to cite", async () => {
    const root = page([{ list: LIST }]);
    await hydrateAll(root);
    expect(root.querySelector(".selfp-src-empty")?.textContent).toBe("None of these sources is cited yet. Cite one in the text as [@key].");
    const none = page(["Shade [@smith2021]."]);
    await hydrateAll(none);
    expect(cites(none)).toEqual(["[smith2021?]"]);
  });
});
