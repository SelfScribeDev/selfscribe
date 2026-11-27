// A second, small worker for the playground's AST view: `selfscribe/worker` returns HTML,
// decorations and diagnostics but not the AST, so this one runs `render_ast` (03 §5) on
// demand, off the main thread, with the same options and stand-in files.

import { init, parse, render_ast } from 'selfscribe';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual } from '../shared/examples.ts';

export interface AstRequest {
  id: number;
  source: string;
}
export interface AstResponse {
  id: number;
  ast: string;
}

interface Scope {
  postMessage(msg: AstResponse): void;
  addEventListener(type: 'message', cb: (ev: { data: AstRequest }) => void): void;
}

const scope = globalThis as unknown as Scope;
const ready = init();

scope.addEventListener('message', (ev) => {
  const { id, source } = ev.data;
  void ready.then(
    () => {
      const doc = parse(source, { path: EXAMPLE_PATH, resolver: resolveVirtual, vars: { ...EXAMPLE_VARS } });
      try {
        scope.postMessage({ id, ast: render_ast(doc) });
      } finally {
        doc.free();
      }
    },
    (err: unknown) => scope.postMessage({ id, ast: JSON.stringify({ error: String(err) }) }),
  );
});
