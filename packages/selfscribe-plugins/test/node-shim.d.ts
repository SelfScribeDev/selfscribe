// The few Node APIs the tests use, so the package needs no @types/node.
declare module "node:fs" {
  export function readFileSync(path: string | URL, encoding: "utf8"): string;
  export function readFileSync(path: string): Uint8Array;
  export function existsSync(path: string | URL): boolean;
}
declare module "node:child_process" {
  export function spawnSync(command: string, args: readonly string[], options: { input: string; encoding: "utf8" }): { stdout: string; stderr: string; status: number | null };
}
declare module "node:process" {
  export const execPath: string;
}
declare module "node:crypto" {
  export function createHash(algorithm: "sha256"): {
    update(data: string, encoding: "utf8"): { digest(encoding: "base64"): string };
  };
}
