// Size budget (ARCHITECTURE "Language choices"): the gzipped engine module must stay under
// 250 KB. Run `pnpm --filter selfscribe build:wasm` first.
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const BUDGET = 250 * 1024;
const wasm = new URL('../wasm/selfscribe_wasm_bg.wasm', import.meta.url);
const glue = new URL('../wasm/selfscribe_wasm.js', import.meta.url);

if (!existsSync(wasm)) {
  console.error('wasm/selfscribe_wasm_bg.wasm is missing: run `pnpm --filter selfscribe build:wasm` first');
  process.exit(1);
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const bytes = readFileSync(wasm);
const gz = gzipSync(bytes, { level: 9 }).length;
console.log(`selfscribe_wasm_bg.wasm  ${kb(bytes.length)} raw  ${kb(gz)} gzipped  (budget ${kb(BUDGET)} gzipped)`);
if (existsSync(glue)) {
  const js = readFileSync(glue);
  console.log(`selfscribe_wasm.js       ${kb(js.length)} raw  ${kb(gzipSync(js, { level: 9 }).length)} gzipped`);
}
if (gz > BUDGET) {
  console.error(`over budget by ${kb(gz - BUDGET)}`);
  process.exit(1);
}
console.log('within budget');
