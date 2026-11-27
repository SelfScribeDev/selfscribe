// Which code blocks are Selfscribe examples, and the document a live example edits.
// Shared by the build (marks blocks), the client (builds the editor text) and the tests.

import { sampleFor } from './examples.ts';

/** `document`: starts with a rules fence; `rules`: a bare rules-language snippet. */
export type LiveKind = 'document' | 'rules';

const FENCE = /^~~~[ \t]+selfscribe[ \t]*$/i;
const KEYWORDS = new Set(['inline', 'line', 'block', 'word', 'rule', 'use', 'set', 'scope', 'off', 'palette', 'class']);

function lines(code: string): string[] {
  return code.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
}

/**
 * Classifies a code block's text: a Selfscribe document (its first non-blank line is a
 * rules fence, 01 §1), a rules-language snippet (every unindented line is a comment or
 * starts with a directive or WHERE keyword, indented lines only under a full-form `rule` or a
 * bare `palette` line (its entries, D129)),
 * or neither.
 */
export function liveKind(code: string): LiveKind | null {
  const ls = lines(code);
  const first = ls.find((l) => l.trim() !== '');
  if (first === undefined) return null;
  if (FENCE.test(first)) return 'document';
  let keywordLines = 0;
  let inRule = false;
  for (const l of ls) {
    if (l.trim() === '') {
      inRule = false;
      continue;
    }
    if (/^[ \t]/.test(l)) {
      if (!inRule) return null;
      continue;
    }
    if (l.startsWith('#')) continue;
    const word = l.split(/[ \t]+/)[0] ?? '';
    if (!KEYWORDS.has(word)) return null;
    keywordLines++;
    // Indented lines follow a full-form `rule`, or a bare `palette` line with its entries.
    inRule = word === 'rule' || l.trim() === 'palette';
  }
  return keywordLines > 0 ? 'rules' : null;
}

/** True if a document's text has non-blank content after its rules block. */
function hasBody(code: string): boolean {
  const ls = lines(code);
  const open = ls.findIndex((l) => l.trim() !== '');
  if (open < 0) return false;
  const close = ls.findIndex((l, i) => i > open && /^~~~[ \t]*$/.test(l));
  if (close < 0) return true;
  return ls.slice(close + 1).some((l) => l.trim() !== '');
}

/** The text a live example's editor starts with: the example, plus a sample body if it has none. */
export function liveSource(code: string, kind: LiveKind): string {
  const text = code.endsWith('\n') ? code : `${code}\n`;
  const body = sampleFor(code)?.body ?? '';
  if (kind === 'rules') return `~~~ selfscribe\n${text}~~~\n${body === '' ? '' : `\n${body}`}`;
  if (hasBody(code) || body === '') return text;
  return `${text}\n${body}`;
}
