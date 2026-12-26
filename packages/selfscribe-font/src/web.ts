// The font for a web page: packed (.woff), and the CSS that uses it.

import { Bytes } from './bytes.js';

/** A .ttf as a .woff, about a third of the size: the same tables, each deflated. */
export async function toWoff(font: Uint8Array): Promise<Uint8Array> {
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const count = v.getUint16(4);
  const tables = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const at = 12 + i * 16;
      const data = font.subarray(v.getUint32(at + 8), v.getUint32(at + 8) + v.getUint32(at + 12));
      const packed = new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      return { tag: v.getUint32(at), sum: v.getUint32(at + 4), size: data.length, data: packed.length < data.length ? packed : data };
    }),
  );
  const whole = (n: number): number => (n + 3) & ~3;
  const start = 44 + count * 20;
  const size = tables.reduce((n, t) => n + whole(t.data.length), start);
  const out = new Bytes().tag('wOFF').u32(v.getUint32(0), size).u16(count, 0).u32(tables.reduce((n, t) => n + whole(t.size), 12 + count * 16)).u16(1, 0).u32(0, 0, 0, 0, 0);
  let at = start;
  for (const t of tables) {
    out.u32(t.tag, at, t.data.length, t.size, t.sum);
    at += whole(t.data.length);
  }
  for (const t of tables) out.bytes(t.data).pad(4);
  return out.done();
}

/** The CSS that uses a font from this package on a web page; with a slider, `--shorter` moves it (0 to 100). */
export function fontCss(family: string, url: string, slider = false): string {
  const name = JSON.stringify(family);
  return `@font-face { font-family: ${name}; src: url(${JSON.stringify(url)}) format("${/\.woff$/.test(url) ? 'woff' : 'truetype'}"); }
.coloured { font-family: ${name}, monospace; font-kerning: none; }
${slider ? '/* How much shorter the text reads: --shorter from 0 (all of it) to 100. */\n.coloured { font-variation-settings: "SHRT" var(--shorter, 0); }\n' : ''}@media (prefers-color-scheme: dark) { .coloured { font-palette: dark; } }
`;
}
