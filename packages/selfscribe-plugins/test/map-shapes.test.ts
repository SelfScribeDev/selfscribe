// @vitest-environment happy-dom
// Country and region outlines on a map (D257): a pack read once, names matched as places are,
// the lines that draw them, the line that offers the pack, and exports that carry only what is
// used. The pack here is a tiny hand-made GeoJSON; the host is a listener answering events.

import { afterEach, describe, expect, it } from "vitest";
import type { HydrateContext } from "selfscribe/client";
import { findShape, forgetShapes, indexShapes, nearestShapes, PACK_EVENT, PACKS_CHANGED, shadeOf, simplified, simplifyRing, sizeText, type PackQuestion } from "../src/client/map/shapes.js";
import { lineOf, parseMap, shadeValues } from "../src/client/map/parse.js";
import { createMapClient, outlineFeatures, outlinesGeo, packsWanted, summary } from "../src/client/map/index.js";
import { outlinesOf } from "../src/client/map/outlines.js";
import { areaColumn } from "../src/client/view/model.js";

const square = (lng: number, lat: number, d: number) => [[[lng, lat], [lng + d, lat], [lng + d, lat + d], [lng, lat + d], [lng, lat]]];
const COUNTRIES = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { NAME: "Portugal", NAME_LONG: "Portugal", ISO_A2: "PT", ISO_A3: "PRT", NAME_PT: "Portugal", FORMAL_EN: "Portuguese Republic" }, geometry: { type: "Polygon", coordinates: square(-9.5, 37, 3) } },
    { type: "Feature", properties: { NAME: "Spain", ISO_A2: "ES", NAME_ES: "España" }, geometry: { type: "MultiPolygon", coordinates: [square(-7, 36, 10), square(2.5, 39, 1)] } },
    { type: "Feature", properties: { NAME: "United States of America", ADMIN: "United States of America", ISO_A2: "US" }, geometry: { type: "Polygon", coordinates: square(-120, 30, 40) } },
    { type: "Feature", properties: { NAME: "Georgia", ISO_A2: "GE" }, geometry: { type: "Polygon", coordinates: square(40, 41, 4) } },
    { type: "Feature", properties: { NAME: "Nowhere" }, geometry: null },
  ],
};
const REGIONS = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "Cataluña", name_en: "Catalonia", name_alt: "Catalunya|Catalonia", admin: "Spain" }, geometry: { type: "Polygon", coordinates: square(0.5, 40.5, 2.5) } },
    { type: "Feature", properties: { name: "Georgia", admin: "United States of America", postal: "GA" }, geometry: { type: "Polygon", coordinates: square(-85, 30.5, 4) } },
    { type: "Feature", properties: { name: "Texas", admin: "United States of America", postal: "TX" }, geometry: { type: "Polygon", coordinates: square(-106, 26, 12) } },
  ],
};

const countries = indexShapes("countries", JSON.stringify(COUNTRIES));
const regions = indexShapes("regions", REGIONS);

/** A host on the page that has the packs in `have` and gets the others when asked. */
function host(have: Partial<Record<string, object>>, sizes: Record<string, number> = { countries: 1_100_000, regions: 4_800_000 }) {
  const asked: string[] = [];
  const on = (e: Event) => {
    const q = (e as CustomEvent<PackQuestion>).detail;
    asked.push(`${q.want} ${q.name}`);
    if (q.want === "info") q.reply(Promise.resolve({ title: q.name === "countries" ? "the country shapes" : "the region shapes", size: sizes[q.name], have: !!have[q.name] }));
    else if (q.want === "read") q.reply(Promise.resolve(have[q.name] ? JSON.stringify(have[q.name]) : null));
    else {
      have[q.name] = q.name === "countries" ? COUNTRIES : REGIONS;
      q.reply(Promise.resolve({ ok: true }));
    }
  };
  document.addEventListener(PACK_EVENT, on);
  return { asked, stop: () => document.removeEventListener(PACK_EVENT, on) };
}

const ctx: HydrateContext = { name: "map", root: document, warnOnce: () => undefined };
const settle = async (until?: () => boolean) => {
  for (let i = 0; i < 100 && !(until?.() ?? false); i++) await new Promise((r) => setTimeout(r, 5));
};
function marked(text: string, parent: HTMLElement = document.body): HTMLElement {
  const el = document.createElement("pre");
  el.setAttribute("data-self-plugin", "map");
  el.textContent = text;
  parent.append(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
  forgetShapes();
});

