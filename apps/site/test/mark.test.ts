// The site's mark is the app's mark: the same S, ruler marks and pencil (apps/editor/src/ui/brand.tsx).
// The app is not in the public repository: there the comparison has nothing to check.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MARK, MARK_S, markSvg } from '../src/build/layout.ts';

const brandFile = new URL('../../../apps/editor/src/ui/brand.tsx', import.meta.url);

test("the site draws the app's mark", () => {
  assert.match(MARK, new RegExp(MARK_S.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(MARK, /class="mark"/);
  if (!existsSync(brandFile)) return;
  const brand = readFileSync(brandFile, 'utf8');
  assert.ok(brand.includes(`const S = '${MARK_S}'`), 'the S is the same path as the app draws');
  // The pencil's wood and tip, and the tile's corners.
  for (const piece of ['M190 322L100 372L190 422Z', 'M136 352L100 372L136 392Z', 'rx="112"']) {
    assert.ok(brand.includes(piece), `the app's mark has ${piece}`);
    assert.ok(markSvg('a', 'b', 'c', 'd').includes(piece), `the site's mark has ${piece}`);
  }
  for (const [x, h] of [
    [228, 58],
    [288, 32],
    [348, 58],
  ]) {
    assert.ok(brand.includes(`[${x}, ${h}]`), `the app's ruler has a mark at ${x}`);
    assert.ok(MARK.includes(`<rect x="${x}" y="90" width="20" height="${h}"/>`), `the site's ruler has a mark at ${x}`);
  }
});
