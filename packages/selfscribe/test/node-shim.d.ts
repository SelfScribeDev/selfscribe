// The few Node APIs the tests use, so the package needs no @types/node.
declare module 'node:fs' {
  export function readFileSync(path: URL | string): Uint8Array;
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
  export function existsSync(path: URL | string): boolean;
  export function readdirSync(path: URL | string): string[];
  export function statSync(path: URL | string): { isFile(): boolean; size: number };
}
declare const process: { env: Record<string, string | undefined> };
