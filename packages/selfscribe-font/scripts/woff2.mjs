// Packs a font for the web. Used by make-drawings.mjs and by the site's build.

import { brotliCompressSync, constants } from 'node:zlib';

/** A TrueType file as WOFF2, its tables untransformed. */
export function woff2(ttf) {
  const v = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength);
  const known = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL'];
  const tables = [];
  for (let i = 0; i < v.getUint16(4); i++) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(...ttf.subarray(at, at + 4));
    const offset = v.getUint32(at + 8);
    tables.push({ tag, data: ttf.subarray(offset, offset + v.getUint32(at + 12)) });
  }
  const base128 = (n) => {
    const b = [n & 0x7f];
    while ((n = Math.floor(n / 128))) b.unshift((n & 0x7f) | 0x80);
    return b;
  };
  const directory = [];
  for (const { tag, data } of tables) {
    const id = known.indexOf(tag);
    if (id < 0) throw new Error(`no WOFF2 number for ${tag}`);
    // Version 3 says "as it is" for glyf and loca, 0 for the rest.
    directory.push(id | (tag === 'glyf' || tag === 'loca' ? 3 << 6 : 0), ...base128(data.length));
  }
  const plain = Buffer.concat(tables.map((t) => t.data));
  const packed = brotliCompressSync(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 22, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_SIZE_HINT]: plain.length } });
  const size = 48 + directory.length + packed.length;
  const total = Math.ceil(size / 4) * 4;
  const file = Buffer.alloc(total);
  file.write('wOF2', 0, 'latin1');
  file.writeUInt32BE(0x00010000, 4);
  file.writeUInt32BE(total, 8);
  file.writeUInt16BE(tables.length, 12);
  file.writeUInt32BE(12 + tables.length * 16 + tables.reduce((s, t) => s + Math.ceil(t.data.length / 4) * 4, 0), 16);
  file.writeUInt32BE(packed.length, 20);
  file.writeUInt16BE(1, 24);
  Buffer.from(directory).copy(file, 48);
  packed.copy(file, 48 + directory.length);
  return file;
}
