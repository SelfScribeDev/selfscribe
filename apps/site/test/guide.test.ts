// The guide (docs/guide/*.self): every page is a Selfscribe document on the guide's rulebook,
// it says nothing of a paid tier or of history, its links between pages become links to the
// site's pages, and the addresses of the pages it folded together lead somewhere.

import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';
import { GUIDE_REPLACES, guideRedirects, PAGE_OF_SOURCE, PAGES } from '../src/build/pages.ts';
import { linkPages } from '../src/build/render.ts';

const repo = new URL('../../../', import.meta.url);
const dir = new URL('docs/guide/', repo);
const guide = PAGES.filter((p) => p.group === 'Guide');

describe('the guide', () => {
  test('every page is a .self document on the guide rulebook, and every document is a page', async () => {
    const files = (await readdir(dir)).filter((f: string) => f !== 'guide.self');
    assert.deepEqual(files.filter((f: string) => !f.endsWith('.self')), [], 'every page is a .self document');
    assert.deepEqual(guide.map((p) => p.sources[0]).sort(), files.map((f: string) => `docs/guide/${f}`).sort());
    for (const p of guide) {
      const text = await readFile(new URL(p.sources[0] ?? '', repo), 'utf8');
      assert.match(text, /^~~~ selfscribe\r?\nuse \.\/guide\.self\r?\n~~~\r?\n# /, `${p.sources[0]} starts with the guide's rulebook`);
    }
  });

  test('says nothing of a paid tier, a key or history', async () => {
    const words = [/\bPro\b/, /supporter/i, /licen[cs]e key/i, /pricing/i, /\bno longer\b/i, /\bnot yet\b/i, /\bused to\b/i, /\bnew in\b/i, /\bD\d+\b/];
    for (const f of await readdir(dir)) {
      const text = await readFile(new URL(f, dir), 'utf8');
      for (const word of words) assert.ok(!word.test(text), `${f}: ${word}`);
    }
  });

  test('links between guide pages become links to their pages; examples and code stay', () => {
    const src = [
      '~~~ selfscribe',
      'use ./guide.self',
      '~~~',
      'See [Data](data.self#make-a-form), [the market](market.self) and `[x](data.self)`.',
      '=> [Rules](rules.self) Marks of your own.',
      '',
    ].join('\n');
    const out = linkPages(src, 'docs/guide/x.self', PAGE_OF_SOURCE, null);
    assert.ok(out.startsWith('~~~ selfscribe\nuse ./guide.self\n~~~\n'), 'the rules block is left as written');
    assert.ok(out.includes('[Data](./guide-data.html#make-a-form)'), out);
    assert.ok(out.includes('[the market](market.self)'), 'a link that is no page is an example');
    assert.ok(out.includes('`[x](data.self)`'), 'code is left as written');
    assert.ok(out.includes('=> [Rules](./guide-rules.html) Marks of your own.'), out);
  });

  test('the addresses of pages folded into others lead to pages that exist', () => {
    const ids = new Set(PAGES.map((p) => p.id));
    for (const [old, now] of Object.entries(GUIDE_REPLACES)) {
      assert.ok(!ids.has(old), `${old} is not a page any more`);
      assert.ok(ids.has(now), `${old} leads to ${now}, a page`);
    }
    assert.match(guideRedirects(), /^\/guide-how-to\.html \/guide-writing\.html 301$/m);
    assert.match(guideRedirects(), /^\/guide-sync \/guide-folders\.html 301$/m);
  });
});
