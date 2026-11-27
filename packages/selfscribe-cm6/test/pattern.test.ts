import { beforeAll, describe, expect, it } from 'vitest';
import { compileRules, inferSlotChars, matchElems, matchLineRule, parsePattern, slotSettings, validWith } from '../src/pattern.js';
import { engineResult, ready } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const rulesOf = (source: string) => engineResult(source).rules;

describe('parsePattern', () => {
  it('splits literals, numbered and bare slots, and digit slots', () => {
    expect(parsePattern('[_](_)', 'inline')?.open).toEqual([
      { kind: 'lit', text: '[' },
      { kind: 'slot', n: 1 },
      { kind: 'lit', text: '](' },
      { kind: 'slot', n: 2 },
      { kind: 'lit', text: ')' },
    ]);
    expect(parsePattern('$#. $', 'line', '$')?.open).toEqual([{ kind: 'digits' }, { kind: 'lit', text: '. ' }, { kind: 'slot', n: 1 }]);
    expect(parsePattern('[url=_2]_1[/url]', 'inline')?.open.map((e) => (e.kind === 'slot' ? e.n : e.kind))).toEqual(['lit', 2, 'lit', 1, 'lit']);
    expect(parsePattern('\\_x_\\_', 'inline')?.open).toEqual([{ kind: 'lit', text: '_x' }, { kind: 'slot', n: 1 }, { kind: 'lit', text: '_' }]);
  });

  it('splits block patterns on `...`', () => {
    const p = parsePattern('``` _ ... ```', 'block');
    expect(p?.open).toEqual([{ kind: 'lit', text: '``` ' }, { kind: 'slot', n: 1 }]);
    expect(p?.close).toEqual([{ kind: 'lit', text: '```' }]);
    expect(parsePattern('no separator', 'block')).toBeNull();
  });

  it('validates shapes per WHERE (D25, D26)', () => {
    expect(validWith('**_**', 'inline', '_')).toBe(true);
    expect(validWith('_$_', 'inline', '_')).toBe(false);
    expect(validWith('_$_', 'inline', '$')).toBe(true);
    expect(validWith('__x', 'line', '_')).toBe(false);
    expect(validWith('TODO:', 'word', '_')).toBe(true);
  });
});

describe('slot characters', () => {
  it('infers each file’s slot character from its patterns', () => {
    const rules = rulesOf('~~~ selfscribe\nuse markdown\nuse bbcode\nuse comments\n~~~\n');
    const chars = inferSlotChars(rules);
    const byFile = (file: string) => new Set(rules.filter((r) => r.origin.file === file).map((r) => chars.get(r.id)));
    expect(byFile('markdown')).toEqual(new Set(['$']));
    expect(byFile('bbcode')).toEqual(new Set(['_']));
    expect(byFile('comments')).toEqual(new Set(['_']));
  });

  it('reads the document’s own `set slot` lines', () => {
    const source = '~~~ selfscribe\ninline **_** -> strong\nset slot %\ninline ==%== -> mark\n~~~\n';
    expect(slotSettings(source)).toEqual([{ line: 3, char: '%' }]);
    const rules = rulesOf(source);
    const chars = inferSlotChars(rules, source);
    expect(rules.map((r) => chars.get(r.id))).toEqual(['_', '%']);
  });
});

describe('matching', () => {
  it('matches line patterns anchored at both ends (D32)', () => {
    const md = compileRules(rulesOf('x\n'));
    expect(matchLineRule(md, '- item')?.rule.rule.pattern).toBe('- $');
    expect(matchLineRule(md, '12. twelve')?.match.digits).toEqual(['12']);
    expect(matchLineRule(md, '- [x] done')?.rule.rule.classes).toEqual(['task', 'done']);
    expect(matchLineRule(md, '| a | b |')?.match.slots.get(1)).toBe('a | b');
    expect(matchLineRule(md, 'plain text')).toBeNull();
  });

  it('matches inline spans with run alignment (D35)', () => {
    const strong = parsePattern('**_**', 'inline')!.open;
    expect(matchElems(strong, '***c***', true)?.slots.get(1)).toBe('*c*');
    expect(matchElems(parsePattern('[_](_)', 'inline')!.open, '[a](b)', true)?.slots).toEqual(new Map([[1, 'a'], [2, 'b']]));
  });
});
