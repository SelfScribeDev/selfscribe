// The slider in the font: the font's own bytes are shaped and its letters moved, and what is left
// is read back from the outlines.

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { init, parse } from 'selfscribe/node';
import { LENGTH_WORDS, shorter } from 'selfscribe/length';
import { compileRules } from 'selfscribe-cm6/pattern';
import { compileFont, type FontOptions, type FontResult } from '../src/index.js';
import { phrasesOf } from '../src/length.js';
import { Shaper } from './shaper.js';

const base = new Uint8Array(readFileSync(new URL('../assets/mono.bin', import.meta.url)));

function font(rules: string, length: FontOptions['length'], marks: FontOptions['marks'] = 'quiet'): FontResult {
  const head = `~~~ selfscribe\n${rules}\n~~~\n`;
  const doc = parse(head);
  expect(doc.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
  const made = compileFont({ rules: compileRules(doc.rules, head), base, family: 'Test', marks, length });
  doc.free();
  return made;
}

beforeAll(() => init());

const RULES = 'line - _ -> li\ninline **_** -> strong\ninline ((_)) -> span.aside {drop 2}\nline // _ -> p.note {drop 1}\ninline !_! -> b.key {drop never}';

describe('the slider that makes text shorter', () => {
  let english: Shaper;
  const says = (text: string, at: number): string => english.read(text, at);
  beforeAll(() => {
    const made = font(RULES, LENGTH_WORDS, 'hidden');
    expect(made.slider).toBe(true);
    english = new Shaper(made.bytes);
  });

  it('leaves the text as it is at 0', () => {
    for (const s of ['It is important to note that the boiler is really quite old.', 'Due to the fact that, however, it is (rather) late.', 'Very well: "the" end, isn\u2019t it?']) expect(says(s, 0)).toBe(s);
  });

  it('drops filler and set phrases first, as a page does', () => {
    for (const s of [
      'It is important to note that the boiler is really quite old.',
      'Unfortunately, the plan, however, was very good.',
      'Basically, the cat (a rather big one) sat. The dog is asleep.',
      'Due to the fact that the pump failed, the hall is cold.',
      'We want to do this in order to save money.',
      'Do not make it unreasonably late. It is as quickly as needed.',
      'She said "it is very good" to me, and it\u2019s simply great.',
    ])
      expect(says(s, 20)).toBe(shorter(s, 20));
  });

  it('then asides and praise, then the small words', () => {
    const s = 'Basically, the cat (a rather big one) sat. The dog is asleep.';
    expect(says(s, 40)).toBe('The cat sat. The dog is asleep.');
    expect(says(s, 60)).toBe('Cat sat. Dog is asleep.');
    expect(says(s, 80)).toBe('Cat sat. Dog asleep.');
    expect(says('I have a very big hugely loved dog.', 40)).toBe('I have a very big loved dog.');
    expect(says('I have a very big hugely loved dog.', 60)).toBe('I have big loved dog.');
    expect(says('It is a good day, and it is late.', 100)).toBe('Good day, and late.');
  });

  it('leaves no comma, space or bracket behind', () => {
    expect(says('He spoke very, very quickly.', 20)).toBe('He spoke quickly.');
    expect(says('It is not very, very good.', 60)).toBe('It is not very, very good.');
    expect(says('Unfortunately (as you know), we lost.', 20)).toBe('(as you know), we lost.');
    expect(says('Unfortunately (as you know), we lost.', 40)).toBe('We lost.');
    expect(says('Call `x` (the old one).', 40)).toBe('Call `x`.');
    expect(says('Simply put, the plan, of course, failed.', 20)).toBe('The plan failed.');
  });

  it('keeps what a meaning hangs on', () => {
    for (const s of ['Not unreasonably late.', 'She said "it is very good" to me.', 'Boat (not car) leaves at 9.', 'Twice a day, as quickly as needed.', 'State-of-the-art, and works perfectly.', 'We think it is late.'])
      for (const at of [20, 40, 60, 80, 100]) expect(says(s, at)).toBe(s);
  });

  it('follows the rules of the document, spaces and all', () => {
    expect(says('Call Tom ((he has keys)) today', 20)).toBe('Call Tom he has keys today');
    expect(says('Call Tom ((he has keys)) today', 40)).toBe('Call Tom today');
    expect(says('((Draft)) Call Tom', 40)).toBe('Call Tom');
    expect(says('// a note to myself', 20)).toBe('');
    // `drop never`: its letters stay, whatever the words.
    expect(says('Come !the very end! now', 100)).toBe(says('Come !the very end! now', 0));
  });

  it('with the rules alone, leaves words alone', () => {
    const made = new Shaper(font(RULES, 'rules', 'hidden').bytes);
    expect(made.read('Basically, call Tom ((he has keys)) today', 100)).toBe('Basically, call Tom today');
  });

  it('is not there when there is nothing to drop, or it was not asked for', () => {
    expect(font('inline **_** -> strong', 'rules').slider).toBe(false);
    expect(font(RULES, undefined).slider).toBe(false);
  });

  it('spells out the choices of a phrase', () => {
    expect(phrasesOf('it is {also |}{a|b} that')).toEqual(['it is also a that', 'it is also b that', 'it is a that', 'it is b that']);
  });
});
