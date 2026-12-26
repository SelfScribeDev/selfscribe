// The reader page (read.html): built, linked from the navigation, the front page and the
// playground, with its own script and stylesheet, and share links it reads and writes the same
// way the playground does. Run `node scripts/build.ts` first.

import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { before, describe, test } from 'node:test';
import { decodeShare, encodeShare } from '../src/shared/share.ts';
import { decodeShareAsync, encodeShareAsync } from '../src/shared/share-stream.ts';

const dist = new URL('../dist/', import.meta.url);
let read = '';

async function page(name: string): Promise<string> {
  return readFile(new URL(name, dist), 'utf8');
}

describe('the reader page', () => {
  before(async () => {
    read = await page('read.html');
  });

  test('is built with its own script and stylesheet', async () => {
    assert.match(read, /<title>Read a document · Selfscribe<\/title>/);
    assert.match(read, /<main id="main" class="rd" data-state="empty">/);
    assert.match(read, /<textarea id="rd-paste"/);
    assert.match(read, /Nothing leaves your browser\./);
    for (const id of ['rd-go', 'rd-pick', 'rd-file', 'rd-text', 'rd-edit', 'rd-app', 'rd-print', 'rd-reset', 'rd-page', 'rd-source']) assert.match(read, new RegExp(`id="${id}"`), id);
    // Loaded by the page's loader (src/client/load.ts), a classic script that also runs from disk.
    const script = /__ssMain\("(assets\/reader-[\w-]+\.js)"\)<\/script>/.exec(read)?.[1];
    assert.ok(script, 'the reader script');
    assert.ok((await stat(new URL(script, dist))).isFile());
    assert.match(read, /<link rel="stylesheet" href="assets\/reader\.css">/);
    assert.ok((await stat(new URL('assets/reader.css', dist))).isFile());
    // Opens in the app, and every catalog plugin is drawn.
    assert.match(read, /id="rd-app" href="https:\/\/app\.selfscribe\.dev"/);
    const plugins = JSON.parse(/<script type="application\/json" id="rd-plugins">([\s\S]*?)<\/script>/.exec(read)?.[1] ?? '[]') as string[];
    for (const name of ['chart', 'music', 'view']) assert.ok(plugins.includes(name), name);
  });

  test('loads the engine and the plugins without the editor', async () => {
    const script = /__ssMain\("assets\/(reader-[\w-]+\.js)"\)/.exec(read)?.[1] ?? '';
    const js = await readFile(new URL(`assets/${script}`, dist), 'utf8');
    // AMD chunks: what it needs at once in its define list, what it loads later in require([...]).
    const imports = [...js.matchAll(/"\.\/([\w-]+)\.js"/g)].map((m) => m[1] ?? '');
    assert.ok(imports.some((i) => i.startsWith('engine-')), 'the worker client');
    assert.ok(imports.some((i) => i.startsWith('plugins-')), 'the plugins, loaded when needed');
    assert.ok(!imports.some((i) => i.startsWith('editor-')), 'no CodeMirror');
  });

  test('is linked from the navigation, the front page and the playground', async () => {
    const guide = await page('guide-getting-started.html');
    assert.match(guide, /<div class="nav-title">Try<\/div><ul>[\s\S]*?href="playground.html"[\s\S]*?<li><a href="read.html">Read<\/a><\/li>/);
    assert.match(await page('index.html'), /<a class="way" href="read.html">/);
    const playground = await page('playground.html');
    assert.match(playground, /id="pg-read" class="btn pg-read" href="read.html"/);
    assert.match(playground, /id="pg-read-copy"/);
  });

  test('its samples are share links to whole documents', async () => {
    const links = [...read.matchAll(/<a href="read\.html(#s=[\w-]+)" data-sample="([\w-]+)">/g)];
    assert.ok(links.length >= 3, `${links.length} samples`);
    for (const [, hash = '', id = ''] of links) {
      const text = decodeShare(hash);
      assert.equal(text, await readFile(new URL(`../../../examples/${id}.self`, import.meta.url), 'utf8'), id);
    }
  });
});

describe('share links with the browser’s compression streams', () => {
  const texts = ['', '~~~ selfscribe\nuse markdown\n~~~\n# Hi — ünïcödé 😄\n', 'x'.repeat(100_000), 'a\r\nb\n'];

  test('read what the playground writes, and the other way round', async () => {
    for (const t of texts) {
      assert.equal(await decodeShareAsync(encodeShare(t)), t);
      assert.equal(await decodeShareAsync(`#${encodeShare(t)}`), t);
      const mine = await encodeShareAsync(t);
      assert.match(mine, /^s=[A-Za-z0-9_-]*$/);
      assert.equal(decodeShare(mine), t);
    }
  });

  test('bad fragments read as nothing', async () => {
    for (const f of ['', '#', '#other', '#s=%%%', '#s=AAAA', '#s=not base64', '#s=']) assert.equal(await decodeShareAsync(f), null, f);
  });

  test('the examples folder has the samples', async () => {
    const names = await readdir(new URL('../../../examples/', import.meta.url));
    for (const id of ['sales-dashboard', 'folk-tune', 'design-doc']) assert.ok(names.includes(`${id}.self`), id);
  });
});
