// @vitest-environment happy-dom
// Maps (D219): the block's text, the arithmetic, and the map as an editor.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { EditHost, EditRequest, HydrateContext } from "selfscribe/client";
import { distance, fit, formatArea, formatDistance, parseLatLng, parseLength, polygonArea, project, scaleBar, unproject } from "../src/client/map/geo.js";
import { allPlaces, appendLine, fromGeoJSON, lineOf, parseMap, replaceLine, resolve, toGeoJSON, type Pin } from "../src/client/map/parse.js";
import { createMapClient, featuresOf, summary, tileTemplate, OSM_TILES } from "../src/client/map/index.js";
import { geoOf, placeCells, placeOf } from "../src/client/view/model.js";
import { findPlace, placeLabel, searchPlaces } from "../src/client/map/places.js";

const ctx: HydrateContext = { name: "map", root: document, warnOnce: () => undefined };

afterEach(() => {
  document.body.innerHTML = "";
});

const LISBON = [
  "# A weekend in Lisbon",
  "tiles: light",
  "Café on the pier @ 38.7075, -9.1364  orange -- best pastéis in town",
  "The market @ 38.7069, -9.1459",
  "route Walk: Café on the pier -> The market -> 38.7106, -9.1420  blue -- 40 minutes",
  "area Old town: 38.7155, -9.1340 / 38.7130, -9.1265 / 38.7095, -9.1290  green",
  "circle Wifi @ 38.71, -9.13 300m",
  "// a comment",
  "Somewhere vague",
].join("\n");

describe("map text", () => {
  it("reads places, routes, areas, circles, settings and a title, and lists what does not read", () => {
    const m = parseMap(LISBON);
    expect(m.title).toBe("A weekend in Lisbon");
    expect(m.tiles).toBe("light");
    expect(m.items.map((i) => i.type)).toEqual(["pin", "pin", "route", "area", "circle"]);
    expect(m.items[0]).toMatchObject({ label: "Café on the pier", at: [38.7075, -9.1364], color: "orange", note: "best pastéis in town", line: 2 });
    const route = m.items[2]!;
    expect(route.type === "route" && route.points).toEqual([{ ref: "Café on the pier" }, { ref: "The market" }, { at: [38.7106, -9.142] }]);
    expect(route).toMatchObject({ color: "blue", note: "40 minutes" });
    expect(m.items[4]).toMatchObject({ radius: 300, radiusText: "300m" });
    expect(m.problems).toEqual([{ line: 8, text: "Somewhere vague", why: "a place is: Name @ latitude, longitude, or Name @ a city (Porto)" }]);
    expect(allPlaces(m)).toHaveLength(2 + 3 + 3 + 1);
  });

  it("finds a route's pins by name, whatever the case", () => {
    const m = parseMap("Home @ 1, 2\nroute R: home -> 3, 4");
    const r = m.items[1]!;
    expect(r.type === "route" && resolve(m, r.points[0]!)).toEqual([1, 2]);
  });

  it("writes an item back as the line it reads from", () => {
    const m = parseMap(LISBON);
    for (const it of m.items) expect(parseMap(lineOf(it)).items[0]).toMatchObject({ type: it.type, label: it.label, color: it.color, note: it.note });
    expect(lineOf({ ...(m.items[1] as Pin), at: [38.123456789, -9.5] })).toBe("The market @ 38.123457, -9.5");
  });

  it("replaces, removes and appends lines, keeping the file's line ends", () => {
    expect(replaceLine("a\r\nb\r\nc", 1, "B")).toBe("a\r\nB\r\nc");
    expect(replaceLine("a\nb\nc", 1, null)).toBe("a\nc");
    expect(appendLine("a\nb\n", "c")).toBe("a\nb\nc\n");
    expect(appendLine("", "c")).toBe("c");
  });

  it("refuses shapes with too few points, and bad settings", () => {
    const m = parseMap("route R: 1, 2\narea A: 1, 2 / 3, 4\nzoom: 40\ntiles: satellite");
    expect(m.items).toHaveLength(0);
    expect(m.problems.map((p) => p.line)).toEqual([0, 1, 2, 3]);
  });

  it("goes to GeoJSON and back", () => {
    const m = parseMap(LISBON);
    const g = toGeoJSON(m) as { features: { geometry: { type: string } }[] };
    expect(g.features.map((f) => f.geometry.type)).toEqual(["Point", "Point", "LineString", "Polygon", "Point"]);
    const lines = fromGeoJSON(JSON.stringify(g), parseMap(""))!;
    expect(lines[0]).toBe("Café on the pier @ 38.7075, -9.1364");
    expect(lines[2]).toMatch(/^route Walk: 38\.7075, -9\.1364 -> 38\.7069, -9\.1459 -> /);
    expect(lines[3]).toMatch(/^area Old town: .* \/ .* \/ .*$/);
    // Names already on the map are not taken twice.
    expect(fromGeoJSON('{"type":"Point","coordinates":[2,1]}', parseMap("Place 1 @ 0, 0"))).toEqual(["Place 2 @ 1, 2"]);
    expect(fromGeoJSON("not json", parseMap(""))).toBeNull();
  });
});

