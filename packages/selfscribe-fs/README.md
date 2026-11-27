# selfscribe-fs

Files for Selfscribe hosts: folders through the browser's File System Access API, workbooks as
`.zip` or `.gz`, an IndexedDB store, a memory store for tests, a resolver for `use` and
`include`, autosave and a recent-files list. One `FileStore` interface (`read`, `write`,
`list`, `stat`) covers them all.

## A folder

```js
import { openFolder, FsUnsupportedError } from "selfscribe-fs";

let folder = null;
try {
  folder = await openFolder(); // asks the person for a folder; null when they cancel
} catch (error) {
  if (error instanceof FsUnsupportedError) {
    // This browser has no folder picker (Firefox, Safari): `uploadFolder()` copies one into memory (changes stay there).
  } else throw error;
}
if (folder) {
  const text = await folder.read("notes.self"); // null when there is no such file
  await folder.write("notes.self", `${text ?? ""}\nOne more line.\n`);
}
```

## `use ./house-style.self` from a folder

The engine asks for files synchronously while it parses; a resolver keeps them ready:

```js
import { createResolver } from "selfscribe-fs";
import { init, parse } from "selfscribe";

await init(); // once, before the first parse
const files = createResolver(folder);
let doc = parse(text, { path: "notes.self", resolver: files.resolver });
const missing = files.misses(); // files the document named that were not read yet
if (missing.length > 0) {
  doc.free();
  await files.prefetch(missing);
  doc = parse(text, { path: "notes.self", resolver: files.resolver });
}
```

After a file changes, `files.invalidate("house-style.self")` drops it from the cache.

## A workbook

```js
import { openWorkbook } from "selfscribe-fs";

const book = await openWorkbook(fileFromAnInput); // a .zip or .gz File, or a folder handle
const contents = await book.store.read(book.manifest); // workbook.self, the contents page
```

A `.zip` or `.gz` workbook is kept in memory; `book.save()` writes it back.

## Kept in the browser

```js
import { IdbStore, MemoryStore } from "selfscribe-fs";

const saved = await IdbStore.open({ dbName: "my-app" }); // survives a reload
const scratch = new MemoryStore({ "notes.self": "# Notes\n" }); // for tests
```
