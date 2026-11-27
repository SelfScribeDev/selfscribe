import { beforeAll, describe, expect, it } from 'vitest';
import { decorations, init, parse, parseAsync, render_ast, render_html, render_text, renderHtml, renderToHtml, settingOf, toUtf16 } from '../src/node.js';

beforeAll(async () => {
  await init();
});

describe('init', () => {
  it('is idempotent', async () => {
    const a = init();
    const b = init();
    await Promise.all([a, b]);
    expect(parse('x').source).toBe('x');
  });
});

describe('parse and render_html', () => {
  it('renders HTML with UTF-16 block offsets', () => {
    const src = '# 😀 日本\r\n\r\npara ✓ *em*\r\n';
    const doc = parse(src);
    const out = render_html(doc);
    expect(out.html).toBe('<h1>😀 日本</h1>\n<p>para ✓ <em>em</em></p>\n');
    expect(out.blocks.map((b) => [b.from, b.to, b.html])).toEqual([
      [0, src.indexOf('\r\n'), '<h1>😀 日本</h1>'],
      [src.indexOf('para'), src.lastIndexOf('\r\n'), '<p>para ✓ <em>em</em></p>'],
    ]);
    expect(out.html).toBe(out.blocks.map((b) => `${b.html}\n`).join(''));
    doc.free();
  });

  it('keeps UTF-8 byte spans in the AST JSON (D53)', () => {
    const src = '😀\n# h\n';
    const doc = parse(src);
    const ast = JSON.parse(render_ast(doc)) as { nodes: { span: [number, number] }[] };
    expect(ast.nodes[1]?.span).toEqual([5, 8]); // bytes, not UTF-16 (3..6)
    doc.free();
  });

  it('exposes settings, rules and imports (D52)', () => {
    const doc = parse('~~~ selfscribe\nset title Hi\nline ! _ -> p.warn { color: red }\n~~~\n! x\n');
    expect(doc.settings.title).toBe('Hi');
    expect(doc.rules).toHaveLength(1);
    expect(doc.rules[0]).toMatchObject({ id: 1, where: 'line', pattern: '! _', target: 'p' });
    expect(doc.rules[0]?.origin).toEqual({ file: 'document.self', line: 3, col: 1, level: 'document' });
    expect(doc.imports).toEqual([]);
    expect(render_html(doc).css).toContain('color: red');
    expect(doc.folds.map((f) => f.kind)).toEqual(['rules']);
    doc.free();
  });

  it('converts diagnostics and folds to UTF-16', () => {
    const src = '~~~ selfscribe\n# 😀 comment\nline 😀 _ -> nope\nline # _ -> h1 fold 1\n~~~\n# 日本\nbody ✓\n';
    const doc = parse(src);
    const [d] = doc.diagnostics;
    expect(d).toMatchObject({ severity: 'warning', message: "unknown target 'nope'", file: null, line: 3, col: 1 });
    expect(d?.from).toBe(src.indexOf('line 😀'));
    const section = doc.folds.find((f) => f.kind === 'section');
    expect(section).toEqual({ kind: 'section', level: 1, from: src.indexOf('\nbody'), to: src.length - 1 });
    const rules = doc.folds.find((f) => f.kind === 'rules');
    expect(rules?.from).toBe(src.indexOf('\n'));
    doc.free();
  });

  it('keeps getters readable after free, and refuses engine calls', () => {
    const doc = parse('# a\n');
    doc.free();
    doc.free();
    expect(doc.diagnostics).toEqual([]);
    expect(doc.rules.length).toBeGreaterThan(0);
    expect(() => render_html(doc)).toThrow(/freed/);
  });
});

describe('parse(Uint8Array)', () => {
  it('decodes invalid UTF-8 lossily with an error at 1:1 (D8, D67)', () => {
    const bytes = new Uint8Array([0x23, 0x20, 0xff, 0x0a, 0x78, 0xe6, 0x97, 0x0a, 0xe6, 0x97, 0xa5, 0x0a]);
    const doc = parse(bytes);
    expect(doc.source).toBe('# �\nx�\n日\n');
    expect(doc.diagnostics).toEqual([
      { from: 0, to: 0, severity: 'error', message: 'input is not valid UTF-8', file: null, line: 1, col: 1 },
    ]);
    const out = render_html(doc);
    expect(out.html).toBe('<h1>�</h1>\n<p>x�\n日</p>\n');
    expect(out.blocks[1]?.from).toBe(doc.source.indexOf('x'));
    doc.free();
  });

  it('matches the string entry for valid input and keeps the BOM in spans (D2)', () => {
    const src = '﻿# 😀\nok\n';
    const fromBytes = parse(new TextEncoder().encode(src));
    const fromText = parse(src);
    expect(fromBytes.source).toBe(src);
    expect(render_html(fromBytes)).toEqual(render_html(fromText));
    expect(render_html(fromBytes).blocks[0]?.from).toBe(1);
    expect(fromBytes.diagnostics).toEqual([]);
    fromBytes.free();
    fromText.free();
  });
});

