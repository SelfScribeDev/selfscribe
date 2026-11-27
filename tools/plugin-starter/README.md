# A Selfscribe plugin, to start from

Copy this folder, rename the plugin, and build one file the Selfscribe app can install.

```
npm install
npm run build        # dist/clock.js: the file to install or drop in the plugins folder
npm test             # draws the example in a fake page and checks the result
```

- `src/index.js` is the plugin: its name, the rule a document adds, an example, CSS, and
  `hydrate(element)`, which draws one block. Libraries you `import` are bundled into the one
  file by `npm run build`.
- `hydrate` may return a function; the app calls it when the block is thrown away (stop
  timers there).
- Try it: in the desktop app, **Tools › Manage plugins… › Plugins folder**, drop `dist/clock.js` in,
  press **Reload**. On the web: **Install a plugin…** and pick the file.
- Change something, `npm run build`, and install the file again: the same name **updates** the
  installed plugin (raise `version` to see which one it replaces).

This folder is on purpose outside the repository's workspace: it needs nothing from it, so you
can copy it anywhere and it still builds. `src/index.js` carries JSDoc types, so an editor that
reads them (VS Code does) warns about a missing field as you type. The test checks that the
rule names the plugin and that `hydrate` draws and cleans up; when you install the file, the app
checks the rest (a valid name, a rule that makes it, `hydrate` or `create`) and says in plain
words what is missing.

The full guide is [docs/PLUGINS.md](../../docs/PLUGINS.md).
