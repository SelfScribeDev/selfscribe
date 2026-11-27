// @vitest-environment happy-dom
// The element tree (D114): for every conformance fixture, the tree built into DOM is the
// DOM the HTML makes, and the blocks line up with render_html's.

import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { init, parse, render_html, render_tree } from '../src/node.js';
import { buildDom } from '../src/client/tree.js';

declare const process: { cwd(): string };

// Paths from the package folder (happy-dom gives modules http URLs).
const dir = `${process.cwd().split('\\').join('/')}/../../spec/conformance/`;
const resolver = (key: string): string | null => {
  if (key.includes('://') || key.split('/').includes('..') || key.startsWith('lib:')) return null;
  try {
    return readFileSync(dir + key, 'utf8');
  } catch {
    return null;
  }
};

/** A DOM subtree as comparable text (tags, attributes in order, text). */
function shape(node: Node): string {
  if (node.nodeType === 3) return JSON.stringify(node.textContent);
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  const attrs = Array.from(el.attributes).map((a) => `${a.name}=${JSON.stringify(a.value)}`).join(' ');
  const kids = el.localName === 'template' ? (el as HTMLTemplateElement).content.childNodes : el.childNodes;
  return `<${el.localName} ${attrs}>${Array.from(kids).map(shape).join('')}</${el.localName}>`;
}

beforeAll(async () => {
  await init(readFileSync('wasm/selfscribe_wasm_bg.wasm'));
});

describe('element tree (D114)', () => {
  it('builds the same DOM as the HTML, for every fixture', () => {
    const names = readdirSync(dir).filter((n) => n.endsWith('.self') && !n.slice(0, -5).includes('.'));
    expect(names.length).toBeGreaterThan(100);
    for (const name of names) {
      const doc = parse(readFileSync(dir + name, 'utf8'), { path: name, resolver });
      try {
        const html = render_html(doc);
        const tree = render_tree(doc);
        expect(tree.css, name).toBe(html.css);
        expect(tree.blocks.map((b) => [b.from, b.to]), name).toEqual(html.blocks.map((b) => [b.from, b.to]));
        html.blocks.forEach((b, i) => {
          const fromHtml = document.createElement('div');
          fromHtml.innerHTML = b.html;
          const fromTree = document.createElement('div');
          fromTree.append(buildDom(tree.blocks[i]?.nodes ?? []));
          // Executable scripts never come from the tree; the engine writes only JSON ones.
          expect(shape(fromTree), `${name} block ${i}`).toBe(shape(fromHtml));
        });
      } finally {
        doc.free?.();
      }
    }
  });

  it('refuses event handlers, script URLs and running scripts', () => {
    const frag = buildDom([
      ['a', { href: 'javascript:alert(1)', onclick: 'x()' }, 'link'],
      ['img', { src: 'data:image/png;base64,AAAA' }],
      ['a', { href: 'data:text/html,hi' }, 'data'],
      ['script', {}, 'alert(1)'],
      ['script', { type: 'application/json', class: 'self-view-data' }, '{"a":1}'],
      ['svg', { viewBox: '0 0 1 1' }, ['circle', { r: '1' }]],
    ]);
    const box = document.createElement('div');
    box.append(frag);
    const links = box.querySelectorAll('a');
    expect(links[0]?.hasAttribute('href')).toBe(false);
    expect(links[0]?.hasAttribute('onclick')).toBe(false);
    expect(links[1]?.hasAttribute('href')).toBe(false);
    expect(box.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\//);
    expect(box.querySelectorAll('script')).toHaveLength(1);
    expect(box.querySelector('circle')?.namespaceURI).toBe('http://www.w3.org/2000/svg');
  });
});
