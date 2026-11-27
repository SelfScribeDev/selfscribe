// Parsing only what changed (src/patch.ts): whenever a patch is accepted, it must be exactly
// what a whole parse gives. Documents are edited at random, each result is compared with the
// engine's, and the next patch starts from the patched result, so a small error would grow.

import { beforeAll, describe, expect, it } from 'vitest';
import { init } from '../src/node.js';
import { patchBase, ownCopy, planPatch, resultDifference, rulesPrefix, type PatchBase } from '../src/patch.js';
import { type FileCache, type PackedResult, parseWithImportsPacked, patchPacked } from '../src/worker-core.js';

beforeAll(async () => {
  await init();
});

const LIMITS = { minSize: 0, maxIsland: 4000 };
const OPTIONS = { sourceSpans: true, path: 'doc.self' };
const cache: FileCache = new Map();
const whole = (text: string): Promise<PackedResult> => parseWithImportsPacked(text, OPTIONS, cache, async () => []);

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const MARKDOWN = [
  '# The harbour',
  '',
  'The ferry leaves **every hour**, and the [timetable](https://example.com) is on the quay.',
  'A second line of the same paragraph, with `code` in it.',
  '',
  '## Getting there',
  '',
  '- by boat',
  '- by road',
  '  - the coast road',
  '  - the hill road',
  '',
  '- a second list item after a blank line',
  '',
  '1. first',
  '2. second',
  '',
  '> A quote with *emphasis*.',
  '',
  '| Day | Time |',
  '| --- | --- |',
  '| Mon | 06:10 |',
  '',
  '```',
  'code := value(1)',
  '',
  'more(code)',
  '```',
  '',
  '### Where to eat',
  '',
  'Fish soup at noon. Bread from the bakery by the pier.',
  '',
  '---',
  '',
  'The last paragraph of the document, with a [bad](javascript:x) link and wörds beyond ASCII: 渡し船 🚢.',
  '',
].join('\n');

const OWN_RULES = ['~~~ selfscribe', 'use markdown', 'line !! _ -> p.note', 'block ::: _ ... ::: -> div.box', 'inline ((_)) -> span.aside', '~~~'].join('\n') + '\n';

const LINES = ['', '', 'A new paragraph of plain words.', '- item', '  - nested item', '    deeper text', '```', '# Heading', '## Sub heading', '> quote', '| a | b |', '1. one', '!! a note', ':::', '::: box', 'text with ((an aside)) in it', '@scope x', '@end', '---', '- [ ] a task', 'progress: Done', 'A line with a footnote.[^1]', '[^1]: The note.', '    indented four'];
// The unsafe link makes a warning, so problems are moved and replaced too.
const WORDS = ['ferry', 'the', '[bad](javascript:x)', '**bold**', '*em*', '`tick`', '[link](https://example.com)', '\\*', '((', '))', '  ', '#', '-', '>', '|'];

