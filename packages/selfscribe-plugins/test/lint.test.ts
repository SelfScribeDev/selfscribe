// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { createLintClient, findHits, longSentences, parseLint } from "../src/client/lint.js";

describe("lint (v1.5)", () => {
  it("reads checks, labels, looks and problems; an empty block is the default set", () => {
    const { title, checks, problems } = parseLint("# Contract\nexact SHALL MUST as Obligations colour\nending ing\nlong 25\nfrobnicate x");
    expect(title).toBe("Contract");
    expect(checks.map((c) => [c.kind, c.label, c.look])).toEqual([
      ["exact", "Obligations", "colour"],
      ["ending", "-ing words", "underline"],
      ["long", "Sentences over 25 words", "highlight"],
    ]);
    expect(problems).toHaveLength(1);
    expect(parseLint("").checks.length).toBeGreaterThan(4);
  });

  it("finds whole words only, and the first check wins an overlap", () => {
    const { checks } = parseLint("words AND OR\nending ing\nrepeats\npassive");
    const text = "Sailing AND rowing, or ORANGE boats; the the tide was turned.";
    const hits = findHits(text, checks).map((h) => `${h.check.kind}:${text.slice(h.from, h.to)}`);
    expect(hits).toEqual(["ending:Sailing", "words:AND", "ending:rowing", "words:or", "repeats:the the", "passive:was turned"]);
  });

  it("counts long sentences", () => {
    expect(longSentences("Short one. " + "word ".repeat(12).trim() + ".", 10).map((s) => s.words)).toEqual([12]);
  });

  it("marks the page around it and counts, and takes the marks away when switched off", async () => {
    const doc = document.createElement("div");
    doc.className = "self-doc";
    doc.innerHTML = '<p>Walking AND talking.</p><pre data-self-plugin="lint">words AND\nending ing</pre><p><code>AND inside code</code></p>';
    document.body.append(doc);
    createLintClient().hydrate(doc.querySelector("pre") as HTMLElement, {} as never);
    await new Promise((r) => setTimeout(r, 10));
    expect(Array.from(doc.querySelectorAll(".selfp-lint-hit")).map((e) => e.textContent)).toEqual(["Walking", "AND", "talking"]);
    expect(doc.querySelector("code .selfp-lint-hit")).toBeNull();
    const counts = Array.from(doc.querySelectorAll(".selfp-lint-count")).map((e) => e.textContent);
    expect(counts).toEqual(["1", "2"]);
    (doc.querySelector(".selfp-lint-item input") as HTMLInputElement).click();
    expect(Array.from(doc.querySelectorAll(".selfp-lint-hit")).map((e) => e.textContent)).toEqual(["Walking", "talking"]);
    expect(doc.querySelector("p")?.textContent).toBe("Walking AND talking.");
    doc.remove();
  });
});
