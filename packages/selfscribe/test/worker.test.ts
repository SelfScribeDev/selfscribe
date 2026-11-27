// The worker's import-resolution loop and message protocol, without a real Worker: the
// handler from worker-core runs in this thread, wired to connectWorker by an in-memory port.

import { beforeAll, describe, expect, it } from 'vitest';
import { init } from '../src/node.js';
import { connectWorker, type WorkerPort } from '../src/worker.js';
import {
  createWorkerHandler,
  type FileCache,
  type FromWorker,
  MAX_ROUNDS,
  parseWithImports,
  parseWithImportsPacked,
  type ToWorker,
  unpackResult,
} from '../src/worker-core.js';

beforeAll(async () => {
  await init();
});

const rules = (body: string) => `~~~ selfscribe\n${body}\n~~~\n`;

function fetcher(files: Record<string, string>) {
  const calls: string[][] = [];
  const fetch = async (keys: string[]): Promise<[string, string | null][]> => {
    calls.push(keys);
    return keys.map((k) => [k, files[k] ?? null]);
  };
  return { calls, fetch };
}

describe('parseWithImports', () => {
  it('fetches nested imports round by round, then parses from the cache', async () => {
    const { calls, fetch } = fetcher({
      'a.self': rules('use b.self\nline ! _ -> p.a'),
      'b.self': rules('line ? _ -> p.b'),
    });
    const cache: FileCache = new Map();
    const src = `${rules('use a.self')}! x\n? y\n`;
    const r = await parseWithImports(src, {}, cache, fetch);
    expect(calls).toEqual([['a.self'], ['b.self']]);
    expect(r.html).toBe('<p class="a">x</p>\n<p class="b">y</p>\n');
    expect(r.diagnostics).toEqual([]);
    expect(r.imports.every((i) => i.resolved)).toBe(true);
    expect(r.rules.map((x) => x.origin.file)).toEqual(['b.self', 'a.self']);
    await parseWithImports(src, {}, cache, fetch);
    expect(calls).toHaveLength(2); // all cached
  });

  it('resolves includes the same way', async () => {
    const { calls, fetch } = fetcher({ 'part.self': '# 😀 included\n' });
    const src = `${rules('line !include _ -> include\nline # _ -> h1')}!include part.self\nafter\n`;
    const r = await parseWithImports(src, {}, new Map(), fetch);
    expect(calls).toEqual([['part.self']]);
    expect(r.html).toBe('<h1>😀 included</h1>\n<p>after</p>\n');
    expect(r.blocks[0]?.from).toBe(src.lastIndexOf('!include'));
  });

  it('asks once for a missing file and reports it', async () => {
    const { calls, fetch } = fetcher({});
    const cache: FileCache = new Map();
    const r = await parseWithImports(`${rules('use gone.self')}x\n`, {}, cache, fetch);
    expect(calls).toEqual([['gone.self']]);
    expect(r.diagnostics.map((d) => d.message)).toEqual(["cannot resolve import 'gone.self'"]);
    expect(cache.get('gone.self')).toBeNull();
    await parseWithImports(`${rules('use gone.self')}x\n`, {}, cache, fetch);
    expect(calls).toHaveLength(1);
  });

  it('never asks for keys with `..` (D67), and survives a failing host', async () => {
    const { calls, fetch } = fetcher({});
    const r = await parseWithImports(`${rules('use ../up.self')}x\n`, {}, new Map(), fetch);
    expect(calls).toEqual([]);
    expect(r.diagnostics.map((d) => d.message)).toEqual(["cannot resolve import '../up.self'"]);
    const failing = async (): Promise<[string, string | null][]> => {
      throw new Error('offline');
    };
    const f = await parseWithImports(`${rules('use a.self')}x\n`, {}, new Map(), failing);
    expect(f.diagnostics.map((d) => d.message)).toEqual(["cannot resolve import 'a.self'"]);
  });

  it(`stops after ${MAX_ROUNDS} rounds`, async () => {
    let n = 0;
    const calls: string[][] = [];
    const endless = async (keys: string[]): Promise<[string, string | null][]> => {
      calls.push(keys);
      return keys.map((k) => [k, rules(`use c${++n}.self`)]);
    };
    const r = await parseWithImports(`${rules('use c0.self')}x\n`, {}, new Map(), endless);
    expect(calls).toHaveLength(MAX_ROUNDS);
    expect(r.imports.some((i) => !i.resolved)).toBe(true);
  });

  it('returns UTF-16 offsets for everything', async () => {
    const src = '# 日本 😀\n\n*a*\n';
    const r = await parseWithImports(src, {}, new Map(), fetcher({}).fetch);
    const em = r.decorations.find((d) => d.class === 'self-t-em');
    expect(em?.from).toBe(src.indexOf('*a*'));
    expect(r.blocks[1]?.from).toBe(src.indexOf('*a*'));
    expect(r.settings.indent).toBe(2);
    expect(r.css).toBe('');
  });
});

