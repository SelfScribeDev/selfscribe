// Builds packages/selfscribe/wasm/ from engine/crates/selfscribe-wasm:
//   1. cargo build --profile wasm --target wasm32-unknown-unknown -p selfscribe-wasm --features re
//   2. wasm-bindgen --target web (CLI must match the crate's pinned 0.2.127)
//   3. wasm-opt -Os, if a binary can be found (PATH, $WASM_OPT, or wasm-pack's binaryen cache)
//   4. starts the engine it wrote, and stops if it does not start
// Prints the raw and gzipped sizes at the end.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(pkg, '../..');
const engine = join(root, 'engine');
const out = join(pkg, 'wasm');
const built = join(engine, 'target', 'wasm32-unknown-unknown', 'wasm', 'selfscribe_wasm.wasm');
const exe = process.platform === 'win32' ? '.exe' : '';

function run(cmd, args, cwd = root) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

/** Why each candidate was passed over, for the message when none is used. */
const tried = [];

function works(bin) {
  try {
    execFileSync(bin, ['--version'], { stdio: 'ignore' });
    return true;
  } catch (e) {
    tried.push(`${bin}: ${e.code ?? `exit code ${e.status}`}`);
    return false;
  }
}

let searched = [];

function findWasmOpt() {
  const candidates = [];
  if (process.env.WASM_OPT) candidates.push(process.env.WASM_OPT);
  candidates.push(`wasm-opt${exe}`);
  // wasm-pack downloads binaryen into its cache directory.
  // A launcher (the build window) may not pass LOCALAPPDATA on: look under the profile too.
  const caches = [
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, '.wasm-pack'),
    join(homedir(), 'AppData', 'Local', '.wasm-pack'),
    join(homedir(), '.cache', '.wasm-pack'),
    join(homedir(), 'Library', 'Caches', '.wasm-pack'),
  ].filter(Boolean);
  searched = caches;
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    for (const entry of readdirSync(cache)) {
      if (entry.startsWith('wasm-opt-')) candidates.push(join(cache, entry, 'bin', `wasm-opt${exe}`));
    }
  }
  const isPath = (c) => c.includes('/') || c.includes('\\');
  // One that answers --version; failing that, one that is on disk: running it then shows the real
  // error (a launcher's environment has made the --version check fail when the build would not).
  return candidates.find((c) => (isPath(c) ? existsSync(c) : true) && works(c)) ?? candidates.find((c) => isPath(c) && existsSync(c));
}

run('cargo', ['build', '--profile', 'wasm', '--target', 'wasm32-unknown-unknown', '-p', 'selfscribe-wasm', '--features', 're'], engine);
run(`wasm-bindgen${exe}`, ['--target', 'web', '--out-dir', out, built]);

const wasm = join(out, 'selfscribe_wasm_bg.wasm');
const wasmOpt = findWasmOpt();
if (wasmOpt) {
  // Rust's wasm32 target enables these proposals by default; wasm-opt must accept them.
  const features = [
    '--enable-bulk-memory',
    '--enable-mutable-globals',
    '--enable-nontrapping-float-to-int',
    '--enable-sign-ext',
    '--enable-reference-types',
    '--enable-multivalue',
  ];
  // -Os with the profile's opt-level "s" (engine/Cargo.toml): the balance of speed and size.
  run(wasmOpt, ['-Os', ...features, wasm, '-o', wasm]);
} else if (process.env.SELFSCRIBE_ALLOW_UNOPTIMISED === '1') {
  console.warn(`wasm-opt not found (PATH, $WASM_OPT, wasm-pack cache in ${searched.join(', ')}): keeping the unoptimised module`);
} else {
  // v1.5.0 shipped a 1 MB unoptimised engine because this was only a warning. Stop instead.
  console.error(`wasm-opt not found (PATH, $WASM_OPT, wasm-pack cache in ${searched.join(', ')}).`);
  for (const t of tried) console.error(`  tried ${t}`);
  console.error('Install binaryen (or run `cargo install wasm-opt`), or set SELFSCRIBE_ALLOW_UNOPTIMISED=1 for a quick local build.');
  process.exit(1);
}

const bytes = readFileSync(wasm);

// The engine must start. An old wasm-opt (binaryen 108, the one Ubuntu 24.04 installs) writes a
// file that loads and compiles but whose table cannot grow, so the engine fails as it starts,
// with no message a person sees: on 23 Nov 2026 a Linux build had a blank example on Home and
// blank thumbnails for that reason, while documents drew (the desktop app draws those natively).
// So the file just written is started here, the way a page starts it, before anything ships it.
try {
  const glue = await import(pathToFileURL(join(out, 'selfscribe_wasm.js')).href);
  await glue.default({ module_or_path: bytes });
} catch (e) {
  console.error(`The engine that was just built does not start: ${e?.message ?? e}`);
  if (wasmOpt) {
    let version = '';
    try {
      version = String(execFileSync(wasmOpt, ['--version'])).trim();
    } catch {
      // the version is only for the message
    }
    console.error(`It was optimised by ${wasmOpt}${version ? ` (${version})` : ''}. An old wasm-opt does this: use version 116 or newer (\`cargo install wasm-opt\`).`);
  }
  process.exit(1);
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`selfscribe_wasm_bg.wasm: ${kb(statSync(wasm).size)} raw, ${kb(gzipSync(bytes, { level: 9 }).length)} gzipped`);
