// JS conformance runner (spec/conformance/README.md): every fixture through the WASM engine
// from raw bytes, compared with the expected files AND byte for byte with the Rust runner's
// results (`engine/target/conformance-rust.json`, written by `cargo test -p selfscribe-conformance`).
//
// Set SELFSCRIBE_SKIP_RUST_COMPARE=1 to skip the Rust comparison when that file cannot be produced.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { init, parse, render_html, type Document } from '../src/node.js';

const root = new URL('../../../', import.meta.url);
const dir = new URL('spec/conformance/', root);
const rustJson = new URL('engine/target/conformance-rust.json', root);

/** Fixture stems: top-level `.self` files whose stem has no `.` (D57), sorted like Rust. */
function fixtureNames(): string[] {
  return readdirSync(dir)
    .filter((n) => n.endsWith('.self') && !n.slice(0, -5).includes('.'))
    .filter((n) => statSync(new URL(n, dir)).isFile())
    .map((n) => n.slice(0, -5))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function fileUrl(key: string): URL {
  return new URL(key.split('/').map(encodeURIComponent).join('/'), dir);
}

/** The conformance resolver: `spec/conformance/KEY`, never `://` or `..` (D67). */
function resolver(key: string): string | null {
  if (key.startsWith('lib:')) {
    // D72: library rulebooks live in spec/conformance/library/NAME.self.
    const name = key.slice(4);
    if (!/^[A-Za-z0-9_-]+$/.test(name)) return null;
    key = `library/${name}.self`;
  }
  if (key.includes('://') || key.split('/').includes('..')) return null;
  try {
    return utf8.decode(readFileSync(fileUrl(key)));
  } catch {
    return null; // missing, a directory, or not UTF-8 (Rust's read_to_string fails too)
  }
}

function readText(name: string): string | null {
  const url = new URL(name, dir);
  return existsSync(url) ? readFileSync(url, 'utf8') : null;
}

// Rust's char::is_whitespace (White_Space); JS `\s` differs (adds U+FEFF, lacks U+0085).
const WS = '\\t\\n\\u000b\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const betweenTags = new RegExp(`>[ \\t]*\\n[${WS}]*<`, 'g');
const trimRe = new RegExp(`^[${WS}]+|[${WS}]+$`, 'g');

/** D57 normalisation: CRLF to LF, `>[ \t]*\n\s*<` to `><`, trim. */
function normalise(s: string): string {
  return s.replace(/\r\n/g, '\n').replace(betweenTags, '><').replace(trimRe, '');
}

/** `.diag.txt` / `.folds.txt` lines: blank lines and trailing whitespace ignored (D67). */
function lines(text: string | null): string[] | null {
  if (text === null) return null;
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .filter((l) => l.trim() !== '');
}

interface Actual {
  html: string;
  css: string;
  diagnostics: string[];
  folds: string[];
}

function lineOf(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((starts[mid] as number) <= offset) lo = mid + 1;
    else hi = mid;
  }
  return lo; // 1-based: number of line starts at or before offset
}

function actualOf(doc: Document): Actual {
  const out = render_html(doc);
  const starts = [0];
  for (let i = 0; i < doc.source.length; i++) if (doc.source.charCodeAt(i) === 10) starts.push(i + 1);
  return {
    html: out.html,
    css: out.css,
    diagnostics: doc.diagnostics.map(
      (d) => `${d.severity} ${d.file !== null ? `${d.file}:` : ''}${d.line}:${d.col} ${d.message}`,
    ),
    folds: doc.folds.map((f) => `${f.kind} ${f.level} ${lineOf(starts, f.from)}-${lineOf(starts, f.to)}`),
  };
}

function run(stem: string): Actual {
  const bytes = readFileSync(new URL(`${stem}.self`, dir));
  const doc = parse(bytes, { path: `${stem}.self`, resolver });
  try {
    return actualOf(doc);
  } finally {
    doc.free();
  }
}

/** `selfscribe_core::json::string`, exactly. */
function jsonString(s: string): string {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0) as number;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (c < 0x20) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

/** `selfscribe_conformance::results_json`, exactly. */
function resultsJson(results: [string, Actual][]): string {
  let out = '{\n';
  results.forEach(([name, a], i) => {
    out += `  ${jsonString(name)}: {"html": ${jsonString(a.html)}, "css": ${jsonString(a.css)}, "diagnostics": [`;
    out += a.diagnostics.map(jsonString).join(', ');
    out += '], "folds": [';
    out += a.folds.map(jsonString).join(', ');
    out += ']}';
    out += i + 1 < results.length ? ',\n' : '\n';
  });
  return `${out}}`;
}

const names = fixtureNames();
const results = new Map<string, Actual>();

beforeAll(async () => {
  await init();
  for (const name of names) results.set(name, run(name));
});

describe('conformance through WASM', () => {
  it('finds the fixtures (at least the 108 signed off in Phase 0)', () => {
    expect(names.length).toBeGreaterThanOrEqual(108);
  });

  it.each(names)('%s', (stem) => {
    const actual = results.get(stem) as Actual;
    expect(normalise(actual.html), 'html').toBe(normalise(readText(`${stem}.html`) ?? ''));
    expect(actual.diagnostics.map((l) => l.replace(/[ \t]+$/, '')), 'diagnostics').toEqual(
      lines(readText(`${stem}.diag.txt`)) ?? [],
    );
    const css = readText(`${stem}.css`);
    if (css !== null) expect(normalise(actual.css), 'css').toBe(normalise(css));
    const folds = lines(readText(`${stem}.folds.txt`));
    if (folds !== null) expect(actual.folds, 'folds').toEqual(folds);
  });
});

describe('Rust and JS agree', () => {
  const skip = process.env.SELFSCRIBE_SKIP_RUST_COMPARE === '1';

  it.skipIf(skip)('engine/target/conformance-rust.json exists', () => {
    if (!existsSync(rustJson)) {
      throw new Error(
        'engine/target/conformance-rust.json is missing: run `cargo test -p selfscribe-conformance` in engine/ ' +
          'first (or set SELFSCRIBE_SKIP_RUST_COMPARE=1 to skip the Rust comparison)',
      );
    }
  });

  it.skipIf(skip || !existsSync(rustJson))('every fixture equals the Rust result', () => {
    const rust = JSON.parse(readFileSync(rustJson, 'utf8')) as Record<string, Actual>;
    const differing: string[] = [];
    for (const name of names) {
      const r = rust[name];
      const js = results.get(name) as Actual;
      if (!r) differing.push(`${name}: not in the Rust results`);
      else if (JSON.stringify(r) !== JSON.stringify(js)) differing.push(name);
    }
    for (const name of Object.keys(rust)) if (!results.has(name)) differing.push(`${name}: not a JS fixture`);
    expect(differing).toEqual([]);
  });

  it.skipIf(skip || !existsSync(rustJson))('the results file is byte for byte identical', () => {
    const expected = readFileSync(rustJson);
    const ours = new TextEncoder().encode(resultsJson(names.map((n) => [n, results.get(n) as Actual])));
    expect(ours.length).toBe(expected.length);
    let firstDiff = -1;
    for (let i = 0; i < ours.length; i++) {
      if (ours[i] !== expected[i]) {
        firstDiff = i;
        break;
      }
    }
    expect(firstDiff).toBe(-1);
  });
});
