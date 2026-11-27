// The text an embed tag was given. A page author writes it straight into the tag, or, when the
// text has characters HTML would read as markup, inside a child that keeps text as text:
// `<script type="text/plain">`, `<textarea>` or `<template>`.

/** Text without the indentation and blank lines an HTML author put around it. */
export function dedent(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && (lines[0] ?? '').trim() === '') lines.shift();
  while (lines.length && (lines[lines.length - 1] ?? '').trim() === '') lines.pop();
  let cut = Infinity;
  for (const line of lines) {
    if (line.trim() === '') continue;
    cut = Math.min(cut, /^[ \t]*/.exec(line)?.[0].length ?? 0);
  }
  if (!Number.isFinite(cut) || cut === 0) return lines.join('\n');
  return lines.map((line) => line.slice(Math.min(cut, /^[ \t]*/.exec(line)?.[0].length ?? 0))).join('\n');
}

/** The source written in `host`: a text-keeping child's, else the tag's own text. */
export function readSource(host: Element): string {
  for (const child of Array.from(host.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'textarea') return dedent((child as HTMLTextAreaElement).value);
    if (tag === 'template') return dedent((child as HTMLTemplateElement).content.textContent ?? '');
    if (tag === 'script' && !/javascript|module|^$/i.test(child.getAttribute('type') ?? '')) return dedent(child.textContent ?? '');
  }
  return dedent(host.textContent ?? '');
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** How many UTF-8 bytes `text` is: plugins name places in a text by byte. */
export function utf8Length(text: string): number {
  return encoder.encode(text).length;
}

/**
 * `text` with `changes` made (places in UTF-8 bytes, each with the text it expects to replace),
 * or null when one of them does not find what it expects or reaches outside `within`.
 */
export function applyChanges(text: string, within: readonly [number, number], changes: readonly { from: number; to: number; insert: string; expect: string }[]): string | null {
  const bytes = encoder.encode(text);
  const sorted = [...changes].sort((a, b) => b.from - a.from);
  let out = bytes;
  let ceiling = within[1];
  for (const c of sorted) {
    if (c.from < within[0] || c.to > ceiling || c.from > c.to) return null;
    if (decoder.decode(bytes.subarray(c.from, c.to)) !== c.expect) return null;
    const insert = encoder.encode(c.insert);
    const next = new Uint8Array(out.length - (c.to - c.from) + insert.length);
    next.set(out.subarray(0, c.from), 0);
    next.set(insert, c.from);
    next.set(out.subarray(c.to), c.from + insert.length);
    out = next;
    ceiling = c.from;
  }
  return decoder.decode(out);
}
