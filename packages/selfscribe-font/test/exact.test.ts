// The font reads a line as the engine does: every rule gets a colour of its own, the font's
// bytes are run through a shaper, and each letter's colour is compared with the innermost rule
// the engine puts there. First lines chosen for their traps, then random ones.

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { decorations, init, parse } from 'selfscribe/node';
import { LENGTH_WORDS } from 'selfscribe/length';
import { compileRules } from 'selfscribe-cm6/pattern';
import { compileFont } from '../src/index.js';
import { Shaper } from './shaper.js';

const base = new Uint8Array(readFileSync(new URL('../assets/mono.bin', import.meta.url)));

/** `where  pattern  -> target modifiers`; each gets a colour. */
const SETS: Record<string, string[]> = {
  markdown: [
    'line    # _      -> h1',
    'line    ## _     -> h2',
    'line    - [ ] _  -> li.task   group ul',
    'line    - _      -> li        group ul',
    'line    _#. _    -> li        group ol',
    'line    > _      -> p         group blockquote',
    'line    ---      -> hr',
    'inline  ![_](_)  -> span title=_2',
    'inline  [_](_)   -> a href=_2',
    'inline  **_**    -> strong',
    'inline  *_*      -> em',
    'inline  ~~_~~    -> del',
    'inline  `_`      -> code      verbatim',
  ],
  marks: [
    'line    Ana: _     -> div.ana',
    'line    == _ ==    -> div.head',
    'line    _ TO:      -> div.to',
    'line    [^_]: _    -> div.note   title=_1',
    'line    | _ |      -> div.row',
    'inline  <_>        -> span.time  bound',
    'inline  [[_]]      -> span.key',
    'inline  [_]        -> b',
    'inline  \\__\\_    -> u          bound',
    'inline  {_|_}      -> span.pair  title=_2 _1',
    'inline  (+_)       -> span.plus',
    'word    TODO       -> span.todo',
    'word    @_         -> span.who',
    'word    #_/_       -> span.tag   title=_2 _1',
  ],
};

const colourOf = (i: number): string => `#${(0x100000 + i * 0x0a1b2d).toString(16).slice(0, 6)}`;

interface Kit {
  shaper: Shaper;
  head: string;
  colours: Map<number, string>;
  left: { id: number; why: string }[];
}