/** A worker and its handler in one thread, talking through queued messages. */
function inMemoryWorker(): WorkerPort & { sent: ToWorker[]; terminated: boolean } {
  let listener: ((ev: { data: FromWorker }) => void) | null = null;
  const port = {
    sent: [] as ToWorker[],
    terminated: false,
    postMessage(msg: ToWorker) {
      port.sent.push(msg);
      const copy = structuredClone(msg);
      queueMicrotask(() => handle(copy));
    },
    addEventListener(_type: 'message', l: (ev: { data: FromWorker }) => void) {
      listener = l;
    },
    terminate() {
      port.terminated = true;
    },
  };
  const handle = createWorkerHandler((msg) => {
    const copy = structuredClone(msg);
    queueMicrotask(() => listener?.({ data: copy }));
  }, init());
  return port;
}

describe('connectWorker + createWorkerHandler', () => {
  it('parses, answers file requests through resolve, caches, and invalidates', async () => {
    const disk: Record<string, string> = { 'a.self': rules('line ! _ -> p.one') };
    const asked: string[] = [];
    const port = inMemoryWorker();
    const w = connectWorker(port, async (key) => {
      asked.push(key);
      return disk[key] ?? null;
    });
    const src = `${rules('use a.self')}! x\n`;
    expect((await w.parse(src)).html).toBe('<p class="one">x</p>\n');
    expect((await w.parse(src)).html).toBe('<p class="one">x</p>\n');
    expect(asked).toEqual(['a.self']);
    disk['a.self'] = rules('line ! _ -> p.two');
    w.invalidate('a.self');
    expect((await w.parse(src)).html).toBe('<p class="two">x</p>\n');
    expect(asked).toEqual(['a.self', 'a.self']);
    w.invalidate();
    await w.parse(src);
    expect(asked).toHaveLength(3);
  });

  it('parses bytes and runs concurrent parses independently', async () => {
    const w = connectWorker(inMemoryWorker(), async () => null);
    const [a, b] = await Promise.all([w.parse(new TextEncoder().encode('# a\n')), w.parse('# b\n', { forms: true })]);
    expect(a.html).toBe('<h1>a</h1>\n');
    expect(b.html).toBe('<h1>b</h1>\n');
  });

  it('keeps the rule table itself while the rules do not change', async () => {
    const w = connectWorker(inMemoryWorker(), async () => null);
    const head = rules('line ! _ -> p.one');
    const a = await w.parse(`${head}! x\n`);
    const b = await w.parse(`${head}! x and more\n`);
    // Typing in the body: the same array, so what is cached on it stays.
    expect(b.rules).toBe(a.rules);
    expect(b.rules.length).toBeGreaterThan(0);
    const c = await w.parse(`${rules('line ! _ -> p.two')}! x\n`);
    expect(c.rules).not.toBe(a.rules);
    expect(c.rules.some((r) => r.classes.includes('two'))).toBe(true);
    // Back to the first rules: equal, though a new array (only the last one is kept).
    const d = await w.parse(`${head}! x\n`);
    expect(d.rules).toEqual(a.rules);
    // A parse whose answer nobody waits for still counts: the next one is not mixed up.
    const [e, f] = await Promise.all([w.parse(`${head}! y\n`), w.parse(`${rules('line ! _ -> p.three')}! y\n`)]);
    expect(e.rules).toEqual(a.rules);
    expect(f.rules.some((r) => r.classes.includes('three'))).toBe(true);
  });

  it('treats a rejecting resolve as missing', async () => {
    const w = connectWorker(inMemoryWorker(), async () => {
      throw new Error('denied');
    });
    const r = await w.parse(`${rules('use a.self')}x\n`);
    expect(r.diagnostics.map((d) => d.message)).toEqual(["cannot resolve import 'a.self'"]);
  });

  it('rejects pending and later parses after terminate', async () => {
    const port = inMemoryWorker();
    const w = connectWorker(port, () => new Promise(() => {})); // never answers
    const pending = w.parse(`${rules('use a.self')}x\n`);
    await new Promise((r) => setTimeout(r, 10));
    w.terminate();
    expect(port.terminated).toBe(true);
    await expect(pending).rejects.toThrow(/terminated/);
    await expect(w.parse('x')).rejects.toThrow(/terminated/);
  });
});

