/**
 * The encrypted block's format and crypto (v1.7, D136; spec 04 §8). No DOM here: the editor's
 * commands and the tests use it too.
 *
 *   ```secret
 *   selfscribe-secret v1 aes-256-gcm pbkdf2-sha256 600000
 *   salt: 9mJ0l2dC0f5cA6bYqS1W0g==
 *   iv: 3q2+7wAAAAAAAAAA
 *   …base64 of the AES-GCM output (ciphertext then the 16-byte tag), wrapped at 76…
 *   ```
 *
 * The key is PBKDF2-HMAC-SHA-256 of the passphrase (Unicode NFC, UTF-8) with the salt and the
 * iterations of the header, 32 bytes, used as an AES-256-GCM key with the IV of the header and
 * no additional data. The plaintext is the block's inner text in UTF-8. Everything a reader
 * needs is written in the block, so another tool can open it years later.
 *
 * Only WebCrypto (`crypto.subtle`) is used: no crypto of our own.
 */

import { toBase64 } from "./text.js";

export const SECRET_MAGIC = "selfscribe-secret";
export const SECRET_VERSION = "v1";
export const SECRET_CIPHER = "aes-256-gcm";
export const SECRET_KDF = "pbkdf2-sha256";
/** What a new block is written with (OWASP's 2023 figure for PBKDF2-HMAC-SHA-256). */
export const SECRET_ITERATIONS = 600_000;
/** Reading refuses more (a block could otherwise hang the page for minutes). */
export const MAX_ITERATIONS = 10_000_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
/** GCM's tag, at the end of the data. */
export const TAG_BYTES = 16;
/** Base64 lines are wrapped at this width (as in MIME). */
export const WRAP = 76;

/** The one message for a passphrase that does not open a block (and for tampered data). */
export const WRONG_PASSPHRASE = "That passphrase doesn't open it.";

/** A block's parts, decoded. */
export interface SecretBlock {
  iterations: number;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  /** Ciphertext followed by the GCM tag. */
  data: Uint8Array<ArrayBuffer>;
}

/** A block that is not one this version can read; the message says why, in plain words. */
export class SecretFormatError extends Error {
  override name = "SecretFormatError";
}

/** The passphrase does not open the block (or the block was changed: GCM cannot tell which). */
export class WrongPassphraseError extends Error {
  override name = "WrongPassphraseError";
  constructor() {
    super(WRONG_PASSPHRASE);
  }
}

// ------------------------------------------------------------------ base64

const B64 = /^[A-Za-z0-9+/]*={0,2}$/;

export { toBase64 };

export function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  const t = text.replace(/\s+/g, "");
  if (t.length % 4 !== 0 || !B64.test(t)) return null;
  try {
    const bin = atob(t);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** `text` in lines of `WRAP` characters. */
function wrap(text: string): string {
  const lines: string[] = [];
  for (let i = 0; i < text.length; i += WRAP) lines.push(text.slice(i, i + WRAP));
  return lines.join("\n");
}

// ------------------------------------------------------------------ the text

/** Whether `text` looks like an encrypted block's body (its first line is the header). */
export function isSecret(text: string): boolean {
  const first = text.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  return first.trim().split(/\s+/)[0]?.toLowerCase() === SECRET_MAGIC;
}

/** Reads a block's body; throws `SecretFormatError` with a message a person can act on. */
export function parseSecret(text: string): SecretBlock {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let i = 0;
  while (i < lines.length && lines[i] === "") i++;
  const head = (lines[i] ?? "").split(/\s+/);
  i++;
  if (head[0]?.toLowerCase() !== SECRET_MAGIC) throw new SecretFormatError(`The first line should start with ${SECRET_MAGIC}.`);
  const [, version = "", cipher = "", kdf = "", iter = ""] = head.map((w) => w.toLowerCase());
  if (version !== SECRET_VERSION) throw new SecretFormatError(`This block is format ${version || "(none)"}; this version of Selfscribe reads ${SECRET_VERSION}.`);
  if (cipher !== SECRET_CIPHER) throw new SecretFormatError(`Unknown cipher ${cipher || "(none)"}; expected ${SECRET_CIPHER}.`);
  if (kdf !== SECRET_KDF) throw new SecretFormatError(`Unknown key derivation ${kdf || "(none)"}; expected ${SECRET_KDF}.`);
  const iterations = /^\d{1,9}$/.test(iter) ? Number(iter) : Number.NaN;
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) throw new SecretFormatError(`The iteration count should be a number from 1 to ${MAX_ITERATIONS}.`);
  let salt: Uint8Array<ArrayBuffer> | null = null;
  let iv: Uint8Array<ArrayBuffer> | null = null;
  const body: string[] = [];
  for (; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line === "") continue;
    const field = /^([a-z][a-z0-9-]*)\s*:\s*(.*)$/i.exec(line);
    if (field && body.length === 0) {
      const key = (field[1] ?? "").toLowerCase();
      const value = field[2] ?? "";
      if (key === "salt") salt = fromBase64(value);
      else if (key === "iv") iv = fromBase64(value);
      // Other fields are for later versions of v1 (a hint, say): read past them.
      continue;
    }
    body.push(line);
  }
  if (!salt || salt.length < 8 || salt.length > 64) throw new SecretFormatError("The salt: line is missing or not base64 (8 to 64 bytes).");
  if (!iv || iv.length !== IV_BYTES) throw new SecretFormatError(`The iv: line is missing or not ${IV_BYTES} bytes of base64.`);
  const data = fromBase64(body.join(""));
  if (!data || data.length < TAG_BYTES) throw new SecretFormatError("The encrypted text is missing or is not base64.");
  return { iterations, salt, iv, data };
}

