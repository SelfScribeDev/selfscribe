// docs/INTEGRATE.md is read by people who copy its code: every example that runs in Node (its
// imports are `selfscribe/node` and `selfscribe/styles`) is run here as written, so the page cannot
// drift from the package.

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as node from '../src/node.js';
import * as styles from '../src/styles.js';

const page = readFileSync(new URL('../../../docs/INTEGRATE.md', import.meta.url), 'utf8');
const MODULES: Record<string, unknown> = { 'selfscribe/node': node, 'selfscribe/styles': styles };

/** The ```js blocks whose every import is one of MODULES. */
function nodeExamples(md: string): string[] {
  const out: string[] = [];
  for (const m of md.matchAll(/```js\n([\s\S]*?)```/g)) {
    const code = m[1] ?? '';
    const from = [...code.matchAll(/from "([^"]+)"/g)].map((x) => x[1] as string);
    if (from.length > 0 && from.every((f) => f in MODULES)) out.push(code);
  }
  return out;
}

const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (...args: string[]) => (...values: unknown[]) => Promise<unknown>;

beforeAll(async () => {
  await node.init();
});

describe('docs/INTEGRATE.md examples', () => {
  const examples = nodeExamples(page);

  it('has examples to run', () => {
    expect(examples.length).toBeGreaterThanOrEqual(3);
  });

  it.each(examples.map((c, i) => [i + 1, c] as const))('example %i runs', async (_i, code) => {
    // `import { a } from "x"` becomes `const { a } = modules["x"]`; `export` is dropped. What a
    // snippet takes from the text around it (`text`, an earlier render's `settings`, `html`,
    // `css`, `settingOf`) is given, in an outer scope the snippet may shadow.
    const body = code.replace(/^import\s*\{([^}]*)\}\s*from\s*"([^"]+)";?\s*$/gm, 'const {$1} = modules["$2"];').replace(/^export\s+/gm, '');
    const earlier = node.renderToHtml('~~~ selfscribe\nset style paper\n~~~\n# Hi **there**\n');
    const run = new AsyncFunction('modules', 'text', 'settings', 'html', 'css', 'settingOf', `{\n${body}\n}`);
    await expect(run(MODULES, '# Hello **there**\n', earlier.settings, earlier.html, earlier.css, node.settingOf)).resolves.toBeUndefined();
  });

  it('names only what the packages export', async () => {
    const entries: Record<string, () => Promise<Record<string, unknown>>> = {
      selfscribe: () => import('../src/index.js'),
      'selfscribe/node': () => import('../src/node.js'),
      'selfscribe/worker': () => import('../src/worker.js'),
      'selfscribe/client': () => import('../src/client/index.js'),
      'selfscribe/styles': () => import('../src/styles.js'),
    };
    const missing: string[] = [];
    for (const m of page.matchAll(/import\s*\{([^}]*)\}\s*from\s*"(selfscribe(?:\/[a-z]+)?)"/g)) {
      const load = entries[m[2] as string];
      if (!load) continue;
      const mod = await load();
      for (const name of (m[1] as string).split(',').map((n) => n.trim().split(/\s+as\s+/)[0] as string).filter(Boolean)) {
        if (!(name in mod)) missing.push(`${name} from ${m[2]}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