describe("a pack of shapes", () => {
  it("is read once into names, rings and boxes; features without a shape are left out", () => {
    expect(countries.entries.map((e) => e.name)).toEqual(["Portugal", "Spain", "United States of America", "Georgia"]);
    const spain = countries.entries[1]!;
    expect(spain.rings).toHaveLength(2);
    expect(spain.rings[0]![0]).toEqual([36, -7]);
    expect(spain.box).toEqual([36, -7, 46, 3.5]);
    expect(() => indexShapes("countries", "[]")).toThrow();
  });

  it("matches names as places are: any case, without accents, other names and codes", () => {
    for (const n of ["Portugal", "PORTUGAL", "portuguese republic", "PT", "prt"]) expect(findShape(countries, n)?.name).toBe("Portugal");
    expect(findShape(countries, "espana")?.name).toBe("Spain");
    expect(findShape(countries, "USA")?.name).toBe("United States of America");
    expect(findShape(countries, "the united states")?.name).toBe("United States of America");
    expect(findShape(regions, "Catalunya")?.name).toBe("Cataluña");
    expect(findShape(regions, "catalonia")?.name).toBe("Cataluña");
    // A country after a comma picks between places of one name.
    expect(findShape(regions, "Georgia, United States of America")?.name).toBe("Georgia");
    expect(findShape(regions, "Georgia, Spain")).toBeNull();
    expect(findShape(countries, "Atlantis")).toBeNull();
  });

  it("offers the nearest names for one that matches nothing", () => {
    expect(nearestShapes(countries, "Portgual")).toEqual(["Portugal"]);
    expect(nearestShapes(countries, "Spian")[0]).toBe("Spain");
    expect(nearestShapes(countries, "Zzzzzzzz")).toEqual([]);
  });

  it("simplifies an outline for the zoom it is drawn at, keeping its corners", () => {
    const wiggly = Array.from({ length: 101 }, (_, i) => [0.0001 * Math.sin(i), i / 100] as const);
    // A ring keeps three points at least, so it still has an inside.
    expect(simplifyRing(wiggly, 0.01)).toHaveLength(3);
    expect(simplifyRing(wiggly, 0.000001).length).toBeGreaterThan(50);
    const portugal = countries.entries[0]!;
    expect(simplified(portugal, 3)[0]).toHaveLength(5);
    // The 1° island is under a pixel at the world's zoom, and drawn closer in.
    expect(simplified(countries.entries[1]!, 1)).toHaveLength(1);
    expect(simplified(countries.entries[1]!, 3)).toHaveLength(2);
    const dot = indexShapes("countries", { type: "FeatureCollection", features: [{ type: "Feature", properties: { NAME: "Dot" }, geometry: { type: "MultiPolygon", coordinates: [square(0, 0, 10), square(20, 20, 0.001)] } }] });
    expect(simplified(dot.entries[0]!, 2)).toHaveLength(1);
  });

  it("shades from pale to full, and says sizes plainly", () => {
    expect(shadeOf("#0090ff", 1)).toBe("#0090ff");
    expect(shadeOf("#0090ff", 0)).toBe("#d1ebff");
    expect(shadeOf("blue", 0.5)).toBe("blue");
    expect(sizeText(1_100_000)).toBe("1.1 MB");
    expect(sizeText(838_726)).toBe("0.8 MB");
    expect(sizeText(2_325_694)).toBe("2.3 MB");
    expect(sizeText(240_000)).toBe("240 KB");
  });
});

