import { describe, expect, it } from 'vitest';
import { applyChanges, dedent, readSource, utf8Length } from '../src/source.js';

describe('the text of a tag', () => {
  it('loses the indentation and blank lines HTML put around it, and keeps its own', () => {
    expect(dedent('\n      node a "A"\n        row one\n      a -> b\n    ')).toBe('node a "A"\n  row one\na -> b');
    expect(dedent('one\n  two')).toBe('one\n  two');
    expect(dedent('\r\n  a\r\n\r\n  b\r\n')).toBe('a\n\nb');
    expect(dedent('')).toBe('');
  });

  it('is read from a child that keeps text as text, else from the tag', () => {
    const host = document.createElement('div');
    host.innerHTML = '<script type="text/plain">\n  # Title\n  a < b\n</script>';
    expect(readSource(host)).toBe('# Title\na < b');
    host.innerHTML = '<textarea>\n  x -> y\n</textarea>';
    expect(readSource(host)).toBe('x -> y');
    host.textContent = '\n   \\draw (0,0) -- (1,1);\n';
    expect(readSource(host)).toBe('\\draw (0,0) -- (1,1);');
  });
});

describe('changes a plugin proposes', () => {
  it('are made by byte, last first', () => {
    const text = 'café -> quay\nquay -> isle';
    const at = (s: string) => utf8Length(text.slice(0, text.indexOf(s)));
    const next = applyChanges(text, [0, utf8Length(text)], [
      { from: at('quay'), to: at('quay') + 4, insert: 'pier', expect: 'quay' },
      { from: at('isle'), to: at('isle') + 4, insert: 'island', expect: 'isle' },
    ]);
    expect(next).toBe('café -> pier\nquay -> island');
  });

  it('are refused when the text is not what was expected, or outside the span', () => {
    const text = 'a -> b';
    expect(applyChanges(text, [0, 6], [{ from: 0, to: 1, insert: 'x', expect: 'z' }])).toBeNull();
    expect(applyChanges(text, [2, 6], [{ from: 0, to: 1, insert: 'x', expect: 'a' }])).toBeNull();
    expect(applyChanges(text, [0, 6], [{ from: 5, to: 9, insert: 'x', expect: 'b' }])).toBeNull();
  });
});
