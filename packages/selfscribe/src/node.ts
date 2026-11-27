// `selfscribe/node`: everything from `selfscribe`, with `init()` reading the bundled
// `wasm/selfscribe_wasm_bg.wasm` from disk. The only module in this package with Node imports.

import { readFile } from 'node:fs/promises';
import { init as initCore, initialized } from './core.js';
import type { WasmSource } from './types.js';

export * from './index.js';

let loading: Promise<void> | null = null;

/** Loads the engine; without an argument, from the package's own `.wasm` file. Idempotent. */
export function init(wasm?: WasmSource): Promise<void> {
  if (wasm !== undefined || initialized()) return initCore(wasm);
  loading ??= readFile(new URL('../wasm/selfscribe_wasm_bg.wasm', import.meta.url)).then(
    (bytes) => initCore(bytes),
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}