describe("map arithmetic", () => {
  it("projects and back", () => {
    const [x, y] = project([38.7, -9.1], 12);
    const [lat, lng] = unproject(x, y, 12);
    expect(lat).toBeCloseTo(38.7, 6);
    expect(lng).toBeCloseTo(-9.1, 6);
    expect(project([0, 0], 0)).toEqual([128, 128]);
  });

  it("measures distances and areas", () => {
    // London to Paris, about 344 km.
    expect(distance([51.5074, -0.1278], [48.8566, 2.3522]) / 1000).toBeCloseTo(343.5, 0);
    // A square of about 1.11 km a side at the equator.
    expect(polygonArea([[0, 0], [0, 0.01], [0.01, 0.01], [0.01, 0]]) / 1e6).toBeCloseTo(1.236, 2);
    expect(formatDistance(850)).toBe("850 m");
    expect(formatDistance(4200)).toBe("4.2 km");
    expect(formatDistance(1609.344, "imperial")).toBe("1.0 mi");
    expect(formatArea(5000)).toBe("5,000 m²");
    expect(formatArea(42000)).toBe("4.2 ha");
    expect(formatArea(4.1e6)).toBe("4.1 km²");
  });

  it("reads coordinates and lengths as people write them", () => {
    expect(parseLatLng("38.7, -9.1")).toEqual([38.7, -9.1]);
    expect(parseLatLng("38.7 -9.1")).toEqual([38.7, -9.1]);
    expect(parseLatLng("38.7° N, 9.1° W")).toEqual([38.7, -9.1]);
    expect(parseLatLng("98, 0")).toBeNull();
    expect(parseLength("1.5km")).toBe(1500);
    expect(parseLength("500 ft")).toBeCloseTo(152.4);
    expect(parseLength("far")).toBeNull();
  });

  it("fits a view around places, and gives a round scale", () => {
    const one = fit([[38.7, -9.1]], 600, 400);
    expect(one.zoom).toBe(14);
    const two = fit([[38.70, -9.15], [38.72, -9.12]], 600, 400);
    expect(two.zoom).toBeGreaterThan(12);
    expect(two.center[0]).toBeCloseTo(38.71, 2);
    const s = scaleBar(38.7, 14, "metric");
    expect(s.label).toMatch(/^(100|200|500) m$/);
    expect(s.width).toBeGreaterThan(30);
  });

  it("only uses https tile servers with all three placeholders", () => {
    expect(tileTemplate("https://tiles.example.org/{z}/{x}/{y}.png")).toBe("https://tiles.example.org/{z}/{x}/{y}.png");
    expect(tileTemplate("http://tiles.example.org/{z}/{x}/{y}.png")).toBe(OSM_TILES);
    expect(tileTemplate("https://tiles.example.org/{z}/{x}.png")).toBe(OSM_TILES);
  });
});

