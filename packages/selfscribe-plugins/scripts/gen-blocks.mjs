// Writes the three lists the concept blocks are registered from, out of `blocks-meta/*.json`
// and the block files in `src/client`:
//
//   src/blocks.ts                              the names, titles and loaders (in the core)
//   src/blocks-texts.ts                        descriptions and examples (with the long texts)
//   ../selfscribe-cm6/src/dictionary.ts        the Help entries, between its BLOCK- marker lines
//
// and checks each block against the house rules. Run from this package:
//   node scripts/gen-blocks.mjs          writes the files, prints what it found
//   node scripts/gen-blocks.mjs --check  prints only, writes nothing
//
// The order of the blocks is ORDER below; a block not named there goes last, by name.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const ICONS = 'activity book-a boxes calculator calendar-check calendar-days chart-column gauge globe grid-3x3 hourglass layers layout-grid list-checks list-ordered milestone network panels-top-left share-2 shuffle sigma table trophy waypoints workflow'.split(' ');
const ORDER = [
  'bits', 'split', 'budget', 'range', 'ledger',
  'waterfall', 'funnel', 'through', 'arc',
  'quadrant', 'rubric', 'who', 'cases', 'cross',
  'spans', 'seasons', 'hours', 'timezones', 'loop',
  'formula', 'odds', 'argument', 'causes', 'truth',
  'bracket', 'league', 'family', 'railroad', 'formation',
  // For professional documents: a report's numbers, its risks and plans, its people and offers, its paperwork.
  'cover', 'facts', 'stats', 'status', 'okr', 'score',
  'risks', 'swot', 'horizons', 'steps',
  'org', 'pricing', 'agenda', 'approvals',
  // For paper: records printed and written on with a pen.
  'fill', 'sheet',
];

