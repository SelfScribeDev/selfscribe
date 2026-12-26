// The fonts page: every drawing the engine knows has a card, its font is on the site, and the
// download holds them all.

import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import { DRAWINGS } from 'selfscribe-font';
import { GROUPS } from '../src/build/fonts-page.ts';

const dist = new URL('../dist/', import.meta.url);

test('every drawing has one card', () => {
  const shown = GROUPS.flatMap((g) => g.names);
  assert.deepEqual([...shown].sort(), DRAWINGS.map((d) => d.name).sort());
});

test('every page can use the drawing fonts, and each is there', async () => {
  const css = await readFile(new URL('assets/draw.css', dist), 'utf8');
  const files = [...css.matchAll(/url\("\.\/(draw\/[\w-]+\.woff2)"\)/g)].map((m) => m[1] ?? '');
  const there = new Set((await readdir(new URL('assets/draw/', dist))).map((f) => `draw/${f}`));
  assert.ok(files.length >= DRAWINGS.length);
  assert.deepEqual(files.filter((f) => !there.has(f)), []);
  for (const page of ['index.html', 'fonts.html', 'guide-rules.html', 'playground.html', 'read.html']) assert.match(await readFile(new URL(page, dist), 'utf8'), /href="assets\/draw\.css"/, page);
  const pack = Object.keys(unzipSync(await readFile(new URL('assets/selfscribe-drawings.zip', dist))));
  assert.deepEqual([...pack].sort(), ['OFL.txt', 'draw.css', ...files].sort());
});
