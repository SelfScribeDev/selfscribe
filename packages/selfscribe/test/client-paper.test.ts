import { describe, expect, it } from "vitest";
import { drawPaper, openDocument, PAPER_MAX, paperCell, PaperReader, sealDocument } from "../src/client/paper.js";

/** The same numbers each run. */
function numbers(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

interface Picture {
  px: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A page of 800 x 600 with a coloured box and dark strokes for letters, and the layer over it. */
function page(bytes: Uint8Array, cell: number, dark = false, seed = 0): Picture {
  const width = 800;
  const height = 600;
  const layer = drawPaper(bytes, width / cell, height / cell, seed);
  const px = new Uint8ClampedArray(width * height * 4);
  const r = numbers(5);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const box = x > 100 && x < 400 && y > 200 && y < 300;
      const letter = y % 24 < 9 && x > 90 && x < 700 && r() < 0.3;
      const base = letter ? (dark ? [220, 220, 225] : [30, 30, 40]) : box ? [194, 65, 12] : dark ? [24, 26, 32] : [255, 254, 250];
      // The layer has two pixels a cell each way.
      const q = (Math.floor((y * 2) / cell) * layer.width + Math.floor((x * 2) / cell)) * 4;
      const a = (layer.data[q + 3] as number) / 255;
      for (let c = 0; c < 3; c++) px[(y * width + x) * 4 + c] = Math.round((base[c] as number) * (1 - a) + (layer.data[q + c] as number) * a);
      px[(y * width + x) * 4 + 3] = 255;
    }
  }
  return { px, width, height };
}

function crop(p: Picture, x0: number, y0: number, width: number, height: number): Picture {
  const px = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) px.set(p.px.subarray(((y + y0) * p.width + x0) * 4, ((y + y0) * p.width + x0 + width) * 4), y * width * 4);
  return { px, width, height };
}

/** What a JPEG does to the layer: colour goes, and each pixel is off by a little. */
function smear(p: Picture): Picture {
  const r = numbers(11);
  const px = p.px.slice();
  for (let i = 0; i < px.length; i += 4) {
    const by = Math.round((r() + r() - 1) * 5);
    const light = ((px[i] as number) + (px[i + 1] as number) + (px[i + 2] as number)) / 3;
    for (let c = 0; c < 3; c++) px[i + c] = (p.px[i + c] as number) * 0.5 + light * 0.5 + by;
  }
  return { ...p, px };
}

const read = (p: Picture, reader = new PaperReader()) => reader.add(p.px, p.width, p.height);

const SHORT = "~~~ selfscribe\nuse markdown\n~~~\n# Fish soup\n\nTake 1 kg of whatever came in: çà et là, 魚.\n";
const r = numbers(3);
const LONG = Array.from({ length: 240 }, () => Math.floor(r() * 1e9).toString(36)).join(" ");

describe("a page that carries its document", () => {
  it("packs a name and a text, and gives them back", async () => {
    const bytes = await sealDocument("soup.self", SHORT);
    expect(await openDocument(bytes)).toEqual({ name: "soup.self", text: SHORT });
    expect(await openDocument(Uint8Array.from([9, ...bytes.slice(1)]))).toBeNull();
  });

  it("changes no colour by more than two levels, and every cell's average by one", async () => {
    const layer = drawPaper(await sealDocument("a", SHORT), 48, 48);
    const at = (x: number, y: number, c: number): number => Math.round(((layer.data[(y * layer.width + x) * 4 + c] as number) * 2) / 255);
    for (let y = 0; y < layer.height; y += 2) {
      for (let x = 0; x < layer.width; x += 2) {
        const averages = [0, 1, 2].map((c) => at(x, y, c) + at(x + 1, y, c) + at(x, y + 1, c) + at(x + 1, y + 1, c));
        // The same in red, green and blue: a cell is never tinted.
        expect(averages[0] === 2 || averages[0] === 6).toBe(true);
        expect(averages).toEqual([averages[0], averages[0], averages[0]]);
      }
    }
    for (let i = 0; i < layer.data.length; i += 4) expect(layer.data[i + 3]).toBe(2);
  });

  it("reads through letters that hide a few cells of every square", async () => {
    const bytes = await sealDocument("soup.self", LONG);
    const p = page(bytes, 4);
    // A dark dot over two cells in each square of 8 x 8 but the first few.
    for (let y = 0; y < p.height; y++) for (let x = 64; x < p.width; x++) if (x % 32 >= 8 && x % 32 < 16 && y % 32 >= 8 && y % 32 < 12) p.px.fill(20, (y * p.width + x) * 4, (y * p.width + x) * 4 + 3);
    expect(read(p).bytes).toEqual(bytes);
  });

  it("reads a picture of the page, light and dark, at several sizes", async () => {
    const bytes = await sealDocument("soup.self", LONG);
    const short = await sealDocument("soup.self", SHORT);
    // Larger cells are fewer: the same window then holds a shorter document.
    for (const [cell, dark, sealed] of [[4, false, bytes], [4, true, bytes], [6, false, short], [6, true, short]] as const) {
      const got = read(page(sealed, cell, dark));
      expect({ cell, dark, part: got.part, same: String(got.bytes) === String(sealed) }).toEqual({ cell, dark, part: 1, same: true });
    }
  });

  it("reads a part cut out anywhere, and one that lost its colours to JPEG", async () => {
    const bytes = await sealDocument("soup.self", SHORT);
    const whole = page(bytes, 4);
    expect(read(crop(whole, 213, 91, 330, 250)).bytes).toEqual(bytes);
    expect(read(smear(whole)).bytes).toEqual(bytes);
  });

  it("adds up pictures that show too little each", async () => {
    const bytes = await sealDocument("soup.self", LONG);
    const reader = new PaperReader();
    const first = read(crop(page(bytes, 4), 0, 300, 200, 180), reader);
    expect(first.found).toBe(true);
    expect(first.bytes).toBeNull();
    expect(first.part).toBeGreaterThan(0.1);
    let last = first;
    for (let i = 1; i < 12 && !last.bytes; i++) last = read(crop(page(bytes, 4, false, i * 4099), 0, 300, 200, 180), reader);
    expect(last.bytes).toEqual(bytes);
  });

  it("finds nothing in an ordinary picture", () => {
    const width = 400;
    const height = 300;
    const n = numbers(8);
    const noise = Uint8ClampedArray.from({ length: width * height * 4 }, () => 250 + n() * 5);
    expect(new PaperReader().add(noise, width, height)).toEqual({ found: false, part: 0, bytes: null });
    expect(new PaperReader().add(new Uint8ClampedArray(width * height * 4).fill(255), width, height).found).toBe(false);
  });

  it("says when a document is too long, and keeps cells on the screen's own pixels", () => {
    expect(() => drawPaper(new Uint8Array(PAPER_MAX + 1), 48, 48)).toThrow(RangeError);
    for (const ratio of [1, 1.25, 1.5, 2, 3]) expect((paperCell(ratio) * ratio) % 1).toBeCloseTo(0);
  });
});
