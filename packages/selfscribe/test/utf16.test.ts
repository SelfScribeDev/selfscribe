import { describe, expect, it } from 'vitest';
import { toUtf16, Utf16Map } from '../src/utf16.js';

const enc = new TextEncoder();
const bytesBefore = (s: string, unit: number) => enc.encode(s.slice(0, unit)).length;

describe('Utf16Map', () => {
  it('is the identity for ASCII, CRLF included', () => {
    const s = 'a\r\nb\tc\n';
    const m = new Utf16Map(s);
    expect(m.byteLength).toBe(s.length);
    for (let i = 0; i <= s.length; i++) {
      expect(m.toUtf16(i)).toBe(i);
      expect(m.toUtf8(i)).toBe(i);
    }
  });

  it('maps emoji (4 bytes, 2 units)', () => {
    const s = 'a😀b\r\n🎉';
    const f = toUtf16(s);
    expect(f(0)).toBe(0);
    expect(f(1)).toBe(1); // start of 😀
    expect(f(3)).toBe(1); // inside 😀: its start
    expect(f(5)).toBe(3); // b
    expect(f(6)).toBe(4); // \r
    expect(f(8)).toBe(6); // 🎉
    expect(f(12)).toBe(8); // end
    expect(f(99)).toBe(8); // clamped
    const m = new Utf16Map(s);
    expect(m.toUtf8(3)).toBe(5);
    expect(m.toUtf8(2)).toBe(1); // between the surrogates: round down
    expect(m.toUtf8(2, true)).toBe(5); // or up
  });

  it('maps CJK (3 bytes, 1 unit) and 2-byte Latin', () => {
    const s = '日本語 é x';
    const m = new Utf16Map(s);
    expect(m.byteLength).toBe(enc.encode(s).length);
    expect(m.toUtf16(9)).toBe(3);
    expect(m.toUtf16(10)).toBe(4);
    expect(m.toUtf16(12)).toBe(5);
    expect(m.toUtf8(s.indexOf('x'))).toBe(enc.encode(s).length - 1);
  });

  it('counts a lone surrogate as U+FFFD, like TextEncoder', () => {
    const s = 'a\ud800b\udc00';
    const m = new Utf16Map(s);
    expect(m.byteLength).toBe(enc.encode(s).length);
    expect(m.toUtf16(4)).toBe(2);
    expect(m.toUtf16(8)).toBe(4);
  });

  it('agrees with TextEncoder on random strings', () => {
    const pool = ['a', ' ', '\n', '\r\n', 'é', 'ß', '日', '語', '😀', '👍🏽', ' ', '﻿', '\ud800'];
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed;
    };
    for (let t = 0; t < 200; t++) {
      let s = '';
      const n = rnd() % 40;
      for (let i = 0; i < n; i++) s += pool[rnd() % pool.length];
      const m = new Utf16Map(s);
      expect(m.byteLength).toBe(enc.encode(s).length);
      for (let i = 0; i <= s.length; i++) {
        const c = s.charCodeAt(i - 1);
        const midPair = c >= 0xd800 && c <= 0xdbff && (s.charCodeAt(i) & 0xfc00) === 0xdc00;
        if (midPair) continue;
        const b = bytesBefore(s, i);
        expect(m.toUtf16(b)).toBe(i);
        expect(m.toUtf8(i)).toBe(b);
      }
    }
  });
});
