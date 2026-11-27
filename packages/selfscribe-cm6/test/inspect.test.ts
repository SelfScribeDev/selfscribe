import { beforeAll, describe, expect, it } from 'vitest';
import { inspectAt, overrideChain } from '../src/index.js';
import { OVERRIDE, engineResult, ready } from './helpers.js';

beforeAll(async () => {
  await ready;
});

describe('inspectAt and overrideChain', () => {
  const r = () => engineResult(OVERRIDE.source, OVERRIDE.files);
  const at = (s: string, d = 0) => OVERRIDE.source.indexOf(s) + d;

  it('finds the innermost rule, its span and the stack', () => {
    const res = r();
    const insp = inspectAt(res, at('world', 2));
    expect(insp).not.toBeNull();
    expect(insp!.rule.target).toBe('b');
    expect(insp!.rule.origin).toEqual({ file: 'document.self', line: 4, col: 1, level: 'document' });
    expect(OVERRIDE.source.slice(insp!.from, insp!.to)).toBe('**world**');
    expect(insp!.stack.map((s) => s.rule.target)).toEqual(['b', 'p']);
    expect(OVERRIDE.source.slice(insp!.stack[1]!.from, insp!.stack[1]!.to)).toBe('! hello **world** x');
  });

  it('gives the override chain oldest first, ending with the rule', () => {
    const res = r();
    const insp = inspectAt(res, at('world'))!;
    expect(insp.chain.map((c) => `${c.target}@${c.origin.file}:${c.origin.line}:${c.origin.level}`)).toEqual([
      'strong@base.self:3:import',
      'b@document.self:4:document',
    ]);
    const outer = inspectAt(res, at('hello'))!;
    expect(outer.rule.classes).toEqual(['b']);
    expect(outer.chain.map((c) => c.classes[0])).toEqual(['a', 'b']);
    expect(outer.chain[0]!.overridden_by).toBe(outer.rule.id);
  });

  it('follows chains across several levels', () => {
    const files = {
      'a.self': '~~~ selfscribe\nline ! _ -> p.one\n~~~\n',
      'b.self': '~~~ selfscribe\nuse a.self\nline ! _ -> p.two\n~~~\n',
    };
    const src = '~~~ selfscribe\nuse b.self\nline ! _ -> p.three\n~~~\n! x\n';
    const res = engineResult(src, files);
    const insp = inspectAt(res, src.indexOf('! x') + 2)!;
    expect(insp.chain.map((c) => c.classes[0])).toEqual(['one', 'two', 'three']);
    expect(overrideChain(res.rules, insp.chain[1]!).map((c) => c.classes[0])).toEqual(['one', 'two']);
  });

  it('includes a caret right after a node, and returns null outside rule output', () => {
    const res = r();
    expect(inspectAt(res, at('world', 7))?.rule.target).toBe('b');
    expect(inspectAt(res, at('para line'))).toBeNull();
    expect(inspectAt(res, 0)).toBeNull();
  });

  it('works on built-in templates and nested lists', () => {
    const src = '~~~ selfscribe\nuse markdown\n~~~\n- one\n  - *two*\n';
    const res = engineResult(src);
    const insp = inspectAt(res, src.indexOf('two'))!;
    expect(insp.rule.target).toBe('em');
    expect(insp.rule.origin.file).toBe('markdown');
    expect(insp.rule.origin.level).toBe('builtin');
    expect(insp.stack.map((s) => s.rule.target)).toEqual(['em', 'li', 'li']);
    expect(insp.chain).toEqual([insp.rule]);
  });
});