describe('options', () => {
  it('calls the resolver synchronously with canonical keys (D17)', () => {
    const asked: string[] = [];
    const files: Record<string, string> = {
      'sub/b.self': '~~~ selfscribe\nline ! _ -> p.imp\n~~~\n',
    };
    const doc = parse('~~~ selfscribe\nuse ./b.self\n~~~\n! x\n', {
      path: 'sub/a.self',
      resolver: (key) => {
        asked.push(key);
        return files[key] ?? null;
      },
    });
    expect(asked).toEqual(['sub/b.self']);
    expect(render_html(doc).html).toBe('<p class="imp">x</p>\n');
    expect(doc.imports).toEqual([{ key: 'sub/b.self', level: 'import', resolved: true }]);
    expect(doc.rules[0]?.origin.file).toBe('sub/b.self');
    doc.free();
  });

  it('treats a throwing or non-string resolver as "not found"', () => {
    for (const resolver of [
      () => {
        throw new Error('boom');
      },
      () => 42 as unknown as string,
    ]) {
      const doc = parse('~~~ selfscribe\nuse b.self\n~~~\nx\n', { resolver });
      expect(doc.diagnostics.map((d) => d.message)).toEqual(["cannot resolve import 'b.self'"]);
      expect(doc.imports).toEqual([{ key: 'b.self', level: 'import', resolved: false }]);
      doc.free();
    }
  });

  it('parseAsync loads imports of imports with an async resolver, each key once (D142)', async () => {
    const files: Record<string, string> = {
      'a.self': '~~~ selfscribe\nuse b.self\nline ! _ -> p.a\n~~~\n',
      'b.self': '~~~ selfscribe\nline ? _ -> p.b\n~~~\n',
    };
    const asked: string[] = [];
    const doc = await parseAsync('~~~ selfscribe\nuse a.self\nuse gone.self\n~~~\n! x\n? y\n', {
      resolver: async (key) => {
        asked.push(key);
        await new Promise((r) => setTimeout(r, 1));
        if (key === 'gone.self') throw new Error('offline');
        return files[key] ?? null;
      },
    });
    expect(render_html(doc).html).toBe('<p class="a">x</p>\n<p class="b">y</p>\n');
    expect(asked.sort()).toEqual(['a.self', 'b.self', 'gone.self']);
    expect(doc.diagnostics.map((d) => d.message)).toEqual(["cannot resolve import 'gone.self'"]);
    doc.free();
    // Without a resolver it is `parse`.
    const plain = await parseAsync('*x*');
    expect(render_html(plain).html).toBe('<p><em>x</em></p>\n');
    plain.free();
  });

  it('render_text gives the plain text the CLI prints', () => {
    const doc = parse('# Title\n\nSome *emphasis* and a [link](https://x.y).\n');
    expect(render_text(doc)).toContain('Some emphasis and a link.');
    doc.free();
  });

  it('converts diagnostics of an imported file with that file’s text', () => {
    const b = '~~~ selfscribe\n# 😀 日本 comment\nbogus thing\n~~~\n';
    const doc = parse('~~~ selfscribe\nuse b.self\n~~~\nx\n', { resolver: (k) => (k === 'b.self' ? b : null) });
    const [d] = doc.diagnostics;
    expect(d).toMatchObject({ file: 'b.self', line: 3, col: 1, message: "unknown directive 'bogus'" });
    expect(d?.from).toBe(b.indexOf('bogus'));
    doc.free();
  });

  it('passes JS plugin names (D48), vars, forms and defaults', () => {
    const rules = '~~~ selfscribe\nline ! _ -> chart\ninline {{_}} -> var\nline [ ] _ -> label input=checkbox\n~~~\n';
    const body = '! data\nHi {{name}}\n[ ] ok\n';
    const plain = parse(rules + body);
    expect(render_html(plain).html).toContain('self-unknown');
    expect(plain.diagnostics.map((d) => d.message)).toEqual(["unknown target 'chart'"]);
    expect(render_html(plain).html).toContain('disabled');
    const doc = parse(rules + body, { plugins: ['chart'], vars: { name: 'Ada' }, forms: true });
    const html = render_html(doc).html;
    expect(html).toContain('<div data-self-plugin="chart">data</div>');
    expect(html).toContain('Hi Ada');
    expect(html).not.toContain('disabled');
    expect(doc.diagnostics).toEqual([]);
    const withDefault = parse('x\n', {
      defaults: [{ key: 'selfscribe.self', level: 'project' }],
      resolver: (k) => (k === 'selfscribe.self' ? '~~~ selfscribe\nline ! _ -> h2\n~~~\n' : null),
    });
    expect(withDefault.rules[0]?.origin.level).toBe('project');
    expect(withDefault.imports).toEqual([{ key: 'selfscribe.self', level: 'project', resolved: true }]);
    for (const d of [plain, doc, withDefault]) d.free();
  });

  it('enables regex rules with allow_re (D63)', () => {
    const src = '~~~ selfscribe\nrule nums\n  where  inline\n  re     n([0-9]+)\n  out    b\n~~~\nx n123\n';
    const off = parse(src);
    expect(off.diagnostics.map((d) => d.message)).toEqual(['regex rules are disabled']);
    const on = parse(src, { allow_re: true });
    expect(on.diagnostics).toEqual([]);
    expect(render_html(on).html).toBe('<p>x <b>123</b></p>\n');
    off.free();
    on.free();
  });
});