/** A block's body as text (no fences), with `\n` line ends. */
export function formatSecret(block: SecretBlock): string {
  return [
    `${SECRET_MAGIC} ${SECRET_VERSION} ${SECRET_CIPHER} ${SECRET_KDF} ${block.iterations}`,
    `salt: ${toBase64(block.salt)}`,
    `iv: ${toBase64(block.iv)}`,
    wrap(toBase64(block.data)),
  ].join("\n");
}

/** The salt as written, with the iterations: which key opens a block (blocks saved again keep it). */
export function keyId(block: Pick<SecretBlock, "salt" | "iterations">): string {
  return `${block.iterations}:${toBase64(block.salt)}`;
}

// ------------------------------------------------------------------ crypto

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("This browser cannot encrypt (no Web Crypto); open the document over https or in the app.");
  return s;
}

function random(n: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

const utf8 = (text: string): Uint8Array<ArrayBuffer> => {
  const e = new TextEncoder().encode(text);
  const out = new Uint8Array(e.length);
  out.set(e);
  return out;
};

/**
 * The AES key for `passphrase`: PBKDF2-HMAC-SHA-256 over the passphrase in Unicode NFC and
 * UTF-8, 32 bytes. Not extractable, so it can be held in memory but never read back out.
 */
export async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const s = subtle();
  const base = await s.importKey("raw", utf8(passphrase.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return s.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Encrypts `plaintext` under `key` with a fresh random IV (or `iv`, for tests only). */
export async function encryptWith(key: CryptoKey, salt: Uint8Array<ArrayBuffer>, iterations: number, plaintext: string, iv: Uint8Array<ArrayBuffer> = random(IV_BYTES)): Promise<string> {
  const data = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv }, key, utf8(plaintext)));
  return formatSecret({ iterations, salt, iv, data });
}

/** The plaintext of `block`; throws `WrongPassphraseError` when the key does not open it. */
export async function decryptWith(key: CryptoKey, block: SecretBlock): Promise<string> {
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt({ name: "AES-GCM", iv: block.iv }, key, block.data);
  } catch {
    // An OperationError: a wrong key, or data changed since it was written. Say the one thing.
    throw new WrongPassphraseError();
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(plain);
}

export interface EncryptOptions {
  iterations?: number;
  /** For tests and for saving a block again under the same key. */
  salt?: Uint8Array<ArrayBuffer>;
  iv?: Uint8Array<ArrayBuffer>;
}

/** A new block's body for `plaintext`: a fresh salt and IV, the key derived from `passphrase`. */
export async function encryptSecret(plaintext: string, passphrase: string, opts: EncryptOptions = {}): Promise<{ text: string; key: CryptoKey; block: SecretBlock }> {
  const iterations = opts.iterations ?? SECRET_ITERATIONS;
  const salt = opts.salt ?? random(SALT_BYTES);
  const key = await deriveKey(passphrase, salt, iterations);
  const text = await encryptWith(key, salt, iterations, plaintext, opts.iv);
  return { text, key, block: parseSecret(text) };
}

/** The plaintext of a block's body, opened with `passphrase`. */
export async function decryptSecret(text: string, passphrase: string): Promise<{ plaintext: string; key: CryptoKey; block: SecretBlock }> {
  const block = parseSecret(text);
  const key = await deriveKey(passphrase, block.salt, block.iterations);
  return { plaintext: await decryptWith(key, block), key, block };
}
