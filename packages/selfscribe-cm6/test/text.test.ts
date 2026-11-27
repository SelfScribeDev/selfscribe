import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { escapeRegExp } from '../src/text.js';

// The tests run from the package folder (happy-dom's import.meta.url is not a file: URL).
const src = join(process.cwd(), 'src');

describe('src/text.ts', () => {
  it('imports nothing', () => {
    expect(readFileSync(join(src, 'text.ts'), 'utf8')).not.toMatch(/^\s*import\s/m);
  });
  // Imported under the old local name, never `const esc = escapeRegExp;`, which (unlike the
  // function declarations it replaced) is not hoisted.
  it('is never re-bound with a const', () => {
    const rebound = readdirSync(src).filter((f) => f.endsWith('.ts') && /^const \w+ = escapeRegExp;/m.test(readFileSync(join(src, f), 'utf8')));
    expect(rebound).toEqual([]);
  });
});

describe('escapeRegExp', () => {
  it('matches every special character literally', () => {
    const s = 'a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o';
    expect(new RegExp(`^${escapeRegExp(s)}$`).test(s)).toBe(true);
    expect(escapeRegExp('a-b/c')).toBe('a-b/c');
  });
});
