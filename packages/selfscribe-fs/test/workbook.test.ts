import { gzipSync, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkbook, FolderStore, gzipEntryName, MemoryStore, openWorkbook, WORKBOOK_MANIFEST } from '../src/index.js';
import { FakeDocument, FakeFile, FakeFileHandle, makeTree } from './fakes.js';

const manifest = '~~~ selfscribe\nline  - _  -> doc  nest\n~~~\n- intro.self\n- goals/engineering.self\n';

const files: Record<string, string> = {
  'workbook.self': manifest,
  'intro.self': '# Intro\n',
  'theme.self': '~~~ selfscribe\nuse markdown\n~~~\n',
  'goals/engineering.self': '# Engineering\n',
  'goals/deep/nested.self': 'nested ✓ ünïcode\n',
};

async function contents(store: { list(): Promise<string[]>; read(p: string): Promise<string | null> }): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const path of await store.list()) out[path] = await store.read(path);
  return out;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('zip workbooks', () => {
  it('round-trips: create with nested files, save, reopen, contents equal', async () => {
    const handle = new FakeFileHandle('plan.zip', new Uint8Array(0));
    const wb = createWorkbook('zip', 'plan.zip', { files, handle });
    expect(wb.kind).toBe('zip');
    expect(wb.manifest).toBe(WORKBOOK_MANIFEST);
    expect(wb.dirty).toBe(true);
    expect(await wb.save()).toBe(true);
    expect(wb.dirty).toBe(false);
    expect(handle.writables).toBe(1);

    const reopened = await openWorkbook(handle);
    expect(reopened.kind).toBe('zip');
    expect(reopened.name).toBe('plan.zip');
    expect(reopened.handle).toBe(handle);
    expect(await contents(reopened.store)).toEqual(files);
    expect(reopened.dirty).toBe(false);
  });

  it('edits in memory, then saves the whole archive in one write', async () => {
    const handle = new FakeFileHandle('plan.zip', zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
    const wb = await openWorkbook(handle);
    await wb.store.write('goals/design.self', '# Design\n');
    await wb.store.write('intro.self', '# Intro v2\n');
    expect(wb.dirty).toBe(true);
    const before = handle.bytes;
    expect(unzipSync(before)['goals/design.self']).toBeUndefined(); // nothing written yet
    await wb.save();
    expect(handle.writables).toBe(1);
    const saved = unzipSync(handle.bytes);
    expect(new TextDecoder().decode(saved['goals/design.self'])).toBe('# Design\n');
    expect(new TextDecoder().decode(saved['intro.self'])).toBe('# Intro v2\n');
    expect(Object.keys(saved).sort()).toEqual([...Object.keys(files), 'goals/design.self'].sort());
  });

  it('atomic save: one createWritable per save; the file is unchanged if the write throws', async () => {
    const handle = new FakeFileHandle('plan.zip', new Uint8Array(0));
    const wb = createWorkbook('zip', 'plan.zip', { files, handle });
    await wb.save();
    const good = handle.bytes;
    await wb.store.write('intro.self', 'changed');
    handle.failWrites = true;
    await expect(wb.save()).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect(handle.writables).toBe(2);
    expect(handle.aborts).toBe(1);
    expect(handle.bytes).toBe(good);
    expect(wb.dirty).toBe(true);
    handle.failWrites = false;
    await wb.save();
    expect(handle.writables).toBe(3);
    expect(wb.dirty).toBe(false);
    expect(new TextDecoder().decode(unzipSync(handle.bytes)['intro.self'])).toBe('changed');
  });

  it('does not open a stream when building the archive fails', async () => {
    const handle = new FakeFileHandle('plan.zip', new Uint8Array(0));
    const wb = createWorkbook('zip', 'plan.zip', { files, handle });
    vi.spyOn(wb, 'toBytes').mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(wb.save()).rejects.toThrow('boom');
    expect(handle.writables).toBe(0);
  });

  it('asks for write permission before saving', async () => {
    const handle = new FakeFileHandle('plan.zip', new Uint8Array(0));
    const wb = createWorkbook('zip', 'plan.zip', { files, handle });
    handle.permission = 'prompt';
    handle.requestAnswer = 'denied';
    await expect(wb.save()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(handle.writables).toBe(0);
    handle.requestAnswer = 'granted';
    expect(await wb.save()).toBe(true);
  });

  it('opens an uploaded File and saves with the picker (or a download)', async () => {
    const bytes = zipSync({ 'workbook.self': strToU8(manifest) });
    const file = new FakeFile('up.zip', bytes, 1);
    const wb = await openWorkbook(file);
    expect(wb.handle).toBeNull();
    const chosen = new FakeFileHandle('saved.zip');
    vi.stubGlobal('showSaveFilePicker', async () => chosen);
    expect(await wb.save()).toBe(true);
    expect(wb.handle).toBe(chosen);
    expect(wb.name).toBe('saved.zip');
    expect(Object.keys(unzipSync(chosen.bytes))).toEqual(['workbook.self']);

    const other = await openWorkbook({ name: 'x.zip', handle: null, file });
    vi.unstubAllGlobals();
    const doc = new FakeDocument();
    vi.stubGlobal('document', doc);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:z');
    expect(await other.save()).toBe(true);
    expect(doc.clicks[0]?.download).toBe('x.zip');
    expect(other.handle).toBeNull();
  });

  it('strips a single top-level folder that holds workbook.self, and puts it back on save', async () => {
    const handle = new FakeFileHandle(
      'plan.zip',
      zipSync({ 'plan/': new Uint8Array(0), 'plan/workbook.self': strToU8(manifest), 'plan/a.self': strToU8('A') }),
    );
    const wb = await openWorkbook(handle);
    expect(await wb.store.list()).toEqual(['a.self', 'workbook.self']);
    await wb.store.write('b.self', 'B');
    await wb.save();
    expect(Object.keys(unzipSync(handle.bytes)).sort()).toEqual(['plan/a.self', 'plan/b.self', 'plan/workbook.self']);
  });

  it('skips unsafe entries with a warning', async () => {
    const handle = new FakeFileHandle('evil.zip', zipSync({ 'workbook.self': strToU8(''), '../escape.self': strToU8('x'), 'ok/./b.self': strToU8('b') }));
    const wb = await openWorkbook(handle);
    expect(await wb.store.list()).toEqual(['ok/b.self', 'workbook.self']);
    expect(wb.warnings).toEqual(["skipped zip entry '../escape.self'"]);
  });

  it('keeps binary entries byte for byte', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 128]);
    const handle = new FakeFileHandle('b.zip', zipSync({ 'workbook.self': strToU8(''), 'img/logo.png': png }));
    const wb = await openWorkbook(handle);
    await wb.save();
    expect(Array.from(unzipSync(handle.bytes)['img/logo.png']!)).toEqual(Array.from(png));
    expect(Array.from((await (wb.store as MemoryStore).readBytes('img/logo.png'))!)).toEqual(Array.from(png));
  });

  it('rejects files that are not archives, and corrupt archives', async () => {
    await expect(openWorkbook(new FakeFileHandle('notes.self', 'text'))).rejects.toThrow(TypeError);
    await expect(openWorkbook(new FakeFileHandle('broken.zip', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2])))).rejects.toThrow(/cannot read zip/);
  });

  it('detects the format from content even with a wrong extension', async () => {
    const handle = new FakeFileHandle('workbook.bin', zipSync({ 'workbook.self': strToU8('hi') }));
    const wb = await openWorkbook(handle);
    expect(wb.kind).toBe('zip');
  });
});

