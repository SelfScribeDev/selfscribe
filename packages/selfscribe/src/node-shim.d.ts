// The one Node API `node.ts` uses, declared here so the package needs no @types/node and
// the rest of `src` keeps a Node-free type environment.
declare module 'node:fs/promises' {
  export function readFile(path: URL | string): Promise<Uint8Array>;
}
