/**
 * In-memory fakes of the File System Access API, with the semantics this package relies on:
 * writes go to a swap buffer that replaces the file only on `close()`, `abort()` discards it,
 * and permissions are queried and requested per handle.
 */

import type { FileLike, PermissionMode, PermissionStateLike } from '../src/types.js';

let clock = Date.UTC(2026, 0, 1);
/** A deterministic clock for file modification times. */
export function tick(): number {
  clock += 1000;
  return clock;
}

function domError(name: string, message: string): Error {
  return new DOMException(message, name);
}

function checkName(name: string): void {
  if (name === '' || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
    throw new TypeError(`invalid name '${name}'`);
  }
}

export class FakeHandle {
  readonly name: string;
  /** What `queryPermission` answers. */
  permission: PermissionStateLike = 'granted';
  /** What `requestPermission` answers (and sets `permission` to). */
  requestAnswer: PermissionStateLike = 'granted';
  queries = 0;
  requests = 0;

  constructor(name: string) {
    this.name = name;
  }

  async isSameEntry(other: unknown): Promise<boolean> {
    return other === this;
  }

  async queryPermission(_descriptor?: { mode?: PermissionMode }): Promise<PermissionStateLike> {
    this.queries += 1;
    return this.permission;
  }

  async requestPermission(_descriptor?: { mode?: PermissionMode }): Promise<PermissionStateLike> {
    this.requests += 1;
    this.permission = this.requestAnswer;
    return this.permission;
  }
}

export class FakeFile implements FileLike {
  readonly name: string;
  readonly lastModified: number;
  private readonly bytes: Uint8Array;

  constructor(name: string, bytes: Uint8Array, lastModified: number) {
    this.name = name;
    this.bytes = bytes;
    this.lastModified = lastModified;
  }

  get size(): number {
    return this.bytes.byteLength;
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    return this.bytes.slice().buffer;
  }

  async text(): Promise<string> {
    return new TextDecoder().decode(this.bytes);
  }
}

export class FakeWritable {
  private swap: Uint8Array = new Uint8Array(0);
  private done = false;
  private readonly file: FakeFileHandle;

  constructor(file: FakeFileHandle) {
    this.file = file;
  }

  async write(data: string | Blob | ArrayBuffer | ArrayBufferView): Promise<void> {
    if (this.done) throw new TypeError('stream closed');
    if (this.file.failWrites) throw domError('QuotaExceededError', 'disk full');
    let chunk: Uint8Array;
    if (typeof data === 'string') chunk = new TextEncoder().encode(data);
    else if (data instanceof Blob) chunk = new Uint8Array(await data.arrayBuffer());
    else if (data instanceof ArrayBuffer) chunk = new Uint8Array(data);
    else chunk = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const next = new Uint8Array(this.swap.byteLength + chunk.byteLength);
    next.set(this.swap);
    next.set(chunk, this.swap.byteLength);
    this.swap = next;
  }

  async close(): Promise<void> {
    if (this.done) throw new TypeError('stream closed');
    this.done = true;
    this.file.commit(this.swap);
  }

  async abort(): Promise<void> {
    this.done = true;
    this.file.aborts += 1;
  }
}

export class FakeFileHandle extends FakeHandle {
  readonly kind = 'file' as const;
  bytes: Uint8Array;
  modified: number;
  /** Number of `createWritable` calls. */
  writables = 0;
  aborts = 0;
  /** When true, `write` on this file's streams throws. */
  failWrites = false;

  constructor(name: string, content: string | Uint8Array = '', modified = tick()) {
    super(name);
    this.bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    this.modified = modified;
  }

  get text(): string {
    return new TextDecoder().decode(this.bytes);
  }

  async getFile(): Promise<FakeFile> {
    return new FakeFile(this.name, this.bytes, this.modified);
  }

  async createWritable(_options?: { keepExistingData?: boolean }): Promise<FakeWritable> {
    if (this.permission !== 'granted') throw domError('NotAllowedError', 'permission denied');
    this.writables += 1;
    return new FakeWritable(this);
  }

  commit(bytes: Uint8Array): void {
    this.bytes = bytes;
    this.modified = tick();
  }
}

export class FakeDirectoryHandle extends FakeHandle {
  readonly kind = 'directory' as const;
  readonly children = new Map<string, FakeFileHandle | FakeDirectoryHandle>();

