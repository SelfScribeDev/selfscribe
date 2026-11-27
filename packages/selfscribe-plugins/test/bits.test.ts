// @vitest-environment happy-dom
// `bits`: fields and their widths, laid into rows with the numbers above.

import { describe, expect, it } from "vitest";
import { createBitsClient, parseBits } from "../src/client/bits.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createBitsClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const ipv4 = "# IPv4 header\nVersion: 4\nIHL: 4 | header length in words\nType of service: 8\n> Total length: 16\nIdentification: 16\nReserved: 1\nDon't fragment: 1\nMore fragments: 1\nFragment offset: 13";

describe("bits", () => {
  it("reads names, widths, notes, a lit field and a title, and lays them in rows of 32", () => {
    const b = parseBits(ipv4);
    expect(b.problems).toEqual([]);
    expect(b.title).toBe("IPv4 header");
    expect([b.unit, b.row, b.total]).toEqual(["bit", 32, 64]);
    expect(b.fields.map((f) => f.width)).toEqual([4, 4, 8, 16, 16, 1, 1, 1, 13]);
    expect(b.fields[1]?.note).toBe("header length in words");
    expect(b.fields.filter((f) => f.lit).map((f) => f.name)).toEqual(["Total length"]);
    expect(b.rows.map((r) => [r.offset, r.segs.map((s) => s.start)])).toEqual([
      [0, [0, 4, 8, 16]],
      [32, [0, 16, 17, 18, 19]],
    ]);
  });

  it("carries a field over the end of a row, and counts in bytes when told", () => {
    const b = parseBits("row 16\nMagic: 12\nLength: 2 bytes");
    // 12 bits leave 4 in the row; the 16-bit length takes them and 12 of the next.
    expect(b.rows.map((r) => r.segs.map((s) => [s.span, s.openLeft, s.openRight]))).toEqual([
      [[12, false, false], [4, false, true]],
      [[12, true, false]],
    ]);
    const f = parseBits("bytes\nSignature: 8\nWidth: 4\nHeight: 32 bits\nFlags: 4 bits");
    expect([f.unit, f.row]).toEqual(["byte", 16]);
    expect(f.fields.map((x) => x.width)).toEqual([8, 4, 4, 1]);
    expect(f.problems[0]?.message).toContain('"Flags" is not a whole number of bytes');
  });

  it("draws many whole rows of one field as one row that says how many", () => {
    const b = parseBits("Header: 32\nPayload: 256");
    expect(b.rows.map((r) => [r.offset, r.skip])).toEqual([[0, 0], [32, 0], [64, 6], [256, 0]]);
    expect(b.total).toBe(288);
    const el = draw("Header: 32\nPayload: 256");
    expect(el.querySelector(".selfp-bt-row.is-skip .selfp-bt-note")?.textContent).toBe("192 bits more");
  });

  it("fills the rest of a row for a field of no set width, and stops counting after it", () => {
    const b = parseBits("Type: 8\nOptions: variable\nData: 16");
    expect(b.open).toBe(true);
    expect(b.total).toBe(8);
    expect(b.rows.map((r) => r.offset)).toEqual([0, null]);
    expect(b.rows[0]?.segs[1]).toMatchObject({ start: 8, span: 24, openRight: true });
    const el = draw("Type: 8\nOptions: variable\nData: 16");
    expect(el.querySelectorAll(".selfp-bt-row")[1]?.querySelectorAll(".selfp-bt-num")).toHaveLength(0);
    expect(el.querySelector(".selfp-bt-foot")?.textContent).toBe("8 bits, 1 byte before the part of no set length.");
  });

  it("says what it could not read and still draws the rest", () => {
    const b = parseBits("  Version :  4  \nChecksum\nTTL: eight\nrow 500\nFlags: 3 bits");
    expect(b.fields.map((f) => [f.name, f.width])).toEqual([["Version", 4], ["Flags", 3]]);
    expect(b.problems.map((p) => p.line)).toEqual([2, 3, 4]);
    expect(b.problems[0]?.message).toContain('("Checksum" has no width after a colon)');
    expect(b.problems[1]?.message).toContain('"eight" is not a width');
    expect(b.problems[2]?.message).toBe("a row can hold 1 to 128, not 500");
    const el = draw("Version: 4\nChecksum");
    expect(el.querySelector(".selfp-problem")?.textContent).toContain("Line 2:");
  });

  it("draws each field across its columns with the numbers where fields begin", () => {
    const el = draw(ipv4);
    expect(el.querySelector(".selfp-cap")?.textContent).toBe("IPv4 header");
    const first = el.querySelector(".selfp-bt-row") as Element;
    expect(Array.from(first.querySelectorAll<HTMLElement>(".selfp-bt-field")).map((c) => c.style.gridColumn)).toEqual(["1 / span 4", "5 / span 4", "9 / span 8", "17 / span 16"]);
    expect(texts(first, ".selfp-bt-num")).toEqual(["0", "4", "8", "16"]);
    // The last row ends with where the whole ends; on a phone, numbers one bit apart are thinned.
    const second = el.querySelectorAll(".selfp-bt-row")[1] as Element;
    expect(texts(second, ".selfp-bt-num")).toEqual(["32", "48", "49", "50", "51", "64"]);
    expect(texts(second, ".selfp-bt-num.is-crowd")).toEqual(["49", "51"]);
    expect(el.querySelectorAll(".selfp-bt-field.is-lit")).toHaveLength(1);
    expect(el.querySelector(".selfp-bt-foot")?.textContent).toBe("64 bits, 8 bytes in all.");
  });

  it("gives narrow fields a letter named in a key, and says each field in words", () => {
    const el = draw(ipv4);
    const cells = Array.from(el.querySelectorAll(".selfp-bt-field"));
    const tagged = cells.filter((c) => c.classList.contains("is-tagged")).map((c) => c.querySelector(".selfp-bt-tag")?.textContent);
    expect(tagged).toEqual(["a", "b", "c"]);
    // Version fits on a page but not on a phone: it gets the next letter, keyed on a phone only.
    expect(cells[0]?.classList.contains("is-squeeze")).toBe(true);
    expect(cells[0]?.querySelector(".selfp-bt-tag")?.textContent).toBe("d");
    expect(texts(el, ".selfp-bt-keyitem:not(.is-phone)")).toEqual(["aReserved", "bDon't fragment", "cMore fragments"]);
    expect(texts(el, ".selfp-bt-keyitem.is-phone")).toEqual(["dVersion", "IHLheader length in words"]);
    expect(cells[5]?.getAttribute("aria-label")).toBe("Reserved: 1 bit, bit 48");
    expect(cells[1]?.getAttribute("aria-label")).toBe("IHL: 4 bits, bits 4 to 7. header length in words");
    expect(el.querySelector(".selfp-bt-wrap")?.getAttribute("aria-label")).toBe("IPv4 header: 9 fields, 64 bits");
  });

  it("leaves text with no fields alone", () => {
    const el = draw("Just a sentence about packets.");
    expect(el.classList.contains("selfp-bits")).toBe(false);
    expect(el.textContent).toBe("Just a sentence about packets.");
  });
});