describe('parsing only what changed, through the handler', () => {
  const para = (i: number) => `Paragraph ${i} about the ferry, with **bold** words and \`code\`.`;
  const text = (changed: string) => ['# Title', '', para(1), '', changed, '', '- one', '- two', '', para(3), ''].join('\n');

  it('answers an edit from the last result, the same as a whole parse, and the check stays quiet', async () => {
    const posted: FromWorker[] = [];
    const how: string[] = [];
    const handle = createWorkerHandler((msg) => posted.push(structuredClone(msg)), init(), { minSize: 0, maxIsland: 4000, checkAfter: 20, report: (h) => how.push(h) });
    const ask = async (id: number, source: string) => {
      handle({ type: 'parse', id, source, options: { path: 'a.self' } });
      for (let i = 0; i < 200 && !posted.some((m) => m.type === 'packed' && m.id === id); i++) await new Promise((r) => setTimeout(r, 5));
      const msg = posted.find((m) => m.type === 'packed' && m.id === id);
      if (msg?.type !== 'packed') throw new Error('no answer');
      return msg.packed;
    };
    const first = await ask(1, text(para(2)));
    // The editor says "this document changed" after every edit, for documents that embed it.
    // That is no reason to forget its last result: it does not import itself.
    handle({ type: 'invalidate', key: 'a.self' });
    const second = await ask(2, text(`${para(2)} And more.`));
    expect(how).toEqual(['whole', 'patch']);
    const whole = await parseWithImportsPacked(text(`${para(2)} And more.`), { path: 'a.self' }, new Map(), fetcher({}).fetch);
    expect(second.htmls).toEqual(whole.htmls);
    expect(Array.from(second.spans)).toEqual(Array.from(whole.spans));
    expect(Array.from(second.decorations)).toEqual(Array.from(whole.decorations));
    // The blocks that did not change are the same strings in the same places, moved along.
    expect(second.htmls.length).toBe(first.htmls.length);
    expect(second.htmls[3]).toBe(first.htmls[3]);
    expect(second.spans[6]).toBe((first.spans[6] as number) + ' And more.'.length);
    // The rules did not change: they are not sent again.
    expect(second.rulesSame).toBe(true);
    // When typing pauses the whole text is parsed and compared: no complaint.
    await new Promise((r) => setTimeout(r, 150));
    expect(posted.some((m) => m.type === 'stale')).toBe(false);
    // Typing goes on from the checked result.
    await ask(3, text(`${para(2)} And more still.`));
    // A changed file that the document may read, or "everything changed", drops the result.
    handle({ type: 'invalidate' });
    await ask(4, text(`${para(2)} And more still, again.`));
    expect(how).toEqual(['whole', 'patch', 'patch', 'whole']);
  });

  it('tells the main thread when asked to: `onStale` reaches the host', async () => {
    let listener: ((ev: { data: FromWorker }) => void) | null = null;
    const port: WorkerPort = {
      postMessage: () => undefined,
      addEventListener: (_t, l) => {
        listener = l;
      },
      terminate: () => undefined,
    };
    const seen: (string | null)[] = [];
    connectWorker(port, async () => null, (path) => seen.push(path));
    (listener as unknown as (ev: { data: FromWorker }) => void)({ data: { type: 'stale', path: 'a.self' } });
    expect(seen).toEqual(['a.self']);
  });
});

describe('packed results (track L)', () => {
  const doc = `${rules('use markdown\nline !! _ -> p.alert { color: red }')}# Title 日本 😀\n\nSome *em* and **strong** text.\n\n!! alert\n\n| a | b |\n| 1 | 2 |\n\n\`\`\`\ncode\n\`\`\`\n`;

  it('unpacks to exactly the plain result, with html joined on demand', async () => {
    const plain = await parseWithImports(doc, {}, new Map(), fetcher({}).fetch);
    const packed = await parseWithImportsPacked(doc, {}, new Map(), fetcher({}).fetch);
    expect(packed.html).toBeNull(); // D65: the blocks joined, so it is not sent
    expect(packed.decorations).toBeInstanceOf(Uint32Array);
    const back = unpackResult(structuredClone(packed));
    expect(back.blocks).toEqual(plain.blocks);
    expect(back.decorations).toEqual(plain.decorations);
    expect(back.html).toBe(plain.html);
    expect({ ...back }).toEqual({ ...plain });
  });

  it('transfers the typed arrays instead of copying them', async () => {
    const posted: { msg: FromWorker; transfer?: ArrayBuffer[] }[] = [];
    const handle = createWorkerHandler((msg, transfer) => posted.push({ msg, transfer }), init());
    handle({ type: 'parse', id: 1, source: doc, options: {} });
    await expect.poll(() => posted.length).toBe(1);
    const { msg, transfer } = posted[0] as { msg: FromWorker; transfer?: ArrayBuffer[] };
    expect(msg.type).toBe('packed');
    if (msg.type !== 'packed') return;
    expect(transfer).toEqual([msg.packed.spans.buffer, msg.packed.decorations.buffer]);
  });
});
