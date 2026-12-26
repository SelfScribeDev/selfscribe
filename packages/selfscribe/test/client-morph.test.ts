import { describe, expect, it } from "vitest";
import { matchWords } from "../src/client/morph.js";

const pairs = (a: string, b: string): string[] => {
  const x = a.split(" ");
  const y = b.split(" ");
  return matchWords(x, y).map(([i, j]) => `${x[i]}:${i}>${j}`);
};

describe("matchWords", () => {
  it("pairs the words both sides have, in order, and leaves the marks out", () => {
    expect(pairs("# Harbour fish soup", "Harbour fish soup")).toEqual(["Harbour:1>0", "fish:2>1", "soup:3>2"]);
  });

  it("pairs a repeated word once each, in order", () => {
    expect(pairs("a b a c", "a b a c")).toEqual(["a:0>0", "b:1>1", "a:2>2", "c:3>3"]);
  });

  it("finds nothing in an empty or a different text", () => {
    expect(matchWords([], ["a"])).toEqual([]);
    expect(pairs("one two", "three")).toEqual([]);
  });
});
