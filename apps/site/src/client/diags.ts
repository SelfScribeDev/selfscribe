// Diagnostics as a list, each item jumping to its position in the editor.

import type { EditorView } from '@codemirror/view';
import type { Diagnostic } from 'selfscribe';

export function summary(diags: readonly Diagnostic[]): string {
  if (diags.length === 0) return 'No diagnostics';
  const n = (sev: Diagnostic['severity']) => diags.filter((d) => d.severity === sev).length;
  const parts: string[] = [];
  const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
  if (n('error')) parts.push(plural(n('error'), 'error'));
  if (n('warning')) parts.push(plural(n('warning'), 'warning'));
  if (n('info')) parts.push(`${n('info')} info`);
  return parts.join(', ');
}

/** Fills `list` with one item per diagnostic; clicking one selects its range in `view`. */
export function renderDiagnostics(list: HTMLElement, diags: readonly Diagnostic[], view: EditorView | null): void {
  list.replaceChildren(
    ...diags.map((d) => {
      const li = document.createElement('li');
      li.className = `diag diag-${d.severity}`;
      const sev = document.createElement('span');
      sev.className = 'diag-sev';
      sev.textContent = d.severity;
      const pos = document.createElement('span');
      pos.className = 'diag-pos';
      pos.textContent = `${d.file ? `${d.file}:` : ''}${d.line}:${d.col}`;
      const msg = document.createElement('span');
      msg.className = 'diag-msg';
      msg.textContent = d.message;
      if (view && d.file === null) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'diag-jump';
        b.title = 'Show in the source';
        b.append(sev, ' ', pos, ' ', msg);
        b.addEventListener('click', () => {
          const len = view.state.doc.length;
          const from = Math.min(d.from, len);
          const to = Math.min(Math.max(d.to, from), len);
          view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
          view.focus();
        });
        li.append(b);
      } else {
        li.append(sev, ' ', pos, ' ', msg);
      }
      return li;
    }),
  );
}
