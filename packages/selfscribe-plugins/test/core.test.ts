import { describe, expect, it } from "vitest";
import { catalog, hasPluginTexts, loadPluginTexts } from "../src/core.js";
import { TEXTS } from "../src/catalog-texts.js";

// This file imports the core alone, so the long texts are not in place when it starts.
describe("the catalogue without its long texts (selfscribe-plugins/core)", () => {
  it("lists every plugin with its first example's title, and nothing long", () => {
    expect(hasPluginTexts()).toBe(false);
    for (const p of catalog) {
      expect(p.description, p.name).toBe("");
      expect(p.examples.length, p.name).toBe(1);
      expect(p.examples[0]?.body, p.name).toBe("");
      // The title a host lists before the texts are in is the one they will have.
      expect(p.examples[0]?.title, p.name).toBe(TEXTS[p.name]?.examples[0]?.title);
      expect(p.title, p.name).not.toBe("");
      expect(p.summary, p.name).not.toBe("");
    }
  });

  it("has texts for every plugin and for nothing else", () => {
    expect(Object.keys(TEXTS).sort()).toEqual(catalog.map((p) => p.name).sort());
  });

  it("puts the texts in place when asked, for the same entries", async () => {
    const chart = catalog.find((p) => p.name === "chart");
    await loadPluginTexts();
    expect(hasPluginTexts()).toBe(true);
    expect(chart?.description.length).toBeGreaterThan(40);
    expect(chart?.examples.length).toBeGreaterThan(1);
    expect(chart?.examples[0]?.body).toContain("chart");
    for (const p of catalog) expect(p.description, p.name).not.toBe("");
  });
});
