// Whole rulebooks in one font: what the document uses is always in it, and the file is one a
// browser takes (they check every table, and refuse a font with one number out of place).

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { init, parse } from 'selfscribe/node';
import { compileRules } from 'selfscribe-cm6/pattern';
import { compileFont, type FontResult } from '../src/index.js';
import { Shaper } from './shaper.js';

const base = new Uint8Array(readFileSync(new URL('../assets/sans.bin', import.meta.url)));

const TEXT = `~~~ selfscribe
use markdown
use drawings
~~~
# Boat

The hull is {bar 70%} done, weather {stars 4/5}, {switch on}.

{track plan > [build] > launch}

---

Paid {sum 347 + 589 =} for {metric 26.2 miles} by {cover the captain}, **at last**.
`;

function tables(b: Uint8Array): (tag: string) => DataView {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const at = new Map<string, [number, number]>();
  for (let i = 0; i < v.getUint16(4); i++) {
    const e = 12 + i * 16;
    at.set(String.fromCharCode(...b.subarray(e, e + 4)), [v.getUint32(e + 8), v.getUint32(e + 12)]);
  }
  return (tag) => {
    const [o, n] = at.get(tag) as [number, number];
    return new DataView(b.buffer, b.byteOffset + o, n);
  };
}

describe('whole rulebooks in one font', () => {
  let made: FontResult;
  const rules = new Map<number, string>();
  beforeAll(async () => {
    await init();
    const doc = parse(TEXT);
    for (const r of doc.rules) rules.set(r.id, r.pattern);
    made = compileFont({ rules: compileRules(doc.rules, TEXT), palette: doc.palette, classes: doc.classStyles, base, family: 'Full', sample: TEXT, copyright: 'T' });
  }, 60000);

  it('leaves out only drawings the document does not use', () => {
    const left = made.left.map((l) => rules.get(l.id) ?? '');
    expect(left.filter((p) => !/^\{\w+ _\}$/.test(p))).toEqual([]);
    expect(left.filter((p) => TEXT.includes(p.replace('_}', '')))).toEqual([]);
    expect(left.length).toBeGreaterThan(0);
  });

  it('has a box around every shape that holds, and offsets that grow', () => {
    const t = tables(made.bytes);
    const [glyf, loca, head] = [t('glyf'), t('loca'), t('head')];
    const count = t('maxp').getUint16(4);
    const wrong: number[] = [];
    for (let g = 0; g < count; g++) {
      const [from, to] = [loca.getUint32(g * 4), loca.getUint32(g * 4 + 4)];
      if (to < from || to > glyf.byteLength) wrong.push(g);
      if (to <= from) continue;
      const box = [2, 4, 6, 8].map((k) => glyf.getInt16(from + k)) as [number, number, number, number];
      if (box[0] > box[2] || box[1] > box[3]) wrong.push(g);
    }
    expect(wrong).toEqual([]);
    expect(head.getInt16(36)).toBeLessThan(head.getInt16(40));
    expect(head.getInt16(38)).toBeLessThan(head.getInt16(42));
  });

  it('still draws', () => {
    const s = new Shaper(made.bytes);
    const wide = (text: string): number => {
      s.shape(text);
      return s.last.filter((b) => s.advance(b.g) > 0).length;
    };
    // The answer is there: 936 after the sum.
    expect(wide('{sum 347 + 589 =}')).toBeGreaterThan(wide('{sum 347 + 589}'));
  });
});
