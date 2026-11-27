// The dictionary (v1.2 track H): every example parses cleanly, every word the rules language
// has (vocab.ts, and the tables of the spec itself) has an entry, ids are unique and every
// link resolves, and the hover-card vocabulary is derived from it.

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse, render_html } from 'selfscribe/node';
import {
  CATEGORIES,
  DICTIONARY,
  ELEMENT_GROUPS,
  PLUGIN_NAMES,
  PLUGIN_TARGETS,
  PLUGIN_RULES,
  REFUSED_TARGETS,
  elementTopic,
  entry,
  inlineTokens,
  linksOf,
  search,
  specParts,
  targetTopic,
} from '../src/dictionary.js';
import { ATTRIBUTES, DIRECTIVES, ELEMENTS, HINTS, KEYS, MODIFIERS, PLUGINS, RESERVED, SETTINGS, WHERE, describeTargetWord, lookup } from '../src/vocab.js';
import { wordAt } from '../src/assist.js';
import { ready } from './helpers.js';

const repo = `${process.cwd()}/../..`;
const text = (path: string): string => new TextDecoder().decode(readFileSync(`${repo}/${path}`));

beforeAll(async () => {
  await ready;
});

/** Topic ids other tracks link to (docs/tracks/v1.2-tracks.md, cross-track ids). */
const BRIEF_TOPICS = [
  'start',
  'concept-document',
  'concept-rules-block',
  'concept-rule',
  'concept-rulebook',
  'concept-library',
  'concept-project',
  'concept-workbook',
  'concept-scope',
  'concept-plugin',
  'mode-source',
  'mode-hybrid',
  'mode-preview',
  'mode-split',
  'shortcuts',
  'word-where-inline',
  'word-modifier-group',
  'word-target-mermaid',
];

