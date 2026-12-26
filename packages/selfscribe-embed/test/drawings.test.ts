import { describe, expect, it } from 'vitest';
import { drawingsIn } from '../src/drawings.js';

const page = (html: string): Element => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};

describe('the drawing fonts a document needs', () => {
  const css = '.bar { font-family: var(--draw-bar, "Selfscribe bar"); --draw: bar }\n.a, .b { --draw: stars; color: red }\n.pie { --draw: pie }\n.plain { color: red }';

  it('are those of the rules that show something', () => {
    expect(drawingsIn(css, page('<p>The hull is <span class="bar">70%</span>, <i class="b">4/5</i></p>'))).toEqual(['bar', 'stars']);
  });

  it('are none for a document that draws nothing', () => {
    expect(drawingsIn(css, page('<p class="plain">Words</p>'))).toEqual([]);
  });
});