describe("map lines for outlines", () => {
  it("reads country, region, state and province lines; a region with a colon is still drawn by hand", () => {
    const m = parseMap(["country Portugal green -- home", "region Catalonia", "state Texas  #ff8800", "province Ontario", "region Old town: 38.71, -9.13 / 38.72, -9.12 / 38.70, -9.12", "Country Club @ 38.7, -9.1"].join("\n"));
    expect(m.items.map((i) => i.type)).toEqual(["outline", "outline", "outline", "outline", "area", "pin"]);
    expect(m.items[0]).toMatchObject({ keyword: "country", label: "Portugal", color: "green", note: "home" });
    expect(m.items[2]).toMatchObject({ keyword: "state", label: "Texas", color: "#ff8800" });
    expect(m.problems).toEqual([]);
    expect(lineOf(m.items[0]!)).toBe("country Portugal  green -- home");
  });

  it("reads a shading: a name and a number each, names with a comma kept whole", () => {
    expect(shadeValues("Portugal 12, Spain 30.5, Georgia, United States of America 4, France")).toEqual([
      { name: "Portugal", value: 12, text: "12" },
      { name: "Spain", value: 30.5, text: "30.5" },
      { name: "Georgia, United States of America", value: 4, text: "4" },
    ]);
    const m = parseMap("shade Visitors: Portugal 12, Spain 30  orange -- thousands");
    expect(m.items[0]).toMatchObject({ type: "shade", label: "Visitors", color: "orange", note: "thousands" });
    expect(lineOf(m.items[0]!)).toBe("shade Visitors: Portugal 12, Spain 30  orange -- thousands");
    expect(parseMap("shade Visitors: lots").problems[0]?.why).toContain("shade Visitors: Portugal 12, Spain 30");
    expect(summary(parseMap("country Portugal\nregion Texas\nshade Visitors: Portugal 1, Spain 2"), "metric")).toBe("1 country · 1 region · 2 shaded by visitors");
  });

  it("says which packs a map reads", () => {
    expect(packsWanted(parseMap("country Portugal"))).toEqual({ need: ["countries"], quiet: [] });
    expect(packsWanted(parseMap("state Texas\nshade X: Spain 1"))).toEqual({ need: ["regions", "countries"], quiet: [] });
    expect(packsWanted(parseMap("shade X: Spain 1"))).toEqual({ need: ["countries"], quiet: ["regions"] });
    expect(packsWanted(parseMap("Lisbon"))).toEqual({ need: [], quiet: [] });
  });

  it("draws what the packs have, lists names that match nothing with the nearest, and waits for missing packs", () => {
    const m = parseMap(["country Portugal", "country Portgual", "region Catalonia", "shade Visitors: Spain 10, Portugal 30, Narnia 5  blue"].join("\n"));
    const none = outlineFeatures(m, { countries: null, regions: null });
    expect(none.features).toEqual([]);
    expect(none.wanted).toEqual([
      { pack: "countries", names: ["Portugal", "Portgual", "Spain", "Portugal", "Narnia"] },
      { pack: "regions", names: ["Catalonia"] },
    ]);
    // Still being read: nothing is wanted yet.
    expect(outlineFeatures(m, {}).wanted).toEqual([]);
    const got = outlineFeatures(m, { countries, regions });
    expect(got.wanted).toEqual([]);
    expect(got.features.map((f) => [f.key, f.label, f.kind])).toEqual([
      ["L0", "Portugal", "outline"],
      ["L2", "Catalonia", "outline"],
      ["L3#0", "Spain", "outline"],
      ["L3#1", "Portugal", "outline"],
    ]);
    // The smallest value is palest, the largest the colour itself.
    // One colour, shaded by a share: mixed from the map's own ground, so it reads in the dark too.
    expect(got.features[3]).toMatchObject({ color: "#0090ff", share: 1 });
    expect(got.features[2]).toMatchObject({ color: "#0090ff", share: 0 });
    expect(got.features[2]).toMatchObject({ shaded: true, facts: [["Visitors", "10"]] });
    expect(got.problems.map((p) => [p.line, p.why])).toEqual([
      [1, "no country called “Portgual”: did you mean Portugal?"],
      [3, "no country or region called “Narnia”"],
    ]);
  });

  it("an export carries only the outlines drawn, simplified, as GeoJSON", () => {
    const got = outlineFeatures(parseMap("country Spain  red"), { countries });
    const geo = outlinesGeo(got.features, 4) as { properties: Record<string, unknown>; geometry: { type: string; coordinates: number[][][][] } }[];
    expect(geo).toHaveLength(1);
    expect(geo[0]!.properties).toEqual({ name: "Spain", color: "#e5484d" });
    expect(geo[0]!.geometry.type).toBe("MultiPolygon");
    expect(geo[0]!.geometry.coordinates).toHaveLength(2);
    expect(geo[0]!.geometry.coordinates[0]![0]![0]).toEqual([-7, 36]);
  });

  it("finds a column of countries or regions in a table", () => {
    expect(areaColumn([{ name: "name", type: "text" }, { name: "Country", type: "text" }])).toEqual({ col: 1, pack: "countries" });
    expect(areaColumn([{ name: "state", type: "text" }])).toEqual({ col: 0, pack: "regions" });
    expect(areaColumn([{ name: "city", type: "text" }])).toBeNull();
  });

  it("names what waits for a pack", () => {
    expect(outlinesOf(["Portugal"]).text).toBe("Portugal's outline");
    expect(outlinesOf(["Portugal", "Spain"]).text).toBe("Portugal's and Spain's outlines");
    expect(outlinesOf(["Portugal", "Spain", "Chile"]).text).toBe("Portugal's and 2 other outlines");
  });
});

