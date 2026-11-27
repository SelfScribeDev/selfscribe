// The palette on the editor's own text (D129): hosts show rules outside the document's page
// (hybrid mode styles the source lines), where `var(--name)` needs the same custom properties
// the engine puts on `.self-doc`.

import type { Text } from '@codemirror/state';
import type { PaletteEntry } from 'selfscribe';
import { isFullFormLine, isPaletteLine, styleSpans } from './assist.js';
import { hueName } from './colour.js';
import { findRulesBlock } from './rulesblock.js';

/** `--name: value; --name: light-dark(value, dark)` for every entry, as the engine writes them. */
export function paletteDeclarations(palette: readonly Pick<PaletteEntry, 'name' | 'value' | 'dark'>[]): string {
  const out: string[] = [];
  for (const e of palette) {
    out.push(`--${e.name}: ${e.value}`);
    if (e.dark) out.push(`--${e.name}: light-dark(${e.value}, ${e.dark})`);
  }
  // `--on-NAME`: text that reads on the colour, as the engine writes it (render/css.rs).
  for (const e of palette) {
    if (palette.some((o) => o.name === `on-${e.name}`)) continue;
    const light = onColour(e.value);
    if (!light) continue;
    const dark = e.dark ? onColour(e.dark) : light;
    if (dark === null) continue;
    out.push(dark === light ? `--on-${e.name}: ${light}` : `--on-${e.name}: light-dark(${light}, ${dark})`);
  }
  return out.join('; ');
}

/** Near-black or white, whichever reads better on `value` (a hex or `rgb()` colour); else null. */
export function onColour(value: string): string | null {
  const rgb = parseRgb(value.trim());
  if (!rgb) return null;
  const lin = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  return (l + 0.05) / 0.059 >= 1.05 / (l + 0.05) ? '#16181d' : '#ffffff';
}

function parseRgb(v: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(v)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
  }
  const m = /^rgba?\(([^)]*)\)$/i.exec(v);
  const parts = m?.[1]?.split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
  return parts && parts.length === 3 && parts.every((n) => Number.isFinite(n)) ? (parts as [number, number, number]) : null;
}

/** What `makePalette` did: the rules block's new text over [from, to), and the names it made. */
export interface PaletteEdit {
  from: number;
  to: number;
  insert: string;
  names: { name: string; colour: string; uses: number }[];
}

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;

/** `#abc` and `#AABBCC` as `#aabbcc`, so the same colour written two ways counts once. */
function normalHex(h: string): string {
  const s = h.slice(1).toLowerCase();
  return `#${s.length <= 4 ? [...s].map((c) => c + c).join('') : s}`;
}

/**
 * "Make a palette from repeated colours": every hex colour the rules' CSS uses twice or more
 * gets a palette entry named after its hue (`red`, `blue-2`…) and each use becomes
 * `var(--name)`. The palette goes after the `use` lines, or into an existing `palette` block.
 * Null when there is nothing to name. One edit of the rules block, so it is one undo step.
 */
export function makePalette(doc: Text): PaletteEdit | null {
  const block = findRulesBlock(doc);
  if (!block || block.bodyTo <= block.bodyFrom) return null;
  const first = doc.lineAt(block.bodyFrom).number;
  const last = doc.lineAt(block.bodyTo - 1).number;
  const hits: { at: number; len: number; hex: string }[] = [];
  const taken = new Set<string>();
  let afterUse = -1;
  let paletteEnd = -1;
  for (let n = first; n <= last; n++) {
    const line = doc.line(n);
    const text = line.text;
    if (/^use\s/.test(text)) afterUse = n;
    const entry = isPaletteLine(doc, n);
    if (entry || /^palette(\s|$)/.test(text)) {
      const name = entry ? /^\s+(\S+)/.exec(text)?.[1] : /^palette\s+(\S+)/.exec(text)?.[1];
      if (name) taken.add(name);
      if (entry || /^palette\s*(#.*)?$/.test(text.trimEnd())) paletteEnd = n;
      continue;
    }
    const full = isFullFormLine(doc, n);
    // An editor hint (`editor colour #…`) takes a plain colour, never var().
    if (full && /^\s+editor\s/.test(text)) continue;
    for (const [a, z] of styleSpans(text, full)) {
      const part = text.slice(a, z);
      for (const m of part.matchAll(HEX)) {
        if (m.index === undefined) continue;
        hits.push({ at: line.from + a + m.index, len: m[0].length, hex: normalHex(m[0]) });
      }
    }
  }
  const counts = new Map<string, number>();
  for (const h of hits) counts.set(h.hex, (counts.get(h.hex) ?? 0) + 1);
  const repeated = [...counts].filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1]);
  if (repeated.length === 0) return null;
  const names = new Map<string, string>();
  const made: PaletteEdit['names'] = [];
  for (const [hex, uses] of repeated) {
    const base = hueName(hex);
    let name = base;
    for (let k = 2; taken.has(name); k++) name = `${base}-${k}`;
    taken.add(name);
    names.set(hex, name);
    made.push({ name, colour: hex, uses });
  }
  const width = Math.max(...made.map((m) => m.name.length)) + 2;
  const entries = made.map((m) => `  ${m.name.padEnd(width)}${m.colour}`);
  // Where the palette goes: the end of an existing palette block, else after the `use` lines,
  // else the top of the rules block.
  const nl = doc.line(first).text.endsWith('\r') ? '\r\n' : '\n';
  let insertAt: number;
  let text: string;
  if (paletteEnd > 0) {
    insertAt = doc.line(paletteEnd).to;
    text = `${nl}${entries.join(nl)}`;
  } else {
    insertAt = afterUse > 0 ? doc.line(afterUse).to : block.bodyFrom;
    const head = `# ---- Colours: each is named once and used as var(--name) --------------------${nl}palette${nl}${entries.join(nl)}`;
    text = afterUse > 0 ? `${nl}${head}` : `${head}${nl}`;
  }
  // Rebuild the block's body with the uses replaced and the palette inserted.
  const edits = [...hits.filter((h) => names.has(h.hex)).map((h) => ({ from: h.at, to: h.at + h.len, insert: `var(--${names.get(h.hex) as string})` })), { from: insertAt, to: insertAt, insert: text }].sort((x, y) => x.from - y.from);
  let out = '';
  let pos = block.bodyFrom;
  for (const e of edits) {
    out += doc.sliceString(pos, e.from) + e.insert;
    pos = e.to;
  }
  out += doc.sliceString(pos, block.bodyTo);
  return { from: block.bodyFrom, to: block.bodyTo, insert: out, names: made };
}
