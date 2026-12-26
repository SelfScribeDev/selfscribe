// The few Node APIs the tests use, so the package needs no @types/node.
declare module 'node:fs' {
  export function readFileSync(path: URL | string): Uint8Array;
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
}
declare const process: { env: Record<string, string | undefined> };
