// The few Node APIs the tests use, so the package needs no @types/node.
declare module 'node:fs' {
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string): Uint8Array;
  export function readFileSync(path: string, encoding: 'utf8'): string;
}
declare const process: { env: Record<string, string | undefined>; cwd(): string };

declare module 'node:path' {
  export function join(...parts: string[]): string;
}