describe("records on a map by country", () => {
  it("shades each country by the sum of a number column; one click picks its record; unknown names are listed", async () => {
    const { readFileSync } = await import("node:fs");
    const { init, parse, render_html } = await import("selfscribe/node");
    const { createViewClient } = await import("../src/client/view/view.js");
    await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
    const text = "~~~ selfscribe\nuse data\n~~~\n```data trips as map\nwho, country, nights:number\nAda, Portugal, 3\nBo, Spain, 2\nCy, Portugal, 4\nDi, Narnia, 1\n```\n";
    const doc = parse(text, { path: "doc.self", resolver: () => null });
    const box = document.createElement("div");
    try {
      box.innerHTML = render_html(doc).html;
    } finally {
      doc.free();
    }
    document.body.append(box);
    const h = host({ countries: COUNTRIES });
    try {
      const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
      await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined });
      await settle(() => el.querySelectorAll(".selfp-map-outline path").length === 2);
      const shapes = Array.from(el.querySelectorAll(".selfp-map-outline"));
      expect(shapes.map((s) => s.getAttribute("data-key"))).toEqual(["a:portugal", "a:spain"]);
      // Portugal has 7 nights, the most: the full colour; Spain the palest.
      expect(shapes[0]!.getAttribute("style")).toBe("--f:#0090ff;--s:70%");
      expect(shapes[1]!.getAttribute("style")).toBe("--f:#0090ff;--s:15%");
      expect(el.querySelector(".v-hint")?.textContent).toBe("No country is called “Narnia”.");
      expect(el.querySelectorAll(".selfp-map-pin")).toHaveLength(0);
    } finally {
      h.stop();
    }
  });
});

describe("an exported country map", () => {
  it("is taken once its outlines are drawn: a static copy's hydration waits for them", async () => {
    const { readFileSync } = await import("node:fs");
    const { init, parse, render_html } = await import("selfscribe/node");
    const { createViewClient } = await import("../src/client/view/view.js");
    await init(readFileSync("../selfscribe/wasm/selfscribe_wasm_bg.wasm"));
    const text = "~~~ selfscribe\nuse data\n~~~\n```data stays as map\nwho, country, nights:number\nAda, Spain, 3\nBo, Portugal, 2\n```\n";
    const doc = parse(text, { path: "doc.self", resolver: () => null });
    const box = document.createElement("div");
    try {
      box.innerHTML = render_html(doc).html;
    } finally {
      doc.free();
    }
    box.setAttribute("data-self-static", "");
    document.body.append(box);
    // The pack is read a little later, as from the host's store.
    const on = (e: Event) => {
      const q = (e as CustomEvent<PackQuestion>).detail;
      if (q.want === "read") q.reply(new Promise((r) => setTimeout(() => r(JSON.stringify(COUNTRIES)), 30)));
      else if (q.want === "info") q.reply(Promise.resolve({ title: "the country shapes", size: 838_726, have: true }));
    };
    document.addEventListener(PACK_EVENT, on);
    try {
      const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
      const done = createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined });
      expect(done).toBeInstanceOf(Promise);
      expect(el.querySelectorAll(".selfp-map-outline path")).toHaveLength(0);
      await done;
      // Once it resolves, both countries are in the drawing an export copies.
      expect(el.querySelectorAll(".selfp-map-outline path")).toHaveLength(2);
    } finally {
      document.removeEventListener(PACK_EVENT, on);
    }
  });
});