function kit(rules: string[], length = false): Kit {
  const head = `~~~ selfscribe\n${rules.map((r, i) => `${r}  { ${colourOf(i)} }`).join('\n')}\n~~~\n`;
  const doc = parse(head);
  expect(doc.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  const made = compileFont({ rules: compileRules(doc.rules, head), base, family: 'Test', marks: 'shown', length: length ? LENGTH_WORDS : undefined });
  const colours = new Map(doc.rules.map((r) => [r.id, r.style?.decls[0]?.replace('color: ', '') ?? '']));
  doc.free();
  return { shaper: new Shaper(made.bytes), head, colours, left: made.left };
}

/** The colour of each character of `line` by the engine: the innermost rule over it. */
function engine(k: Kit, line: string): (string | null)[] {
  const doc = parse(k.head + line);
  const at = k.head.length;
  const out = Array<string | null>(line.length).fill(null);
  const size = Array<number>(line.length).fill(Infinity);
  for (const d of decorations(doc)) {
    if (d.rule === null || d.kind !== 'node') continue;
    for (let i = Math.max(d.from, at); i < d.to; i++) {
      if (d.to - d.from > (size[i - at] as number)) continue;
      size[i - at] = d.to - d.from;
      out[i - at] = k.colours.get(d.rule) ?? null;
    }
  }
  doc.free();
  return out;
}

/** Same colours, spaces aside (a space shows no colour, and line ends are trimmed). */
function compare(k: Kit, line: string): string | null {
  const want = engine(k, line);
  const got = k.shaper.shape(line).colours.map((c) => c?.slice(0, 7) ?? null);
  const name = (c: string | null | undefined): string => (c ? String([...k.colours.values()].indexOf(c)) : '.').padStart(2);
  const bad = [...line].some((c, i) => c !== ' ' && c !== '\\' && want[i] !== got[i]);
  return bad ? `${[...line].map((c) => c.padStart(2)).join('')}\n${want.map(name).join('')}  engine\n${got.map(name).join('')}  font` : null;
}

function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// More, or others: SELFSCRIBE_FONT_RUNS=20000 SELFSCRIBE_FONT_SEED=3.
const RUNS = Number(process.env.SELFSCRIBE_FONT_RUNS ?? 1500);
const SEED = Number(process.env.SELFSCRIBE_FONT_SEED ?? 7);

const PIECES: Record<string, string[]> = {
  markdown: ['# ', '## ', '- ', '- [ ] ', '12. ', '> ', '---', '**', '**', '*', '*', '`', '`', '~~', '[', '](', ')', '![', ' ', ' ', 'a', 'bc', 'd e', '\\*', '\\', '1'],
  marks: ['Ana: ', '== ', ' ==', ' TO:', '[^', ']: ', '| ', ' |', '<', '>', '[[', ']]', '[', ']', '_', '_', '{', '|', '}', '(+', ')', 'TODO', '@', '#', '/', ' ', ' ', 'a', 'b.c', 'x', '\\_', '9'],
};

const TRAPS: Record<string, string[]> = {
  markdown: [
    '# A **bold** title', '- plain', '- [ ] a *task*', '  - indented', '3. third', '--- ', '--- x', '#no', '**a', '***c***', '** a **', '****', '*a `b*` c*', '`*a*`', '*a **b** c*',
    '[a](b) [](x) [c](d)', '![](x.png)', '![alt](x.png)', '[see [a](b)](c)', '~~a~~ *b* `c`', '\\*a\\* *b*', '2 * 3 * 4', '> quoted *text*', '# ', 'a', '**a** b **c** d **e**', '*a [b*](c) d*',
  ],
  marks: [
    'Ana: hello <18:02> you', '== Lake | trip ==', 'CUT TO:', '[^1]: a note', '| a | b |', 'a <b>c', '<a> b', 'snake_case_name _u_', '[[Ctrl]] + [K]', '{a|b}', '{|b}', '(+1)', 'TODO: x', 'xTODO TODOx TODO',
    'hi @ana, @a.b. email@host', '#a/b/c #a/b', '[a [b]]', 'Ana: [[k]] @tom (+2)', '_a_b_', '@@x', '#x', '== a [k] ==', '@a-b-', 'Ana:',
  ],
};

describe('the font reads as the engine does', () => {
  beforeAll(() => init());

  for (const [name, rules] of Object.entries(SETS)) {
    it(`${name}: chosen lines`, () => {
      const k = kit(rules);
      expect(k.left).toEqual([]);
      expect((TRAPS[name] as string[]).flatMap((l) => compare(k, l) ?? [])).toEqual([]);
    });

    it(`${name}: random lines`, () => {
      const k = kit(rules);
      const next = random(SEED);
      const pieces = PIECES[name] as string[];
      const wrong: string[] = [];
      const runs = RUNS;
      for (let i = 0; i < runs; i++) {
        const line = Array.from({ length: 2 + Math.floor(next() * 11) }, () => pieces[Math.floor(next() * pieces.length)]).join('');
        const bad = compare(k, line);
        if (bad) wrong.push(bad);
      }
      // The slider changes nothing until it is moved.
      const slides = kit(rules, true);
      for (let i = 0; i < runs / 6; i++) {
        const line = Array.from({ length: 2 + Math.floor(next() * 11) }, () => pieces[Math.floor(next() * pieces.length)]).join('');
        const bad = compare(slides, line);
        if (bad) wrong.push(bad);
      }
      if (wrong.length) console.log(`${wrong.length} of ${runs}\n${wrong.sort((a, b) => a.length - b.length).slice(0, 14).join('\n\n')}`);
      expect(wrong.length).toBe(0);
    });
  }
});
