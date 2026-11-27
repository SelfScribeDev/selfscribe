import { describe, expect, it } from "vitest";
import { parseMap } from "../src/parse.js";

describe("parseMap", () => {
  it("reads places, a centre and a zoom", () => {
    const spec = parseMap("center: 38.7223, -9.1393\nzoom: 13\nCafé on the pier, 38.7075, -9.1364\nThe market, 38.7131, -9.1453\n");
    expect(spec.center).toEqual([38.7223, -9.1393]);
    expect(spec.zoom).toBe(13);
    expect(spec.places).toEqual([
      { name: "Café on the pier", lat: 38.7075, lng: -9.1364 },
      { name: "The market", lat: 38.7131, lng: -9.1453 },
    ]);
    expect(spec.skipped).toEqual([]);
  });

  it("keeps commas in names and lists the lines it could not read", () => {
    const spec = parseMap("Rua Augusta, Lisbon, 38.71, -9.137\nsomewhere\nFar away, 95, 10\n");
    expect(spec.places).toEqual([{ name: "Rua Augusta, Lisbon", lat: 38.71, lng: -9.137 }]);
    expect(spec.skipped).toEqual(["somewhere", "Far away, 95, 10"]);
  });
});