describe('dictionary data', () => {
  it('has unique ids, known categories and non-empty text', () => {
    const ids = DICTIONARY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const cats = new Set(CATEGORIES.map((c) => c.id));
    for (const e of DICTIONARY) {
      expect(cats.has(e.category), e.id).toBe(true);
      expect(e.term.length, e.id).toBeGreaterThan(0);
      expect(e.summary.length, e.id).toBeGreaterThan(0);
      expect(e.summary.includes('\n'), `${e.id} summary is one line`).toBe(false);
      expect(e.body.length, e.id).toBeGreaterThan(0);
      expect(e.spec, e.id).toMatch(/^(0[1-6] §\d|D\d)/);
      if (e.id.startsWith('word-')) expect(e.id, 'word ids are word-KIND-WORD').toMatch(/^word-[a-z]+-[a-z0-9-]+$/);
    }
    for (const c of CATEGORIES) expect(DICTIONARY.some((e) => e.category === c.id), c.id).toBe(true);
  });

  it('has every topic id the other tracks link to', () => {
    for (const id of BRIEF_TOPICS) expect(entry(id), id).toBeDefined();
  });

  it('resolves every see-also and body link', () => {
    for (const e of DICTIONARY) {
      for (const id of [...e.seeAlso, ...linksOf(e)]) expect(entry(id), `${e.id} -> ${id}`).toBeDefined();
      expect(e.seeAlso.includes(e.id), `${e.id} links to itself`).toBe(false);
    }
  });

  it('gives every word an example (only editor topics may have none)', () => {
    for (const e of DICTIONARY) {
      if (e.kind === 'mode' || e.kind === 'editor' || e.kind === 'topic') continue;
      expect(e.examples.length, e.id).toBeGreaterThan(0);
    }
  });

  it('parses every example with zero errors, and warnings only where the entry says so', () => {
    let n = 0;
    for (const e of DICTIONARY) {
      for (const ex of e.examples) {
        const doc = parse(ex.text, { path: 'help/example.self', plugins: [...PLUGIN_TARGETS, ...(ex.plugins ?? [])] });
        try {
          const diags = doc.diagnostics.map((d) => `${d.severity} ${d.line}:${d.col} ${d.message}`);
          const errors = doc.diagnostics.filter((d) => d.severity === 'error');
          expect(errors, `${e.id}: ${ex.title}\n${ex.text}\n${diags.join('\n')}`).toEqual([]);
          const warnings = doc.diagnostics.filter((d) => d.severity === 'warning');
          if (ex.expect) expect(warnings.map((d) => d.message).join('\n'), `${e.id} expects a warning`).toContain(ex.expect);
          else expect(warnings, `${e.id}: ${ex.title}\n${diags.join('\n')}`).toEqual([]);
          const html = render_html(doc).html;
          if (!ex.expect && !ex.text.endsWith('\n~~~\n')) expect(html.trim().length, `${e.id}: ${ex.title} renders something`).toBeGreaterThan(0);
          expect(ex.text.startsWith('~~~ selfscribe\n') || !ex.text.includes('~~~ selfscribe'), `${e.id}: the rules block comes first`).toBe(true);
          n++;
        } finally {
          doc.free();
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(100);
  });

  it('shows what each example is about', () => {
    const probes: Record<string, RegExp> = {
      'word-where-inline': /<strong>strong<\/strong>/,
      'word-where-block': /<aside class="tip[^"]*">/,
      'word-pattern-digit-slot': /<ol><li>first<\/li><li>second<\/li><li>tenth<\/li><\/ol>/,
      'word-modifier-nest': /<li>Fruit<ul><li>Apples<\/li>/,
      'word-modifier-split': /<td>Earth<\/td>/,
      'word-modifier-bound': /a\+b\+c stays as typed, but <ins>this is inserted<\/ins>/,
      'word-setting-slot': /<strong>Strong<\/strong>.*snake_case_names/,
      'word-directive-off': /\*single stars\* stay as typed, <strong>double stars<\/strong>/,
      'word-target-var': /Launch party on Friday/,
      'word-target-emoji': /🚀/,
      'word-target-ruby': /<ruby>漢<rt>kan<\/rt><\/ruby>/,
      'word-attribute-datetime': /<time datetime="2026-09-30">2026-09-30<\/time>/,
      'word-target-mermaid': /data-self-plugin="mermaid"/,
      'word-target-chart': /data-self-plugin="chart"/,
      'word-syntax-arrow': /<span class="arrow[^"]*">-&gt;<\/span>/,
    };
    for (const [id, re] of Object.entries(probes)) {
      const ex = entry(id)?.examples[0];
      expect(ex, id).toBeDefined();
      const doc = parse(ex?.text ?? '', { path: 'help/example.self', plugins: [...PLUGIN_TARGETS] });
      try {
        expect(render_html(doc).html, id).toMatch(re);
      } finally {
        doc.free();
      }
    }
  });
});

describe('coverage of the rules language', () => {
  it('has an entry for every word of vocab.ts, and vocab words point at it', () => {
    const groups = { WHERE, DIRECTIVES, SETTINGS, MODIFIERS, KEYS, HINTS, PLUGINS, RESERVED, ATTRIBUTES };
    for (const [name, words] of Object.entries(groups)) {
      for (const w of words) {
        expect(w.topic, `${name} ${w.word}`).toBeDefined();
        const e = entry(w.topic ?? '');
        expect(e, `${name} ${w.word} -> ${w.topic}`).toBeDefined();
        expect(w.doc, `${name} ${w.word} doc comes from the dictionary`).toBe(e?.summary);
        expect(w.spec).toBe(e?.spec);
      }
    }
    for (const el of Object.keys(ELEMENTS)) expect(elementTopic(el), el).not.toBeNull();
  });

  it('groups every allowlisted element exactly once', () => {
    const all = ELEMENT_GROUPS.flatMap((g) => [...g.elements]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(Object.keys(ELEMENTS).sort());
    // D43's allowlist, written out in the decisions.
    const d43 = /\*\*Elements:\*\* allowlist ([\s\S]*?)`\. Anything/.exec(text('docs/01-DECISIONS.md'))?.[1] ?? '';
    const listed = d43.replace(/[`\n]/g, ' ').split(/\s+/).filter(Boolean);
    expect(listed.length).toBeGreaterThan(60);
    expect([...all].sort()).toEqual([...listed].sort());
    expect([...REFUSED_TARGETS]).toEqual(['script', 'iframe', 'object', 'embed', 'style', 'link', 'meta', 'base', 'form']);
  });

  it('has an entry for every modifier, directive and setting in the spec tables', () => {
    const kernel = text('spec/01-kernel.md');
    const rules = text('spec/02-rules.md');
    // 01 §2: directive table and settings table (first column, first word in backticks).
    const firstCells = (md: string, header: string): string[] => {
      const at = md.indexOf(header);
      const out: string[] = [];
      for (const line of md.slice(at).split('\n').slice(2)) {
        if (!line.startsWith('|')) break;
        const cell = line.split('|')[1] ?? '';
        for (const m of cell.matchAll(/`([^`]+)`/g)) out.push((m[1] ?? '').split(/[\s=[]/)[0] ?? '');
      }
      return out.filter((w) => /^[a-z]/.test(w));
    };
    const directives = firstCells(kernel, '| First token | Meaning |');
    expect(directives).toEqual(expect.arrayContaining(['use', 'scope', 'set', 'off', 'inline', 'line', 'block', 'word', 'rule']));
    for (const d of directives) {
      const id = ['inline', 'line', 'block', 'word'].includes(d) ? `word-where-${d}` : `word-directive-${d}`;
      expect(entry(id), d).toBeDefined();
    }
    const settings = firstCells(kernel, '| Key | Default | Effect |');
    expect(settings).toEqual(['rules', 'blanklines', 'linebreaks', 'indent', 'title', 'slot', 'project']);
    for (const s of settings) expect(entry(`word-setting-${s}`), s).toBeDefined();
    const modifiers = firstCells(rules, '| Modifier | Effect |');
    expect(modifiers).toEqual(expect.arrayContaining(['verbatim', 'group', 'nest', 'split', 'fold', 'keep', 'bound', 'input', 'as']));
    for (const m of modifiers) expect(entry(`word-modifier-${m}`), m).toBeDefined();
    const where = firstCells(rules, '| WHERE | Matches | Notes |');
    expect(where).toEqual(['inline', 'line', 'block', 'word']);
    const keys = firstCells(rules, '| Key | Meaning |');
    for (const k of keys) expect(entry(`word-key-${k}`) ?? entry(`word-modifier-${k}`), k).toBeDefined();
    // Full-form keys (D20).
    for (const k of ['where', 'match', 're', 'out', 'style', 'editor', 'doc']) expect(entry(`word-key-${k}`), k).toBeDefined();
    for (const h of ['colour', 'icon', 'bold', 'italic', 'hide']) expect(entry(`word-hint-${h}`), h).toBeDefined();
  });

  it('has an entry for every built-in plugin target (04 §3) and every catalog plugin', () => {
    const targets = text('spec/04-targets-plugins.md');
    const table = targets.slice(targets.indexOf('| Target | Input | Output |'));
    const names = [...table.matchAll(/^\| `([a-z]+)`(?: \/ `([a-z]+)`)?/gm)].flatMap((m) => [m[1], m[2]].filter(Boolean) as string[]);
    expect(names).toEqual(expect.arrayContaining(['emoji', 'mermaid', 'math', 'csv', 'tsv', 'var', 'hidden', 'include']));
    for (const n of names) expect(entry(`word-target-${n}`), n).toBeDefined();
    for (const n of ['mermaid', 'math', 'chart', 'graphviz', 'uml', 'music', 'qr', 'embed', 'html', 'latex']) {
      const e = entry(`word-target-${n}`);
      expect(e?.kind, n).toBe('plugin');
      for (const rule of PLUGIN_RULES[n] ?? []) expect(e?.examples[0]?.text, `${n} example uses its catalog rule`).toContain(rule);
    }
    expect(entry('word-target-hidden')).toBeDefined();
    expect(entry('word-target-text')?.kind).toBe('target');
  });

  it('maps targets to topics', () => {
    expect(targetTopic('h2')).toBe('word-target-headings');
    expect(targetTopic('li.task.done')).toBe('word-target-lists');
    expect(targetTopic('text')).toBe('word-target-text');
    expect(targetTopic('mermaid')).toBe('word-target-mermaid');
    expect(targetTopic('script')).toBe('word-target-refused');
    expect(targetTopic('blink')).toBe('word-target-unknown');
    expect(describeTargetWord('blockquote').topic).toBe('word-target-blocks');
    expect(describeTargetWord('chart', ['chart']).topic).toBe('word-target-chart');
  });
});

describe('markup, search and hover links', () => {
  it('reads code, strong and links', () => {
    expect(inlineTokens('Use `x` and **y**, see [[word-where-line]] or [[word-where-block|blocks]].')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'code', text: 'x' },
      { kind: 'text', text: ' and ' },
      { kind: 'strong', text: 'y' },
      { kind: 'text', text: ', see ' },
      { kind: 'link', id: 'word-where-line', text: 'line' },
      { kind: 'text', text: ' or ' },
      { kind: 'link', id: 'word-where-block', text: 'blocks' },
      { kind: 'text', text: '.' },
    ]);
    expect(inlineTokens('a ```` ``` _ ```` b')[1]).toEqual({ kind: 'code', text: '``` _' });
  });

  it('finds words instantly, exact terms first', () => {
    expect(search('nest')[0]?.entry.id).toBe('word-modifier-nest');
    expect(search('group')[0]?.entry.id).toBe('word-modifier-group');
    expect(search('workbook')[0]?.entry.id).toBe('concept-workbook');
    expect(search('mermaid')[0]?.entry.id).toBe('word-target-mermaid');
    expect(search('checkbox').map((h) => h.entry.id)).toContain('word-modifier-input');
    expect(search('regex')[0]?.entry.id).toBe('word-key-re');
    expect(search('   ')).toEqual([]);
    expect(search('zzqqxx')).toEqual([]);
  });

  it('links spec references to the site pages', () => {
    expect(specParts('02 §4, D29')).toEqual([
      { text: '02 §4', page: '02-rules.html', anchor: 's4' },
      { text: 'D29', page: 'decisions.html', anchor: 'd29' },
    ]);
  });

  it('gives hover cards a topic for every word they explain', () => {
    const line = 'line  - _  -> li  group ul  nest  { color: red }  as item';
    expect(wordAt(line, 1, false)?.word.topic).toBe('word-where-line');
    expect(wordAt(line, line.indexOf('li '), false)?.word.topic).toBe('word-target-lists');
    expect(wordAt(line, line.indexOf('group') + 1, false)?.word.topic).toBe('word-modifier-group');
    expect(wordAt(line, line.indexOf('nest') + 1, false)?.word.topic).toBe('word-modifier-nest');
    expect(wordAt(line, line.indexOf('->') + 1, false)?.word.topic).toBe('word-syntax-arrow');
    expect(wordAt(line, line.indexOf('_'), false)?.word.topic).toBe('word-pattern-slot');
    expect(wordAt(line, line.indexOf(' as ') + 2, false)?.word.topic).toBe('word-modifier-as');
    expect(wordAt('line  _#. _  -> li', 7, false)?.word.topic).toBe('word-pattern-digit-slot');
    expect(wordAt('block  ``` _ ... ```  -> code', 13, false)?.word.topic).toBe('word-pattern-ellipsis');
    expect(wordAt('use markdown', 1, false)?.word.topic).toBe('word-directive-use');
    expect(wordAt('set slot $', 5, false)?.word.topic).toBe('word-setting-slot');
    expect(wordAt('  editor colour red, hide', 4, true)?.word.topic).toBe('word-key-editor');
    expect(wordAt('  editor colour red, hide', 22, true)?.word.topic).toBe('word-hint-hide');
    expect(wordAt('inline [_](_) -> a href=_2', 20, false)?.word.topic).toBe('word-attribute-href');
    expect(wordAt('line x _ -> p { color: red }', 17, false)?.word.topic).toBe('word-syntax-style');
    expect(wordAt('  style  color: red', 10, true)?.word.topic).toBe('word-key-style');
    expect(wordAt('use comments', 6, false)?.word.topic).toBe('word-use-comments');
    expect(lookup('verbatim')?.topic).toBe('word-modifier-verbatim');
  });
});
