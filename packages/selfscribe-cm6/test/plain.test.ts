import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { plainMessage } from '../src/plain.js';

// Every message the engine gives in the conformance fixtures, as people read it.
// (Under happy-dom `import.meta.url` is not a file URL: the package folder is the cwd.)
const DIR = join(process.cwd(), '..', '..', 'spec', 'conformance');

function messages(): string[] {
  const out = new Set<string>();
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.diag.txt'))) {
    for (const line of readFileSync(join(DIR, f), 'utf8').split('\n')) {
      const m = /^(?:error|warning|info) \S+ (.+)$/.exec(line.trim());
      if (m?.[1]) out.add(m[1]);
    }
  }
  return [...out];
}

describe('engine messages in plain words', () => {
  it('say nothing in engine words (target, slot N, literal, directive, dropped)', () => {
    const all = messages();
    expect(all.length).toBeGreaterThan(40);
    for (const m of all) expect(plainMessage(m), m).not.toMatch(/\btarget\b|\bslot \d|\bliteral\b|\bdirective\b|\bdropped\b|\bkernel\b/);
  });
});