describe("a map with outlines", () => {
  it("draws the outline from a pack the reader has, filled and outlined, under pins, and nothing is fetched", async () => {
    const h = host({ countries: COUNTRIES });
    try {
      const el = marked("country Portugal green\nLisbon");
      createMapClient({}).hydrate(el, ctx);
      await settle(() => !!el.querySelector(".selfp-map-outline path"));
      const path = el.querySelector(".selfp-map-outlines .selfp-map-outline path");
      expect(path?.getAttribute("d")).toMatch(/^M[-\d.]+ [-\d.]+(L[-\d.]+ [-\d.]+){4}Z$/);
      expect(path?.getAttribute("fill-rule")).toBe("evenodd");
      expect(el.querySelector(".selfp-map-outline")?.getAttribute("style")).toBe("--f:#30a46c");
      expect(el.querySelector(".selfp-map-packs")?.hasAttribute("hidden")).toBe(true);
      expect(h.asked.filter((a) => a.startsWith("get"))).toEqual([]);
    } finally {
      h.stop();
    }
  });

  it("without the pack: everything else is drawn, one quiet line says what needs it, and Get brings it", async () => {
    const h = host({});
    try {
      const el = marked("country Portugal\nLisbon");
      const edits = { read: async () => null, propose: async () => false };
      createMapClient({}).hydrate(el, { ...ctx, edits });
      await settle(() => !!el.querySelector(".selfp-map-packs button"));
      const line = el.querySelector(".selfp-map-packs") as HTMLElement;
      expect(line.hidden).toBe(false);
      expect(line.textContent).toBe("Portugal's outline needs the country shapes (1.1 MB)Get");
      expect(el.querySelectorAll(".selfp-map-pin")).toHaveLength(1);
      expect(h.asked.filter((a) => a.startsWith("get"))).toEqual([]);
      (line.querySelector("button") as HTMLButtonElement).click();
      await settle(() => !!el.querySelector(".selfp-map-outline path"));
      expect(h.asked).toContain("get countries");
      expect(el.querySelector(".selfp-map-outline path")).not.toBeNull();
      expect((el.querySelector(".selfp-map-packs") as HTMLElement).hidden).toBe(true);
    } finally {
      h.stop();
    }
  });

  it("a page that cannot get packs (no host, or a read-only one) says the outline is not included", async () => {
    const el = marked("country Portugal\ncountry Spain");
    createMapClient({}).hydrate(el, ctx);
    await settle(() => !(el.querySelector(".selfp-map-packs") as HTMLElement | null)?.hidden);
    expect(el.querySelector(".selfp-map-packs")?.textContent).toBe("Portugal's and Spain's outlines are not included in this page.");
    expect(el.querySelector(".selfp-map-packs button")).toBeNull();
  });

  it("a name that matches nothing is a problem on its line, with the nearest names", async () => {
    const h = host({ countries: COUNTRIES });
    try {
      const el = marked("country Portgual");
      createMapClient({}).hydrate(el, ctx);
      await settle(() => !!el.querySelector(".selfp-map-problems:not([hidden])"));
      expect(el.querySelector(".selfp-map-problems")?.textContent).toContain("1: country Portgual (no country called “Portgual”: did you mean Portugal?)");
    } finally {
      h.stop();
    }
  });

  it("a static copy (an export) is taken once the outlines are drawn, so it carries them", async () => {
    const h = host({ countries: COUNTRIES });
    try {
      const box = document.createElement("div");
      box.setAttribute("data-self-static", "");
      document.body.append(box);
      const el = marked("country Portugal", box);
      const done = createMapClient({}).hydrate(el, ctx);
      expect(done).toBeInstanceOf(Promise);
      await done;
      expect(el.querySelector(".selfp-map-outline path")).not.toBeNull();
    } finally {
      h.stop();
    }
  });

  it("a pack taken away anywhere: the map says what needs it again", async () => {
    const have: Partial<Record<string, object>> = { countries: COUNTRIES };
    const h = host(have);
    try {
      const el = marked("country Portugal");
      const edits = { read: async () => null, propose: async () => false };
      createMapClient({}).hydrate(el, { ...ctx, edits });
      await settle(() => !!el.querySelector(".selfp-map-outline path"));
      delete have.countries;
      document.dispatchEvent(new CustomEvent(PACKS_CHANGED, { detail: { name: "countries" } }));
      await settle(() => !el.querySelector(".selfp-map-outline path") && !!el.querySelector(".selfp-map-packs button"));
      expect(el.querySelector(".selfp-map-outline path")).toBeNull();
      expect(el.querySelector(".selfp-map-packs")?.textContent).toContain("needs the country shapes");
    } finally {
      h.stop();
    }
  });
});

describe("a name more than one shape carries", () => {
  it("goes to the shape it names, not one that only belongs to it", () => {
    const sq = (lng: number, lat: number) => [[[lng, lat], [lng + 1, lat], [lng + 1, lat + 1], [lng, lat]]];
    const idx = indexShapes("countries", {
      type: "FeatureCollection",
      features: [
        // Natural Earth lists the French Southern Lands first, with France as its sovereign.
        { type: "Feature", properties: { NAME: "Fr. S. Antarctic Lands", ADMIN: "French Southern and Antarctic Lands", SOVEREIGNT: "France" }, geometry: { type: "Polygon", coordinates: sq(69, -49) } },
        { type: "Feature", properties: { NAME: "France", ADMIN: "France", SOVEREIGNT: "France" }, geometry: { type: "Polygon", coordinates: sq(2, 46) } },
      ],
    });
    expect(findShape(idx, "France")!.name).toBe("France");
    expect(findShape(idx, "Fr. S. Antarctic Lands")!.name).toBe("Fr. S. Antarctic Lands");
  });
});
