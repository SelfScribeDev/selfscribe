import { beforeAll, describe, expect, it } from 'vitest';
import { previewHtml } from '../src/index.js';
import { mapOffset, type Segment } from '../src/preview.js';
import { engineResult, ready } from './helpers.js';

beforeAll(async () => {
  await ready;
});

describe('previewHtml', () => {
  it('puts the CSS first and wraps each block with its UTF-16 span', () => {
    const src = '~~~ selfscribe\nline ! _ -> p.hot { color: red }\n~~~\n# 😀 Title\n\n! hi\n';
    const r = engineResult(src);
    const html = previewHtml(r);
    expect(html.startsWith(`<style>${r.css}</style>\n`)).toBe(true);
    expect(r.css).toContain('color: red');
    const div = document.createElement('div');
    div.innerHTML = html;
    const blocks = Array.from(div.querySelectorAll<HTMLElement>('.self-block'));
    expect(blocks.map((b) => src.slice(Number(b.dataset['from']), Number(b.dataset['to'])))).toEqual(['# 😀 Title', '! hi']);
    expect(blocks.map((b) => b.innerHTML)).toEqual(r.blocks.map((b) => b.html));
  });

  it('escapes a closing style tag in CSS', () => {
    const r = { ...engineResult('x\n'), css: 'a{}</style><script>' };
    expect(previewHtml(r)).toContain('<style>a{}<\\/style><script></style>');
  });
});

describe('mapOffset (scroll sync)', () => {
  const src: Segment[] = [
    { top: 100, bottom: 200 },
    { top: 300, bottom: 400 },
  ];
  const dst: Segment[] = [
    { top: 50, bottom: 450 },
    { top: 500, bottom: 600 },
  ];
  const m = (y: number) =>
    mapOffset(
      y,
      2,
      (i) => src[i]!,
      (i) => dst[i]!,
    );
  it('keeps the relative position inside a block', () => {
    expect(m(150)).toBe(250);
    expect(m(100)).toBe(50);
  });
  it('interpolates gaps, scales before the first block, and shifts after the last', () => {
    expect(m(250)).toBe(475);
    expect(m(50)).toBe(25);
    expect(m(450)).toBe(650);
  });
  it('round-trips', () => {
    for (const y of [120, 180, 260, 350]) {
      expect(
        mapOffset(
          m(y),
          2,
          (i) => dst[i]!,
          (i) => src[i]!,
        ),
      ).toBeCloseTo(y);
    }
  });
});