describe('gzip workbooks', () => {
  it('round-trips a single-file workbook', async () => {
    const text = '~~~ selfscribe\nuse markdown\n~~~\n# Notes ✓\n';
    const handle = new FakeFileHandle('notes.self.gz', new Uint8Array(0));
    const wb = createWorkbook('gz', 'notes.self.gz', { handle, files: { 'notes.self': text } });
    expect(wb.manifest).toBe('notes.self');
    await wb.save();
    expect(handle.writables).toBe(1);

    const reopened = await openWorkbook(handle);
    expect(reopened.kind).toBe('gz');
    expect(reopened.manifest).toBe('notes.self');
    expect(await reopened.store.list()).toEqual(['notes.self']);
    expect(await reopened.store.read('notes.self')).toBe(text);

    await reopened.store.write('notes.self', 'edited');
    await expect(reopened.store.write('other.self', 'x')).rejects.toThrow(/cannot hold/);
    await reopened.save();
    expect(await (await openWorkbook(handle)).store.read('notes.self')).toBe('edited');
  });

  it('opens a gzip made elsewhere', async () => {
    const handle = new FakeFileHandle('doc.gz', gzipSync(strToU8('plain body')));
    const wb = await openWorkbook(handle);
    expect(wb.manifest).toBe('doc');
    expect(await wb.store.read(wb.manifest)).toBe('plain body');
  });

  it('names the entry from the file name', () => {
    expect(gzipEntryName('notes.self.gz')).toBe('notes.self');
    expect(gzipEntryName('NOTES.SELF.GZ')).toBe('NOTES.SELF');
    expect(gzipEntryName('.gz')).toBe('workbook.self');
  });
});

describe('folder workbooks', () => {
  it('uses a FolderStore and writes straight to disk', async () => {
    const root = makeTree('Q3', files);
    const wb = await openWorkbook(root);
    expect(wb.kind).toBe('folder');
    expect(wb.name).toBe('Q3');
    expect(wb.store).toBeInstanceOf(FolderStore);
    expect(wb.handle).toBe(root);
    expect(await wb.store.read(wb.manifest)).toBe(manifest);
    expect(await contents(wb.store)).toEqual(files);
    await wb.store.write('goals/design.self', 'D');
    expect(root.file('goals/design.self')?.text).toBe('D');
    expect(await wb.save()).toBe(true);
    expect(wb.dirty).toBe(false);
    expect(() => wb.toBytes()).toThrow(TypeError);
  });
});
