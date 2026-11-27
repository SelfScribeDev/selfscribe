// Where releases and updates are (tools/release.json, docs/RELEASING.md): the desktop app's
// update addresses, the site's redirect and the links to source files all agree with it.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { LATEST_JSON, redirects, RELEASES_REPO, SOURCE_URL, UPDATES_URL } from '../src/build/release.ts';
import { linkPages } from '../src/build/render.ts';

const repo = new URL('../../../', import.meta.url);
// The desktop app is not in the public repository: there the first test has nothing to check.
const tauriFile = new URL('apps/desktop/src-tauri/tauri.conf.json', repo);
const tauri = existsSync(tauriFile) ? (JSON.parse(readFileSync(tauriFile, 'utf8')) as { plugins: { updater: { endpoints: string[] } } }) : null;

describe('releases and updates', () => {
  test('the desktop app asks the site first, then the latest release on GitHub', () => {
    if (!tauri) return;
    assert.deepEqual(tauri.plugins.updater.endpoints, [UPDATES_URL, LATEST_JSON]);
    assert.equal(LATEST_JSON, `https://github.com/${RELEASES_REPO}/releases/latest/download/latest.json`);
  });

  test("the site's update address leads to the latest release", () => {
    assert.equal(redirects(), `/update/latest.json ${LATEST_JSON} 302\n`);
    assert.equal(redirects('https://elsewhere.example'), '', 'an update address on another host needs no redirect here');
  });

  test('while the source is private, a link to a source file is its text alone', () => {
    const md = 'See [the plugins](../packages/selfscribe-plugins/src/catalog.ts) and [rules](rules.md), and ![a picture](../images/a.png).';
    const pageOf = new Map([['docs/guide/rules.md', 'guide-rules.html']]);
    const closed = linkPages(md, 'docs/guide/x.md', pageOf, null);
    assert.match(closed, /See the plugins and \[rules\]\(\.\/guide-rules\.html\)/);
    assert.match(closed, /!\[a picture\]\(\.\/assets\/images\/a\.png\)/, 'pictures are kept');
    const open = linkPages(md, 'docs/guide/x.md', pageOf, 'https://github.com/o/r');
    assert.ok(open.includes('[the plugins](https://github.com/o/r/blob/main/docs/packages/selfscribe-plugins/src/catalog.ts)'), open);
    assert.equal(SOURCE_URL === null || SOURCE_URL.startsWith('https://github.com/'), true);
    // A file beside the page's own (LICENSING.md names LICENSE); web addresses and pages stay.
    const root = 'MIT ([LICENSE](LICENSE)), see [the site](https://selfscribe.dev) and [the guide](download.html).';
    assert.equal(linkPages(root, 'LICENSING.md', pageOf, null), 'MIT (LICENSE), see [the site](https://selfscribe.dev) and [the guide](download.html).');
    assert.equal(linkPages(root, 'LICENSING.md', pageOf, 'https://github.com/o/r'), 'MIT ([LICENSE](https://github.com/o/r/blob/main/LICENSE)), see [the site](https://selfscribe.dev) and [the guide](download.html).');
    // Code is left as written, and a bare name the repository does not have is an example link.
    const code = 'Write `[a](b)` or [market.self](market.self).\n\n```\n[x](LICENSE) and [y](../packages/z.ts)\n```\n';
    assert.equal(linkPages(code, 'docs/guide/folders.md', pageOf, null), code);
    assert.equal(linkPages(code, 'docs/guide/folders.md', pageOf, 'https://github.com/o/r'), code);
    // A link whose label is code is still a link.
    assert.equal(linkPages('See [`demo`](../packages/demo).', 'docs/x.md', pageOf, 'https://github.com/o/r'), 'See [`demo`](https://github.com/o/r/tree/main/packages/demo).');
  });
});
