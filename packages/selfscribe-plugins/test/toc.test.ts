// @vitest-environment happy-dom
// The contents block (D137): its options, the headings it finds, the list it draws, and how
// it follows the headings in a live page.

import { afterEach, describe, expect, it } from "vitest";
import type { HydrateContext } from "selfscribe/client";
import { createTocClient, drawContents, headingEntries, levelsFor, parseToc, slugOf } from "../src/client/toc.js";
import { prepare } from "../src/client/dom.js";

const ctx: HydrateContext = { name: "toc", root: document, warnOnce: () => undefined };

afterEach(() => {
  document.body.innerHTML = "";
});

describe("toc", () => {
  it("reads its lines", () => {
    expect(parseToc("")).toEqual({ levels: null, numbered: false, title: "Contents" });
    expect(parseToc("levels: 2-3\nnumbered: yes\ntitle: In this guide")).toEqual({ levels: [2, 3], numbered: true, title: "In this guide" });
    expect(parseToc("levels: 3 - 1").levels).toEqual([1, 3]);
    expect(parseToc("levels: 2").levels).toEqual([1, 2]);
    expect(parseToc("levels: 9").levels).toBeNull();
    expect(parseToc("title: none").title).toBe("");
    expect(parseToc("numbered: no\nwhatever: 1").numbered).toBe(false);
  });

  it("makes slugs as heading links do", () => {
    expect(slugOf("  Where to eat? ")).toBe("where-to-eat");
    expect(slugOf("Café & bar")).toBe("café--bar");
  });

  it("finds headings with their ids, and gives repeats the export's numbers", () => {
    document.body.innerHTML = '<div class="self-doc"><h1>Guide</h1><h2>Eat</h2><h2>Eat</h2><h3 id="own">Mine</h3><div data-self-plugin="toc"><h2>Inside</h2></div><nav><h2>Nav</h2></nav><h2 id="eat-1">Taken</h2><h2>Eat</h2></div>';
    const e = headingEntries(document.body);
    expect(e.map((x) => `${x.level}:${x.id}`)).toEqual(["1:guide", "2:eat", "2:eat-1-x", "3:own", "2:eat-1", "2:eat-2"]);
  });

  it("chooses levels 2-3 under a single title, else 1-3", () => {
    expect(levelsFor(parseToc(""), [{ level: 1, text: "T", id: "t" }])).toEqual([2, 3]);
    expect(levelsFor(parseToc(""), [{ level: 1, text: "A", id: "a" }, { level: 1, text: "B", id: "b" }])).toEqual([1, 3]);
    expect(levelsFor(parseToc("levels: 1-1"), [{ level: 1, text: "T", id: "t" }])).toEqual([1, 1]);
  });

  it("draws a nested list of links, numbered when asked", () => {
    document.body.innerHTML = '<div class="self-doc"><h1>Guide</h1><pre data-self-plugin="toc">numbered: yes</pre><h2>Getting there</h2><h3>By ferry</h3><h4>Too deep</h4><h2>Where to eat</h2></div>';
    const el = document.querySelector("[data-self-plugin]") as HTMLElement;
    drawContents(el, document.body);
    expect(el.getAttribute("data-levels")).toBe("2-3");
    expect(el.hasAttribute("data-numbered")).toBe(true);
    expect(el.querySelector(".selfp-toc-title")?.textContent).toBe("Contents");
    const top = el.querySelector(".selfp-toc-nav > ol") as HTMLElement;
    expect(Array.from(top.children).map((li) => li.querySelector("a")?.getAttribute("href"))).toEqual(["#getting-there", "#where-to-eat"]);
    expect(top.querySelector("li ol li a")?.textContent).toBe("By ferry");
    expect(el.textContent).not.toContain("Too deep");
  });

  it("says when there is nothing to list", () => {
    document.body.innerHTML = '<div class="self-doc"><pre data-self-plugin="toc">title: none</pre><p>No headings.</p></div>';
    const el = document.querySelector("[data-self-plugin]") as HTMLElement;
    drawContents(el, document.body);
    expect(el.querySelector(".selfp-toc-title")).toBeNull();
    expect(el.querySelector(".selfp-toc-empty")?.textContent).toBe("No headings of level 1 to 3 yet.");
  });

  it("follows the headings in a live page", async () => {
    document.body.innerHTML = '<div class="self-doc"><pre data-self-plugin="toc">levels: 2-2</pre><h2>One</h2></div>';
    const el = document.querySelector("[data-self-plugin]") as HTMLElement;
    const stop = (await createTocClient(prepare).hydrate(el, ctx)) as (() => void) | undefined;
    expect(el.querySelectorAll("li")).toHaveLength(1);
    const h2 = document.createElement("h2");
    h2.textContent = "Two";
    document.querySelector(".self-doc")?.appendChild(h2);
    await new Promise((r) => setTimeout(r, 300));
    expect(Array.from(el.querySelectorAll("a")).map((a) => a.textContent)).toEqual(["One", "Two"]);
    stop?.();
  });

  it("draws once in a static page", async () => {
    document.body.innerHTML = '<div data-self-static><div class="self-doc"><pre data-self-plugin="toc"></pre><h1>A</h1><h1>B</h1></div></div>';
    const el = document.querySelector("[data-self-plugin]") as HTMLElement;
    const stop = await createTocClient(prepare).hydrate(el, ctx);
    expect(stop).toBeUndefined();
    expect(el.querySelectorAll("a")).toHaveLength(2);
  });
});
