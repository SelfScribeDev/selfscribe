import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { engineDiagnosticOf, isFixAllLink, isTextFix, lintDiagnostics, registerDiagnosticActions, setFixAllLink, textFix } from '../src/lint.js';
import { engineResult, ready } from './helpers.js';
import { plainMessage } from '../src/plain.js';

beforeAll(async () => {
  await ready;
});

const offs: (() => void)[] = [];
afterEach(() => {
  while (offs.length) offs.pop()?.();
});

const DOC = '~~~ selfscribe\nline  qr: _  -> qr\n~~~\nqr: hello\n';

describe('lint diagnostics and quick fixes', () => {
  it('converts engine diagnostics without actions when no provider is registered', () => {
    const result = engineResult(DOC);
    const out = lintDiagnostics(result, DOC.length);
    // People read the plain version; providers still see the engine's exact message.
    expect(out.map((d) => d.message)).toEqual([plainMessage("unknown target 'qr'")]);
    expect(out[0]?.message).toContain('Nothing is called “qr”');
    expect(out[0]?.actions).toBeUndefined();
  });

  it('adds the actions of registered providers, and a failing provider breaks nothing', () => {
    const seen: string[] = [];
    offs.push(
      registerDiagnosticActions((d) => {
        seen.push(d.message);
        return /unknown target 'qr'/.test(d.message) ? [{ name: 'Enable plugin qr', apply: () => undefined }] : null;
      }),
      registerDiagnosticActions(() => {
        throw new Error('boom');
      }),
    );
    const result = engineResult(DOC);
    const out = lintDiagnostics(result, DOC.length);
    expect(seen).toEqual(["unknown target 'qr'"]);
    expect(out[0]?.actions?.map((a) => a.name)).toEqual(['Enable plugin qr']);
  });

  it('adds the host link after a text fix, and remembers the engine diagnostic', () => {
    offs.push(registerDiagnosticActions(() => [textFix('Use q', () => ({ from: 0, to: 0, insert: 'x' }))]));
    setFixAllLink((_d, engine) => (engine ? { name: 'Fix all like this…', apply: () => undefined } : null));
    offs.push(() => setFixAllLink(null));
    const out = lintDiagnostics(engineResult(DOC), DOC.length);
    const d = out[0];
    expect(d?.actions?.map((a) => a.name)).toEqual(['Use q', 'Fix all like this…']);
    expect(d?.actions?.map((a) => [isTextFix(a), isFixAllLink(a)])).toEqual([
      [true, false],
      [false, true],
    ]);
    expect(d && engineDiagnosticOf(d)?.message).toBe("unknown target 'qr'");
  });

  it('adds no link to a problem whose fixes are not text fixes', () => {
    offs.push(registerDiagnosticActions(() => [{ name: 'Enable plugin qr', apply: () => undefined }]));
    setFixAllLink(() => ({ name: 'Fix all like this…', apply: () => undefined }));
    offs.push(() => setFixAllLink(null));
    expect(lintDiagnostics(engineResult(DOC), DOC.length)[0]?.actions?.map((a) => a.name)).toEqual(['Enable plugin qr']);
  });

  it('removes a provider with the returned function', () => {
    const off = registerDiagnosticActions(() => [{ name: 'Fix', apply: () => undefined }]);
    off();
    const out = lintDiagnostics(engineResult(DOC), DOC.length);
    expect(out[0]?.actions).toBeUndefined();
  });
});
