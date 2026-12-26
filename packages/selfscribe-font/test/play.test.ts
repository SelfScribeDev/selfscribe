// What a pointer does to drawn text, and that the lists of drawings kept elsewhere agree.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STYLE_DRAWINGS } from 'selfscribe-cm6';
import { DRAWINGS, isDrawing } from '../src/draw.js';
import { holds, onDrawing, play, playOf, type Touch } from '../src/play.js';

const on = (x: number, y = 0.5, at = 0, ratio = 1): Touch => ({ x, y, at, ratio });

/** A pointer `em` letter sizes from the end of the letter that holds the drawing, `wide` of them wide. */
const back = (em: number, at = 0, y = 0.5, wide = 4): Touch => ({ x: 1 - em / wide, y, at, ratio: wide / 1.21 });

describe('play', () => {
  it('drags a share in the way it is written', () => {
    // A bar is 2.7 letters long and ends 0.08 before its letter does.
    expect(play('bar', '40%', back(1.43, 2))).toBe('50%');
    expect(play('bar', '40%', back(-1, 2))).toBe('100%');
    expect(play('bar', '40%', back(2.9, 2))).toBe('0%');
    expect(play('slider', ' 7/10 ', back(1.852, 4))).toBe(' 3/10 ');
    expect(play('bar', '3 of 4', back(0.7, 5))).toBe('3 of 4');
    expect(play('bar', '#####---', on(0.25))).toBe('##------');
    expect(play('bar', '========', on(0.5))).toBe('====----');
    expect(play('bar', '===>----', on(0.75))).toBe('=====>--');
    expect(play('bar', 'soon', on(0.5))).toBeNull();
  });

  it('changes the drawn part of a sentence, and names the letters that hold it', () => {
    expect(holds('bar', 'Caulk the hull 70%', 17)).toEqual([17, 18]);
    expect(play('bar', 'Caulk the hull 70%', back(1.43, 17))).toBe('Caulk the hull 50%');
    expect(holds('bar', 'Rent 7/10, food 3/4 paid', 9)).toEqual([8, 9]);
    expect(play('bar', 'Rent 7/10, food 3/4 paid', back(1.43, 18))).toBe('Rent 7/10, food 2/4 paid');
    expect(holds('bar', 'Hull ###-- ok', 6)).toEqual([5, 10]);
    expect(play('stars', 'Food 4/5, view 2/5', on(0.9, 0.5, 15))).toBe('Food 4/5, view 5/5');
    expect(play('switch', 'Heat on now', on(0.5, 0.5, 5))).toBe('Heat off now');
    expect(play('switch', 'Onions', on(0.5))).toBeNull();
    // The words around it are only words: a click there places the caret.
    expect(play('bar', 'Caulk the hull 70%', back(1.43, 3))).toBeNull();
    expect(onDrawing('bar', 'Caulk the hull 70%', 3)).toBe(false);
    expect(onDrawing('bars', '7 6 8', 1)).toBe(true);
  });

  it('taken by its figures, a bar moves as far as the pointer', () => {
    expect(play('bar', '40%', back(3.5, 0), back(3.5, 0))).toBe('40%');
    expect(play('bar', '40%', back(3.5, 0), back(3.5 - 0.27, 0))).toBe('50%');
  });

  it('turns a pie', () => {
    expect(play('pie', '10%', back(0.2, 2, 0.5, 2.06))).toBe('25%');
    expect(play('ring', '1/4', back(0.47, 2, 0.2, 1.72))).toBe('2/4');
  });

  it('taps stars and dots', () => {
    expect(play('stars', '4/5', on(0.5))).toBe('3/5');
    expect(play('stars', '***..', on(0.99))).toBe('*****');
    expect(play('stars', '3.5/5', on(0.01))).toBe('0/5');
    expect(play('dots', '7/10', on(0.21))).toBe('3/10');
    expect(play('dots', '4', on(1.2))).toBe('5');
  });

  it('flips a switch and ticks boxes', () => {
    expect(play('switch', 'on', on(0.5))).toBe('off');
    expect(play('switch', 'No', on(0.5))).toBe('Yes');
    expect(play('switch', '[ ]', on(0.5))).toBe('[x]');
    expect(play('switch', 'maybe', on(0.5))).toBeNull();
    expect(play('tick', '[x] tea [ ] milk', on(0.5, 0.5, 9))).toBe('[x] tea [x] milk');
    expect(play('tick', '(o) tea ( ) milk', on(0.5, 0.5, 8))).toBe('( ) tea (o) milk');
  });

  it('moves the brackets', () => {
    expect(play('track', 'idea > [draft] > done', on(0.9, 0.5, 19))).toBe('idea > draft > [done]');
    expect(play('track', 'idea -> [draft] -> done', on(0, 0.5, 1))).toBe('[idea] -> draft -> done');
    expect(play('tabs', '[Day] Week Month', on(0.5, 0.5, 8))).toBe('Day [Week] Month');
    expect(play('tabs', 'Day | [This week] | Month', on(0.5, 0.5, 21))).toBe('Day | This week | [Month]');
  });

  it('steps, counts, rolls and shifts', () => {
    expect(play('beats', 'x--x', on(0.4, 0.5, 1))).toBe('xx-x');
    expect(play('beats', 'o..O', on(0.9, 0.5, 3))).toBe('o...');
    expect(play('knit', 'kkpp', on(0.9, 0.5, 3))).toBe('kkpo');
    expect(play('tally', '13', on(0.5))).toBe('14');
    expect(play('tally', '|||', on(0.5))).toBe('||||');
    expect(play('dice', '5 3', on(0.5), on(0.5), () => 0.99)).toBe('6 6');
    // The day is 3.168 letters long: an hour is 0.132.
    const hour = (h: number): Touch => back(0.08 + (24 - h) * 0.132, 9);
    expect(play('hours', '9:00-17:30', hour(9.2), hour(8.2))).toBe('8:00-17:30');
    expect(play('hours', '9:00-17:30', hour(17), hour(40))).toBe('9:00-24:00');
    expect(play('hours', 'Open 9am-5pm', hour(17), hour(18.5))).toBe('Open 9am-6:30pm');
    expect(play('hours', '9:00-17:30', back(4, 1), back(4 - 0.132, 1))).toBe('10:00-17:30');
  });

  it('lifts one number of a chart', () => {
    expect(play('bars', '7 6 8 5', on(0.3, 0.5, 2), on(0.3, 0.75))).toBe('7 8 8 5');
    expect(play('line', '3, 12, 4', on(0.5, 0.5, 4), on(0.5, -3))).toBe('3, 0, 4');
    expect(play('heat', '1.5 4', on(0, 0.5, 0), on(0, 1))).toBe('3.5 4');
  });

  it('leaves the others alone', () => {
    for (const d of DRAWINGS) if (playOf(d.name) === null) expect(play(d.name, d.sample, on(0.5))).toBeNull();
    for (const d of DRAWINGS) if (playOf(d.name) !== null) expect(play(d.name, d.sample, on(0.2), on(0.7, 0.7)), d.name).not.toBeNull();
  });
});

describe('the lists', () => {
  it('name the same drawings in the engine and the editor', () => {
    const names = DRAWINGS.map((d) => d.name);
    expect(names.every(isDrawing)).toBe(true);
    expect(STYLE_DRAWINGS.map((d) => d.name)).toEqual(names);
    expect(STYLE_DRAWINGS.map((d) => [d.title, d.sample])).toEqual(DRAWINGS.map((d) => [d.title, d.sample]));
    const rust = readFileSync(new URL('../../../engine/crates/selfscribe-core/src/rules/style_words.rs', import.meta.url), 'utf8');
    const listed = /pub const DRAWINGS: &\[&str\] = &\[([^\]]+)\]/.exec(rust)?.[1] ?? '';
    expect([...listed.matchAll(/"(\w+)"/g)].map((m) => m[1])).toEqual(names);
    const css = readFileSync(new URL('../assets/draw.css', import.meta.url), 'utf8');
    for (const n of names) expect(css).toContain(`"Selfscribe ${n}"`);
  });
});
