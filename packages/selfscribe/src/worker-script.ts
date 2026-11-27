// The module a `createWorker()` worker runs. The engine loads from next to the glue
// (`wasm/selfscribe_wasm_bg.wasm`), which bundlers pick up through `new URL(.., import.meta.url)`.

import { init } from './core.js';
import { createWorkerHandler, type FromWorker, type ToWorker, warmUp } from './worker-core.js';

interface WorkerScope {
  postMessage(msg: FromWorker, transfer?: ArrayBuffer[]): void;
  addEventListener(type: 'message', listener: (ev: { data: ToWorker }) => void): void;
}

const scope = globalThis as unknown as WorkerScope;
const ready = init();
const handle = createWorkerHandler((msg, transfer) => scope.postMessage(msg, transfer ?? []), ready);
let asked = false;
scope.addEventListener('message', (ev) => {
  if (ev.data?.type === 'parse') asked = true;
  handle(ev.data);
});
// While nobody needs the engine, run it over a sample so the first real parse of a large
// document does not pay for cold code (track L). Skipped once a parse has been asked for.
void ready.then(() => warmUp(() => asked), () => {});
