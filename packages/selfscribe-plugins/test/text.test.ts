import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { escapeRegExp, toBase64, toBase64Url } from "../src/client/text.js";

const read = (f: string): string => readFileSync(new URL(`../src/client/${f}`, import.meta.url), "utf8");

describe("client/text.ts", () => {
  it("imports nothing", () => {
    expect(read("text.ts")).not.toMatch(/^\s*import\s/m);
  });
  // Imported under the old local name, never `const esc = escapeRegExp;`, which (unlike the
  // function declarations it replaced) is not hoisted.
  it("is never re-bound with a const by the files that use it", () => {
    const users = ["lint.ts", "flow-edit.ts", "html.ts", "secret-format.ts"];
    const rebound = users.filter((f) => /^const \w+ = (escapeRegExp|toBase64|toBase64Url);/m.test(read(f)));
    expect(rebound).toEqual([]);
  });
});

describe("escapeRegExp", () => {
  it("matches every special character literally", () => {
    const s = "a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o";
    expect(new RegExp(`^${escapeRegExp(s)}$`).test(s)).toBe(true);
    expect(escapeRegExp("a-b/c")).toBe("a-b/c");
  });
});

describe("toBase64", () => {
  it("encodes bytes, in more than one chunk the same as byte by byte", () => {
    expect(toBase64(new TextEncoder().encode("hello"))).toBe("aGVsbG8=");
    const bytes = new Uint8Array(0x8000 * 2 + 5).map((_, i) => (i * 31) % 256);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    expect(toBase64(bytes)).toBe(btoa(bin));
  });
  it("has a URL-safe form without padding", () => {
    expect(toBase64Url(new Uint8Array([251, 255, 191, 0]))).toBe("-_-_AA");
  });
});
