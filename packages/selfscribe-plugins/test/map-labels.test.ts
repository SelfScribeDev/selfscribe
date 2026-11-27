// @vitest-environment happy-dom
// Maps read on a phone (D219, D220): names kept inside the map and thinned when they would
// overlap, a fit that leaves room for them, trails that say their order with arrows and no
// floating word, and a small button to ask for the street pictures.

import { afterEach, describe, expect, it } from "vitest";
import { fit, project } from "../src/client/map/geo.js";
import { MapView, type Feature } from "../src/client/map/render.js";
import { consentParts } from "../src/client/map/consent.js";
import { homeBox } from "../src/client/map/outlines.js";

afterEach(() => {
  document.body.innerHTML = "";
});

/** A map 330 pixels wide (a phone), drawn at once. */
function mapOf(features: Feature[], width = 330): { view: MapView; root: HTMLElement } {
  const holder = document.createElement("div");
  document.body.append(holder);
  const view = new MapView(document, { height: 300, units: "metric", tiles: "none", tileUrl: "", attribution: "", camera: null, label: "Map" });
  view.mount(holder);
  Object.defineProperty(view.root, "clientWidth", { configurable: true, get: () => width });
  (view as unknown as { width: number }).width = width;
  view.setFeatures(features, true);
  (view as unknown as { paint(): void }).paint();
  return { view, root: view.root };
}

const pin = (key: string, label: string, at: [number, number]): Feature => ({ key, kind: "pin", label, color: "#0090ff", points: [at] });

describe("names on a map", () => {
  it("fits with room at the sides for the names: a wider side pad shows less", () => {
    const pts: [number, number][] = [
      [38.7, -9.2],
      [38.72, -9.1],
    ];
    expect(fit(pts, 330, 300, 48, 17, 120).zoom).toBeLessThan(fit(pts, 330, 300, 48, 17, 48).zoom);
  });

  it("keeps every shown name inside the map; one with no room is thinned, not cut", () => {
    const { view, root } = mapOf([pin("a", "Brief the mark-boat marshals", [38.71, -9.2]), pin("b", "Book the crane for haul-out", [38.71, -9.1]), pin("c", "Set up the tea tent", [38.7101, -9.15]), pin("d", "Prize giving", [38.7102, -9.1501])]);
    const labels = Array.from(root.querySelectorAll<SVGTextElement>("text.selfp-map-label"));
    expect(labels).toHaveLength(4);
    for (const t of labels) {
      if (t.classList.contains("is-crowded")) continue;
      const x = Number(t.getAttribute("x"));
      const g = t.parentElement as Element;
      const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g.getAttribute("transform") ?? "");
      const ox = m ? Number(m[1]) : 0;
      const w = view.labelWidth(t.textContent ?? "");
      const left = t.classList.contains("is-left") ? ox + x - w : t.classList.contains("is-mid") ? ox + x - w / 2 : ox + x;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + w).toBeLessThanOrEqual(330);
    }
    // Two pins almost on top of each other: one of the names is thinned.
    expect(labels.filter((t) => t.classList.contains("is-crowded")).length).toBeGreaterThan(0);
  });

  it("a picked thing's name is always shown, pulled inside the map", () => {
    const { view, root } = mapOf([pin("a", "A very long name for a place by the edge", [38.71, -9.2]), pin("b", "B", [38.71, -9.1])]);
    view.select("a");
    (view as unknown as { paint(): void }).paint();
    const t = root.querySelector('[data-key="a"] text.selfp-map-label') as SVGTextElement;
    expect(t.classList.contains("is-crowded")).toBe(false);
  });
});

describe("a trail", () => {
  it("says its order with arrowheads in its colour, and no word floats on it", () => {
    const { root } = mapOf([
      { key: "path:todo", kind: "route", label: "", color: "#8b8d98", path: true, points: [[38.70, -9.20], [38.72, -9.15], [38.70, -9.10]] },
      pin("a", "Start", [38.70, -9.2]),
    ]);
    const trail = root.querySelector('[data-key="path:todo"]') as Element;
    expect(trail.querySelectorAll(".selfp-map-arrow").length).toBe(2);
    expect(trail.querySelector("text")).toBeNull();
    expect(trail.getAttribute("style")).toContain("--f:#8b8d98");
    void project;
  });
});

describe("asking for the street pictures", () => {
  it("is one button naming the host, with the sentence beside it", () => {
    let shown = 0;
    const [button, sentence] = consentParts(document, "tile.openstreetmap.org", () => shown++);
    expect((button as HTMLElement).getAttribute("aria-label")).toBe("Show the street map from tile.openstreetmap.org");
    expect((button as HTMLElement).textContent).toBe("Show the street map");
    expect((sentence as HTMLElement).className).toBe("selfp-map-consent-more");
    (button as HTMLElement).click();
    expect(shown).toBe(1);
  });
});

describe("an outline with far parts", () => {
  it("fits its largest part and the parts near it, not one an ocean away", () => {
    const sq = (lat: number, lng: number, s: number): [number, number][] => [[lat, lng], [lat, lng + s], [lat + s, lng + s], [lat + s, lng], [lat, lng]];
    // France, Corsica beside it, French Guiana far off.
    const e = { name: "france", names: ["France"], country: "", rings: [sq(4, -54, 2), sq(42, -4, 8), sq(41.5, 8.5, 1)], box: [2, -54, 51, 9.5] as [number, number, number, number] };
    expect(homeBox(e)).toEqual([[41.5, -4], [50, 9.5]]);
  });
});
