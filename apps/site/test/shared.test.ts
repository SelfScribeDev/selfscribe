// Unit tests for the code shared by the build and the browser: share links and example
// classification.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { liveKind, liveSource } from '../src/shared/live.ts';
import { decodeShare, encodeShare } from '../src/shared/share.ts';
import { resolveVirtual } from '../src/shared/examples.ts';
import { XREF, xrefHref } from '../src/shared/links.ts';

describe('share links', () => {
  test('round-trip text, including non-ASCII and long documents', () => {
    const texts = ['', '~~~ selfscribe\nuse markdown\n~~~\n# Hi — ünïcödé 😄\n', 'x'.repeat(100_000), 'a\r\nb\n'];
    for (const t of texts) {
      const f = encodeShare(t);
      assert.match(f, /^s=[A-Za-z0-9_-]*$/, 'base64url payload');
      assert.equal(decodeShare(f), t);
      assert.equal(decodeShare(`#${f}`), t);
    }
    assert.ok(encodeShare('x'.repeat(100_000)).length < 400, 'deflated');
  });

  test('bad fragments decode to null', () => {
    for (const f of ['', '#', '#other', '#s=%%%', '#s=AAAA', '#s=not base64']) assert.equal(decodeShare(f), null);
  });
});

describe('live examples', () => {
  test('classification', () => {
    assert.equal(liveKind('~~~ selfscribe\nline x -> p\n~~~\n'), 'document');
    assert.equal(liveKind('\n~~~ selfscribe\n~~~\nbody\n'), 'document');
    assert.equal(liveKind('rule critical\n  where line\n  match // ! _\n  out p\n'), 'rules');
    assert.equal(liveKind('# comment\ninline **_** -> strong\n'), 'rules');
    assert.equal(liveKind('WHERE  PATTERN  ->  TARGET\n'), null);
    assert.equal(liveKind('{"nodes":[]}\n'), null);
    assert.equal(liveKind('/* FILE:LINE */\n.CLASS { DECL }\n'), null);
    assert.equal(liveKind('line x -> p\n  indented without rule\n'), null);
    // Palettes and classes (D129, D130), a palette's entries indented under it.
    assert.equal(liveKind('palette brand #0b6e8a dark #6cc8e0\nline ! _ -> p { color: var(--brand) }\n'), 'rules');
    assert.equal(liveKind('palette\n  brand  #0b6e8a\n  soft   color-mix(in srgb, var(--brand) 12%, transparent)\nclass pill { background: var(--soft) }\n'), 'rules');
    assert.equal(liveKind(''), null);
  });

  test('rules snippets are fenced; bodiless documents get their sample', () => {
    const src = liveSource('rule critical\n  where line\n  match // ! _\n  out p.critical\n', 'rules');
    assert.ok(src.startsWith('~~~ selfscribe\nrule critical\n'));
    assert.ok(src.includes('\n~~~\n\n// ! Ship the parser'));
    const withBody = '~~~ selfscribe\nline a -> p\n~~~\nbody\n';
    assert.equal(liveSource(withBody, 'document'), withBody);
  });

  test('stand-in resolver refuses remote and parent keys', () => {
    assert.ok(resolveVirtual('docs/house-style.self'));
    assert.equal(resolveVirtual('https://example.com/team.self'), null);
    assert.equal(resolveVirtual('../shared/comments.self'), null);
    assert.equal(resolveVirtual('nope.self'), null);
  });
});

describe('cross-references', () => {
  test('sections and decisions', () => {
    const found = [...'See 02 §4, D41 and D999 or 07 §1.'.matchAll(XREF)].map((m) => xrefHref(m, 69));
    assert.deepEqual(found, ['02-rules.html#s4', 'decisions.html#d41', null]);
  });
});