describe("records on a map", () => {
  const col = (name: string) => ({ name, type: "text" as const });
  it("finds lat and lng columns, or one column of both", () => {
    expect(geoOf([col("name"), col("Latitude"), col("lon")])).toEqual({ lat: 1, lng: 2 });
    expect(geoOf([col("name"), col("where")])).toEqual({ both: 1 });
    expect(geoOf([col("name"), col("city")])).toBeNull();
  });

  it("finds place columns inside longer names, and a column by its values", () => {
    expect(geoOf([col("name"), col("Latitude (deg)"), col("Longitude (deg)")])).toEqual({ lat: 1, lng: 2 });
    expect(geoOf([col("start_lat"), col("start_lon")])).toEqual({ lat: 0, lng: 1 });
    // "Platform" holds "lat" but not as a word.
    expect(geoOf([col("Platform"), col("Plonk")])).toBeNull();
    expect(geoOf([col("name"), col("spot")], [["Pier", "38.7, -9.1"], ["Castle", "38.71, -9.13"]])).toEqual({ both: 1 });
    expect(geoOf([col("name"), col("spot")], [["Pier", "38.7, -9.1"], ["Castle", "uptown"]])).toBeNull();
  });

  it("reads a map's layers of records", () => {
    const m = parseMap("layer visits by who\nlayer places.csv\nPier @ 1, 1");
    expect(m.layers).toEqual([{ line: 0, name: "visits", by: "who" }, { line: 1, name: "places.csv", by: null }]);
    expect(m.items).toHaveLength(1);
  });

  it("reads a record's place and writes a new one", () => {
    expect(placeOf({ lat: 0, lng: 1 }, ["38.7", "-9.1"])).toEqual([38.7, -9.1]);
    expect(placeOf({ lat: 0, lng: 1 }, ["", "-9.1"])).toBeNull();
    expect(placeOf({ both: 0 }, ["38.7, -9.1"])).toEqual([38.7, -9.1]);
    expect(placeOf({ both: 0 }, ["Lisbon"])).toBeNull();
    expect(placeCells({ lat: 2, lng: 3 }, [38.12345678, -9])).toEqual([[2, "38.123457"], [3, "-9"]]);
    expect(placeCells({ both: 1 }, [1.5, 2])).toEqual([[1, "1.5, 2"]]);
  });
});

describe("map block", () => {
  function marked(text: string): HTMLElement {
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "map");
    el.textContent = text;
    document.body.append(el);
    return el;
  }

  it("draws a read-only map with a summary, chips and no drawing tools", () => {
    const el = marked(LISBON);
    createMapClient({}).hydrate(el, ctx);
    expect(el.querySelector(".selfp-map-title")?.textContent).toBe("A weekend in Lisbon");
    expect(el.querySelector(".selfp-map-sum")?.textContent).toBe("2 places · a route of 1.4 km · an area of 16 ha · 1 circle");
    expect(parseMap(LISBON).layers).toEqual([]);
    expect(el.querySelectorAll(".selfp-map-chip")).toHaveLength(5);
    expect(el.querySelector('[data-tool="pin"]')).toBeNull();
    expect(el.querySelector(".selfp-map-problems")?.textContent).toContain("Somewhere vague");
    // No street pictures until the reader asks.
    expect(el.querySelector(".selfp-map-consent")?.hasAttribute("hidden")).toBe(false);
    // Asked in a strip under the map, not over its pins.
    expect(el.querySelector(".selfp-map-consent")?.closest(".selfp-map-view")).toBeNull();
    expect(el.querySelector(".selfp-map-view")?.nextElementSibling?.classList.contains("selfp-map-consent")).toBe(true);
    expect(el.querySelectorAll("img.selfp-map-tile")).toHaveLength(0);
  });

  it("gives every thing a feature, with movable points only where the text has coordinates", () => {
    const f = featuresOf(parseMap(LISBON), true);
    expect(f.map((x) => x.kind)).toEqual(["pin", "pin", "route", "area", "circle"]);
    expect(f[2]!.movable).toEqual([false, false, true]);
    expect(f[0]!.color).toBe("#f76b15");
    expect(summary(parseMap("A @ 1, 1"), "metric")).toBe("1 place");
  });

  it("adds a place where the map is clicked, with the Place tool, as one change to the text", async () => {
    let text = "Intro\n\n```map\nHome @ 38.7, -9.1\n```\n";
    const requests: EditRequest[] = [];
    const edits: EditHost = {
      read: async () => text,
      propose: async (_el, req) => {
        requests.push(req);
        const c = req.changes[0]!;
        const bytes = new TextEncoder().encode(text);
        const dec = new TextDecoder();
        if (dec.decode(bytes.subarray(c.from, c.to)) !== c.expect) return false;
        text = dec.decode(bytes.subarray(0, c.from)) + c.insert + dec.decode(bytes.subarray(c.to));
        return true;
      },
    };
    const el = marked("Home @ 38.7, -9.1\n");
    createMapClient({}).hydrate(el, { ...ctx, edits });
    (el.querySelector('[data-tool="pin"]') as HTMLButtonElement).click();
    const view = el.querySelector(".selfp-map-view") as HTMLElement;
    view.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 60, pointerId: 1, button: 0 }));
    view.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: 50, clientY: 60, pointerId: 1, button: 0 }));
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]!.label).toBe("Map: add a place");
    expect(text).toMatch(/```map\nHome @ 38\.7, -9\.1\nPlace 1 @ -?\d+(\.\d+)?, -?\d+(\.\d+)?\n```/);
    // The new place is picked, and its name is ready to change.
    await vi.waitFor(() => expect((el.querySelector(".selfp-map-in-name") as HTMLInputElement | null)?.value).toBe("Place 1"));
    const name = el.querySelector(".selfp-map-in-name") as HTMLInputElement;
    name.value = "Bakery";
    name.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(text).toMatch(/\nBakery @ /);
    // Delete from the strip.
    (el.querySelector(".selfp-map-in-del") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(requests).toHaveLength(3));
    expect(text).toBe("Intro\n\n```map\nHome @ 38.7, -9.1\n```\n");
  });

  it("renames a pin and the routes that go through it follow", async () => {
    let text = "```map\nA @ 1, 1\nB @ 2, 2\nroute R: A -> B\n```";
    const edits: EditHost = {
      read: async () => text,
      propose: async (_el, req) => {
        const c = req.changes[0]!;
        const bytes = new TextEncoder().encode(text);
        const dec = new TextDecoder();
        text = dec.decode(bytes.subarray(0, c.from)) + c.insert + dec.decode(bytes.subarray(c.to));
        return true;
      },
    };
    const el = marked("A @ 1, 1\nB @ 2, 2\nroute R: A -> B");
    createMapClient({}).hydrate(el, { ...ctx, edits });
    (el.querySelectorAll(".selfp-map-chip")[0] as HTMLButtonElement).click();
    const name = el.querySelector(".selfp-map-in-name") as HTMLInputElement;
    name.value = "Home";
    name.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(text).toBe("```map\nHome @ 1, 1\nB @ 2, 2\nroute R: Home -> B\n```"));
  });
});