describe('decorations', () => {
  const src = '# 😀 one\n\n*a* two\n\n- 日本 three\n';

  it('returns every decoration in UTF-16, sorted (D50)', () => {
    const doc = parse(src);
    const all = decorations(doc);
    expect(all[0]).toEqual({ from: 0, to: src.indexOf('\n'), class: 'self-t-h1', rule: expect.any(Number), kind: 'node' });
    const em = all.find((d) => d.class === 'self-t-em');
    expect(em && [em.from, em.to]).toEqual([src.indexOf('*a*'), src.indexOf('*a*') + 3]);
    const li = all.find((d) => d.class === 'self-t-li');
    expect(li?.from).toBe(src.indexOf('- 日本'));
    for (let i = 1; i < all.length; i++) {
      const [p, c] = [all[i - 1], all[i]];
      if (!p || !c) continue;
      expect(p.from < c.from || (p.from === c.from && p.to >= c.to)).toBe(true);
    }
    doc.free();
  });

  it('limits the result to a UTF-16 range', () => {
    const doc = parse(src);
    const all = decorations(doc);
    const from = src.indexOf('*a*');
    const to = src.indexOf(' two');
    const some = decorations(doc, from, to);
    expect(some.length).toBeGreaterThan(0);
    expect(some.length).toBeLessThan(all.length);
    for (const d of some) expect(d.from < to && from < d.to).toBe(true);
    expect(some).toEqual(all.filter((d) => d.from < to && from < d.to));
    expect(decorations(doc, src.length, src.length + 5)).toEqual([]);
    doc.free();
  });
});

describe('toUtf16', () => {
  it('is exported for AST spans (D53)', () => {
    const f = toUtf16('😀x');
    expect(f(4)).toBe(2);
  });
});

const NL = String.fromCharCode(10);

describe('renderToHtml (v1.6)', () => {
  it('parses, renders and frees in one call', () => {
    const out = renderToHtml('~~~ selfscribe\nuse markdown\nset title Notes\n~~~\n# Hi **there**\n');
    expect(out.html).toContain('<strong>there</strong>');
    expect(out.title).toBe('Notes');
    expect(settingOf(renderToHtml('~~~ selfscribe' + NL + 'set lang fr' + NL + '~~~' + NL + 'Bonjour' + NL), 'lang')).toBe('fr');
    expect(out.diagnostics).toEqual([]);
    expect(renderHtml).toBe(render_html);
  });

  it('keeps the CSS inside a scope and leaves out position: fixed (D118)', () => {
    const src = ['~~~ selfscribe', 'line !! _ -> p.note { color: red; position: fixed; top: 0 }', '~~~', '!! hi', ''].join(NL);
    const open = renderToHtml(src);
    expect(open.css).toMatch(/^\.self-r1 \{ color: red; position: fixed; top: 0 \}$/m);
    const scoped = renderToHtml(src, { scope: '#post-7' });
    expect(scoped.css).toMatch(/^#post-7 \.self-r1 \{ color: red; top: 0 \}$/m);
    expect(scoped.css).not.toMatch(/^\./m);
  });

  it('scopes the palette and class styles too (D129, D130)', () => {
    const src = ['~~~ selfscribe', 'palette  accent  teal', 'class x  { position: fixed; inset: 0; color: var(--accent) }', 'word  X  -> span.x', '~~~', 'X', ''].join(NL);
    const scoped = renderToHtml(src, { scope: '#post-7' });
    expect(scoped.css).toMatch(/^#post-7 \{ --accent: teal \}$/m);
    expect(scoped.css).toMatch(/^#post-7 \.x \{ inset: 0; color: var\(--accent\) \}$/m);
    expect(scoped.css).not.toMatch(/:where|position/);
  });

  it('takes camelCase option names', () => {
    const src = ['~~~ selfscribe', 'line <<_>> -> script', '~~~', '<<x>>', ''].join(NL);
    expect(renderToHtml(src, { unsafeHtml: true }).html).toContain('<script');
    expect(renderToHtml(src).html).not.toContain('<script');
  });
});
