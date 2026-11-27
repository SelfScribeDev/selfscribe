// Ticking a task on a drawn page writes it back into the text, in every host that shows the
// tours (the app's Home, the website): the page's task boxes and the body's task lines come in
// the same order, so the nth box is the nth task line.

/** A task line: `[]`, `[ ]` or `[x]` at its start, after a list bullet if there is one. */
const TASK = /^(\s*(?:[-*+] )?)\[( |x|X)?\]/;

/**
 * `text` with its `n`th task line (counted after the rules block) ticked or unticked, or null when
 * there is no such line. An unticked Markdown item reads `[ ]`, a shorthand one `[]`.
 */
export function toggleTask(text: string, n: number): string | null {
  const start = text.startsWith('~~~') ? text.indexOf('\n~~~', 3) + 4 : 0;
  const lines = text.slice(start).split('\n');
  let k = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const m = TASK.exec(line);
    if (!m || ++k !== n) continue;
    const [all, lead = ''] = m;
    const on = m[2] === 'x' || m[2] === 'X';
    lines[i] = `${lead}${on ? (lead.trim() ? '[ ]' : '[]') : '[x]'}${line.slice(all.length)}`;
    return text.slice(0, start) + lines.join('\n');
  }
  return null;
}