const metaDir = join(root, 'blocks-meta');
const names = readdirSync(metaDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
names.sort((a, b) => (ORDER.indexOf(a) + 1 || 999) - (ORDER.indexOf(b) + 1 || 999) || a.localeCompare(b));

const faults = [];
const fault = (name, text) => faults.push(`${name}: ${text}`);
const blocks = [];
const prefixes = new Map();

for (const name of names) {
  let meta;
  try {
    meta = JSON.parse(readFileSync(join(metaDir, `${name}.json`), 'utf8'));
  } catch (e) {
    fault(name, `blocks-meta/${name}.json does not parse (${e.message})`);
    continue;
  }
  const src = join(root, 'src', 'client', `${name}.ts`);
  const cssFile = join(root, 'src', 'client', `${name}.css.ts`);
  const test = join(root, 'test', `${name}.test.ts`);
  for (const [f, what] of [[src, 'client'], [cssFile, 'stylesheet'], [test, 'test']]) if (!existsSync(f)) fault(name, `no ${what} file`);
  if (!existsSync(src) || !existsSync(cssFile)) continue;
  const code = readFileSync(src, 'utf8');
  const css = readFileSync(cssFile, 'utf8');
  const create = /export function (create\w+Client)\s*\(/.exec(code)?.[1];
  if (!create) fault(name, 'no create…Client export');
  if (!/export const CSS\s*=/.test(css)) fault(name, 'the stylesheet does not export CSS');

  // House rules.
  if (meta.name !== name) fault(name, `meta name is "${meta.name}"`);
  if (!ICONS.includes(meta.icon)) fault(name, `icon "${meta.icon}" is not one of the app's`);
  if (typeof meta.summary !== 'string' || meta.summary.length > 150) fault(name, `summary is ${meta.summary?.length} characters (150 at most)`);
  for (const key of ['title', 'summary']) if (!meta[key]) fault(name, `no ${key}`);
  for (const key of ['description', 'examples', 'aliases', 'helpBody']) if (!Array.isArray(meta[key]) || meta[key].length === 0) fault(name, `no ${key}`);
  for (const ex of meta.examples ?? []) if (!ex.title || !ex.body || /```/.test(ex.body)) fault(name, `example "${ex.title}" needs a title and a body with no fence`);
  for (const bad of ['getBoundingClientRect', 'offsetWidth', 'offsetHeight', 'clientWidth', 'getBBox', 'getComputedStyle', 'getComputedTextLength', 'setTimeout', 'setInterval', 'innerHTML', 'eval(', 'new Function']) {
    if (code.includes(bad)) fault(name, `uses ${bad}`);
  }
  const prose = [meta.title, meta.summary, ...(meta.description ?? []), ...(meta.helpBody ?? []), ...(meta.examples ?? []).map((e) => e.title)].join('\n');
  if (/[—–]/.test(prose.replace(/\d\s*[–—]\s*\d/g, ''))) fault(name, 'a dash is used as punctuation in its words');
  if (/\b(simply|powerful|seamless|robust|leverage)\b/i.test(prose)) fault(name, 'its words use a banned word');
  // Every rule is scoped to the block.
  const body = /export const CSS\s*=\s*`([\s\S]*)`/.exec(css)?.[1] ?? '';
  const flat = body.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of flat.matchAll(/(^|[}{])\s*([^{}@\s][^{}]*)\{/g)) {
    for (const sel of m[2].split(',').map((s) => s.trim()).filter(Boolean)) {
      if (/^(from|to|\d+(\.\d+)?%)$/.test(sel)) continue;
      if (!sel.startsWith(`.selfp-${name}`) && !sel.startsWith(`pre.selfp-${name}`)) fault(name, `rule "${sel.slice(0, 60)}" is not scoped to .selfp-${name}`);
    }
  }
  if (!flat.includes(`pre.selfp-${name}{white-space:normal`)) fault(name, 'the stylesheet does not start with the pre reset');
  for (const m of flat.matchAll(/@keyframes\s+([\w-]+)/g)) if (!m[1].startsWith('selfp-')) fault(name, `keyframes "${m[1]}" needs a selfp- name`);
  // Class prefixes are a block's own.
  const mine = new Set([...flat.matchAll(/\.selfp-([a-z0-9]+)-/g)].map((m) => m[1]));
  for (const p of mine) {
    // Not a fault: every rule is scoped to its block's own root class, so two blocks may share a prefix.
    if (prefixes.has(p) && prefixes.get(p) !== name) console.log(`note: ${name} and ${prefixes.get(p)} both use the class prefix selfp-${p}-`);
    prefixes.set(p, name);
  }
  blocks.push({ name, meta, create, lines: code.split('\n').length, cssBytes: body.length });
}

const q = (v) => JSON.stringify(v);
const head = '// Written by scripts/gen-blocks.mjs from blocks-meta/*.json. Change those and run it again.\n';

const core = `${head}
import type { ClientPlugin } from "selfscribe/client";

/** A concept block: a fenced block of plain text drawn as one picture of an idea. */
export interface BlockCore {
  name: string;
  title: string;
  summary: string;
  icon: string;
  /** The title of its first example, known before the long texts are loaded. */
  first: string;
  load(): Promise<ClientPlugin>;
}

const styled = async (name: string, css: string, client: ClientPlugin): Promise<ClientPlugin> => (await import("./client/block-style.js")).styled(name, css, client);

export const BLOCKS: readonly BlockCore[] = [
${blocks
  .map(
    (b) =>
      `  { name: ${q(b.name)}, title: ${q(b.meta.title)}, summary: ${q(b.meta.summary)}, icon: ${q(b.meta.icon)}, first: ${q(b.meta.examples[0].title)}, load: async () => styled(${q(b.name)}, (await import("./client/${b.name}.css.js")).CSS, (await import("./client/${b.name}.js")).${b.create}()) },`,
  )
  .join('\n')}
];
`;

const fence = (name, body) => `\`\`\`${name}\n${body}\n\`\`\``;
const texts = `${head}
export const BLOCK_TEXTS: Readonly<Record<string, { description: string; examples: { title: string; body: string }[] }>> = {
${blocks
  .map((b) => `  ${q(b.name)}: {\n    description: ${q(b.meta.description.join('\n\n'))},\n    examples: [\n${b.meta.examples.map((e) => `      { title: ${q(e.title)}, body: ${q(fence(b.name, e.body))} },`).join('\n')}\n    ],\n  },`)
  .join('\n')}
};
`;

const sq = (v) => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
// The dictionary takes no imports (the site's build reads it in Node as it is), so its entries
// are written into it between marker lines.
const help = `${blocks
  .map((b) => {
    const ex = b.meta.examples[0];
    return `  {\n    name: ${sq(b.name)},\n    term: ${sq(b.name)},\n    summary: ${sq(b.meta.summary)},\n    body: [\n${b.meta.helpBody.map((p) => `      ${sq(p)},`).join('\n')}\n    ],\n    rules: [${sq(`block  \`\`\` ${b.name} ... \`\`\`  -> ${b.name}  verbatim`)}],\n    exampleTitle: ${sq(ex.title)},\n    example: [BT + ${sq(b.name)}, ${ex.body.split('\n').map(sq).join(', ')}, BT],\n    aliases: [${b.meta.aliases.map(sq).join(', ')}],\n  },`;
  })
  .join('\n')}`;

/** `text` with what lies between the two marker lines called `mark` replaced by `inner`. */
function between(text, mark, inner) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const a = lines.findIndex((l) => l.trim() === `// ${mark}:START (scripts/gen-blocks.mjs)`);
  const b = lines.findIndex((l) => l.trim() === `// ${mark}:END`);
  if (a < 0 || b < a) throw new Error(`no ${mark} markers in the dictionary`);
  return [...lines.slice(0, a + 1), ...inner.split('\n'), ...lines.slice(b)].join(eol);
}

for (const b of blocks) console.log(`${b.name.padEnd(10)} ${String(b.lines).padStart(4)} lines  ${String(b.cssBytes).padStart(5)} css  ${b.meta.examples.length} examples  ${b.meta.title}`);
console.log(`${blocks.length} blocks`);
if (faults.length) console.log(`\nFAULTS (${faults.length}):\n${faults.map((f) => `  ${f}`).join('\n')}`);
else console.log('no faults');
if (!check) {
  writeFileSync(join(root, 'src', 'blocks.ts'), core);
  writeFileSync(join(root, 'src', 'blocks-texts.ts'), texts);
  const dict = join(root, '..', 'selfscribe-cm6', 'src', 'dictionary.ts');
  const before = readFileSync(dict, 'utf8');
  const after = between(between(before, 'BLOCK-HELP', help), 'BLOCK-ORDER', blocks.map((b) => `  ${sq(b.name)},`).join('\n'));
  if (after !== before) writeFileSync(dict, after);
  console.log('wrote src/blocks.ts and src/blocks-texts.ts, and the block entries of selfscribe-cm6/src/dictionary.ts');
}