/** One random edit of `text`. */
function edit(text: string, r: () => number): string {
  const lines = text.split('\n');
  const li = Math.floor(r() * lines.length);
  const line = lines[li] ?? '';
  const at = Math.floor(r() * (line.length + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const op = Math.floor(r() * 9);
  if (op === 0 || op === 1) lines[li] = line.slice(0, at) + pick(WORDS) + line.slice(at);
  else if (op === 2) lines[li] = line.slice(0, at) + line.slice(Math.min(line.length, at + 1 + Math.floor(r() * 6)));
  else if (op === 3) lines.splice(li, 1, line.slice(0, at), line.slice(at));
  else if (op === 4 && li + 1 < lines.length) lines.splice(li, 2, line + (lines[li + 1] ?? ''));
  else if (op === 5 || op === 6) lines.splice(li, 0, pick(LINES));
  else if (op === 7) lines.splice(li, 1);
  else lines[li] = line + ' ' + pick(WORDS);
  return lines.join('\n');
}

/** Ordinary typing: a word put into, or a few letters taken out of, a line of prose or a list. */
function typing(text: string, r: () => number): string {
  const lines = text.split('\n');
  for (let tries = 0; tries < 50; tries++) {
    const li = Math.floor(r() * lines.length);
    const line = lines[li] ?? '';
    if (!/^(?:[A-Z]|- |\d+\. |> |  - )/.test(line) || line.startsWith('```')) continue;
    const at = 4 + Math.floor(r() * Math.max(1, line.length - 4));
    lines[li] = r() < 0.7 ? `${line.slice(0, at)} ${['ferry', 'quay', 'tide', 'and', 'the'][Math.floor(r() * 5)]}${line.slice(at)}` : line.slice(0, at) + line.slice(at + 2);
    break;
  }
  return lines.join('\n');
}

async function run(start: string, seed: number, steps: number, change: (text: string, r: () => number) => string = edit): Promise<{ accepted: number; tried: number }> {
  const r = rng(seed);
  let text = start;
  let base: PatchBase = patchBase(text, ownCopy(await whole(text)));
  let accepted = 0;
  let tried = 0;
  for (let i = 0; i < steps; i++) {
    // Back to the start now and then: a document that has gained a footnote is never patched.
    const next = i % 40 === 39 ? start : change(text, r);
    if (next === text) continue;
    if (!next.startsWith(rulesPrefix(start))) continue; // an edit in the rules block is another test
    const full = await whole(next);
    const patched = patchPacked(base, next, OPTIONS, cache, LIMITS);
    tried++;
    if (patched) {
      accepted++;
      const differs = resultDifference(patched, full);
      if (differs !== null) {
        const plan = planPatch(base, next, LIMITS);
        throw new Error(`step ${i} (seed ${seed}): ${differs}\n--- before\n${text}\n--- after\n${next}\n--- island\n${plan ? next.slice(plan.lo, plan.hi) : '(none)'}`);
      }
    }
    base = patchBase(next, ownCopy(patched ?? full));
    text = next;
  }
  return { accepted, tried };
}

describe('a patched result is the whole parse', () => {
  // These edits are hostile on purpose (fences, scope lines, footnotes, indents, joined lines):
  // most are refused, and a document that gains a footnote is refused until it is reset. What
  // matters is that the ones accepted are right, and that some are.
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('plain Markdown, random edits (seed %i)', async (seed) => {
    const { accepted, tried } = await run(MARKDOWN.repeat(3), seed, 400);
    expect(accepted).toBeGreaterThan(20);
    expect(tried).toBeGreaterThan(300);
  });

  it.each([11, 12, 13, 14, 15, 16])('a document with its own rules, random edits (seed %i)', async (seed) => {
    const { accepted, tried } = await run(OWN_RULES + MARKDOWN.repeat(2), seed, 400);
    expect(accepted).toBeGreaterThan(20);
    expect(tried).toBeGreaterThan(300);
  });

  it.each([21, 22, 23])('ordinary typing is nearly always patched (seed %i)', async (seed) => {
    const { accepted, tried } = await run(MARKDOWN.repeat(4), seed, 300, typing);
    expect(accepted / tried).toBeGreaterThan(0.9);
  });
});

describe('when a patch is refused', () => {
  const base = async (text: string): Promise<PatchBase> => patchBase(text, ownCopy(await whole(text)));

  it('types in a paragraph: only that paragraph is parsed', async () => {
    const b = await base(MARKDOWN);
    const next = MARKDOWN.replace('Fish soup at noon.', 'Fish soup at noon, every day.');
    const plan = planPatch(b, next, LIMITS);
    expect(plan && next.slice(plan.lo, plan.hi)).toBe('Fish soup at noon, every day. Bread from the bakery by the pier.');
    expect(patchPacked(b, next, OPTIONS, cache, LIMITS)).not.toBeNull();
  });

  it('refuses what reaches across blocks', async () => {
    // An opener without its closer.
    const b = await base(MARKDOWN);
    expect(patchPacked(b, MARKDOWN.replace('Fish soup', '```\nFish soup'), OPTIONS, cache, LIMITS)).toBeNull();
    // A heading: where sections end depends on it.
    expect(patchPacked(b, MARKDOWN.replace('### Where to eat', '## Where to eat'), OPTIONS, cache, LIMITS)).toBeNull();
    // A list item beside a list: the engine joins them.
    expect(patchPacked(b, MARKDOWN.replace('1. first', '- first'), OPTIONS, cache, LIMITS)).toBeNull();
    // The rules block.
    const own = await base(OWN_RULES + MARKDOWN);
    expect(patchPacked(own, (OWN_RULES + MARKDOWN).replace('p.note', 'p.other'), OPTIONS, cache, LIMITS)).toBeNull();
    // A document that numbers its footnotes is never patched.
    const noted = await base(`${MARKDOWN}\nA claim.[^1]\n\n[^1]: The note.\n`);
    expect(noted.patchable).toBe(false);
  });

  it('leaves small documents and large islands to the whole parse', async () => {
    const b = await base(MARKDOWN);
    const next = MARKDOWN.replace('Fish soup', 'Fish stew');
    expect(planPatch(b, next, { minSize: 1_000_000, maxIsland: 4000 })).toBeNull();
    expect(planPatch(b, next, { minSize: 0, maxIsland: 10 })).toBeNull();
  });
});