describe("places by name (D227)", () => {
  it("finds built-in places in any case and spelling, a country after a comma", () => {
    expect(findPlace("Porto")?.at).toEqual([41.1579, -8.6291]);
    expect(findPlace("sao paulo")?.name).toBe("São Paulo");
    expect(findPlace("NYC")?.name).toBe("New York");
    expect(findPlace("Córdoba, Argentina")?.at[0]).toBeLessThan(0);
    expect(findPlace("Córdoba")?.country).toBe("Spain");
    expect(findPlace("Portugal")?.kind).toBe("country");
    expect(findPlace("Nowhere-on-earth")).toBeNull();
    expect(searchPlaces("lis").map(placeLabel)[0]).toBe("Lisbon, Portugal");
    expect(searchPlaces("port").map((p) => p.name).slice(0, 3)).toEqual(["Porto", "Port Louis", "Portland"]);
  });

  it("puts pins, routes, circles and the centre at places by name, and keeps the names", () => {
    const m = parseMap("center: Lisbon\nLunch @ Porto  red -- grilled sardines\nFaro\nHotel @ Lunch\nroute Down: Porto -> Coimbra -> Lisbon\ncircle Near @ Faro 5km\nOops @ Atlantis");
    expect(m.center).toEqual([38.7223, -9.1393]);
    expect(m.zoom).toBe(12);
    const pins = m.items.filter((i): i is Pin => i.type === "pin");
    expect(pins.map((p) => [p.label, p.at])).toEqual([
      ["Lunch", [41.1579, -8.6291]],
      ["Faro", [37.0194, -7.9304]],
      ["Hotel", [41.1579, -8.6291]],
    ]);
    const route = m.items.find((i) => i.type === "route");
    expect(route && "points" in route ? route.points.map((p) => resolve(m, p)) : null).toEqual([
      [41.1579, -8.6291],
      [40.2033, -8.4103],
      [38.7223, -9.1393],
    ]);
    expect(m.items.find((i) => i.type === "circle")).toMatchObject({ at: [37.0194, -7.9304], radius: 5000 });
    expect(m.problems.map((p) => p.line)).toEqual([6]);
    expect(m.problems[0]?.why).toContain("no place called “Atlantis”");
    // Written back: a pin still at its place keeps the name; moved, it becomes numbers.
    expect(lineOf(pins[0]!)).toBe("Lunch @ Porto  red -- grilled sardines");
    expect(lineOf(pins[1]!)).toBe("Faro");
    expect(lineOf({ ...pins[0]!, at: [41.15, -8.6] })).toBe("Lunch @ 41.15, -8.6  red -- grilled sardines");
    // A country as the centre opens wider.
    expect(parseMap("center: Japan").zoom).toBe(5);
  });
});