  async getFileHandle(name: string, options: { create?: boolean } = {}): Promise<FakeFileHandle> {
    checkName(name);
    const child = this.children.get(name);
    if (child?.kind === 'directory') throw domError('TypeMismatchError', `${name} is a directory`);
    if (child) return child;
    if (!options.create) throw domError('NotFoundError', `${name} not found`);
    if (this.permission !== 'granted') throw domError('NotAllowedError', 'permission denied');
    const file = new FakeFileHandle(name);
    this.children.set(name, file);
    return file;
  }

  async getDirectoryHandle(name: string, options: { create?: boolean } = {}): Promise<FakeDirectoryHandle> {
    checkName(name);
    const child = this.children.get(name);
    if (child?.kind === 'file') throw domError('TypeMismatchError', `${name} is a file`);
    if (child) return child;
    if (!options.create) throw domError('NotFoundError', `${name} not found`);
    const dir = new FakeDirectoryHandle(name);
    dir.permission = this.permission;
    this.children.set(name, dir);
    return dir;
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.children.delete(name)) throw domError('NotFoundError', `${name} not found`);
  }

  async *values(): AsyncGenerator<FakeFileHandle | FakeDirectoryHandle> {
    for (const child of this.children.values()) yield child;
  }

  /** Test helper: the file at a `/` path, or undefined. */
  file(path: string): FakeFileHandle | undefined {
    const parts = path.split('/');
    let dir: FakeDirectoryHandle = this;
    for (const part of parts.slice(0, -1)) {
      const next = dir.children.get(part);
      if (next?.kind !== 'directory') return undefined;
      dir = next;
    }
    const last = dir.children.get(parts[parts.length - 1] as string);
    return last?.kind === 'file' ? last : undefined;
  }
}

/** Builds a directory tree from `{ 'a/b.self': 'text' }`. */
export function makeTree(name: string, files: Record<string, string | Uint8Array>): FakeDirectoryHandle {
  const root = new FakeDirectoryHandle(name);
  for (const [path, content] of Object.entries(files)) {
    const parts = path.split('/');
    let dir = root;
    for (const part of parts.slice(0, -1)) {
      let next = dir.children.get(part);
      if (!next) {
        next = new FakeDirectoryHandle(part);
        dir.children.set(part, next);
      }
      if (next.kind !== 'directory') throw new Error(`bad tree at ${part}`);
      dir = next;
    }
    const fileName = parts[parts.length - 1] as string;
    dir.children.set(fileName, new FakeFileHandle(fileName, content));
  }
  return root;
}

/**
 * Browsers structured-clone File System Access handles into IndexedDB as live handles.
 * Node's `structuredClone` would drop their methods, so tests route handles through by identity.
 */
export function installHandleClone(): () => void {
  const original = globalThis.structuredClone;
  const clone = (value: unknown): unknown => {
    if (value instanceof FakeHandle) return value;
    if (Array.isArray(value)) return value.map(clone);
    if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) out[k] = clone(v);
      return out;
    }
    return original(value);
  };
  globalThis.structuredClone = clone as typeof structuredClone;
  return () => {
    globalThis.structuredClone = original;
  };
}

/** A minimal DOM element for the upload/download fallbacks. */
export class FakeElement {
  readonly tagName: string;
  type = '';
  accept = '';
  href = '';
  download = '';
  rel = '';
  webkitdirectory = false;
  files: FakeFile[] | null = null;
  readonly style: Record<string, string> = {};
  private readonly listeners = new Map<string, (() => void)[]>();
  private readonly doc: FakeDocument;

  constructor(tagName: string, doc: FakeDocument) {
    this.tagName = tagName;
    this.doc = doc;
  }

  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  dispatch(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }

  click(): void {
    this.doc.clicks.push(this);
    this.doc.onClick?.(this);
  }

  remove(): void {
    this.doc.body.children = this.doc.body.children.filter((el) => el !== this);
  }
}

export class FakeDocument {
  clicks: FakeElement[] = [];
  onClick: ((el: FakeElement) => void) | undefined;
  readonly body = {
    children: [] as FakeElement[],
    appendChild: (el: FakeElement): FakeElement => {
      this.body.children.push(el);
      return el;
    },
  };

  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
}
