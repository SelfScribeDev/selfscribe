import { beforeAll, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { ruleShortcuts } from '../src/editing.js';
import { cmKey } from '../src/format.js';
import { rulesBlockField } from '../src/rulesblock.js';
import { coreField, resultField, setResultEffect } from '../src/state.js';
import { engineResult, ready } from './helpers.js';

beforeAll(async () => {
  await ready;
});

function view(doc: string, from: number, to = from): EditorView {
  let state = EditorState.create({ doc, extensions: [resultField, coreField, rulesBlockField], selection: EditorSelection.range(from, to) });
  state = state.update({ effects: setResultEffect.of(engineResult(doc)) }).state;
  return new EditorView({ state });
}

describe('rule shortcuts (D122)', () => {
  it('writes CodeMirror names', () => {
    expect(cmKey('Mod+Shift+B')).toBe('Mod-Shift-b');
    expect(cmKey('Alt+Up')).toBe('Alt-ArrowUp');
    expect(cmKey('F5')).toBe('F5');
  });

  it("the Markdown rulebook's own keys", () => {
    const keys = [...ruleShortcuts(view('Some text\n', 0).state).keys()].sort();
    expect(keys).toEqual(['Mod-1', 'Mod-2', 'Mod-3', 'Mod-Shift-7', 'Mod-Shift-8', 'Mod-b', 'Mod-e', 'Mod-i']);
  });

  it('turns a line into a heading and back, and wraps a selection', () => {
    const v = view('Some text\n', 2);
    ruleShortcuts(v.state).get('Mod-1')?.(v);
    expect(v.state.doc.toString()).toBe('# Some text\n');
    ruleShortcuts(v.state).get('Mod-1')?.(v);
    expect(v.state.doc.toString()).toBe('Some text\n');
    v.dispatch({ selection: EditorSelection.range(0, 4) });
    ruleShortcuts(v.state).get('Mod-b')?.(v);
    expect(v.state.doc.toString()).toBe('**Some** text\n');
    v.destroy();
  });

  it("a document's rule claims a key; the app's own few stay the app's; the later rule wins", () => {
    const doc = '~~~ selfscribe\nuse markdown\ninline  ==_==  -> mark  key Alt+Shift+H\ninline  ++_++  -> ins  key Ctrl+S\ninline  %%_%%  -> em.big  key Ctrl+B\n~~~\nWord here\n';
    const v = view(doc, doc.indexOf('Word'), doc.indexOf('Word') + 4);
    const keys = ruleShortcuts(v.state);
    expect(keys.has('Alt-Shift-h')).toBe(true);
    expect(keys.has('Mod-s')).toBe(false);
    keys.get('Mod-b')?.(v);
    expect(v.state.doc.toString()).toContain('%%Word%% here');
    v.dispatch({ selection: EditorSelection.range(v.state.doc.toString().indexOf('here'), v.state.doc.toString().indexOf('here') + 4) });
    ruleShortcuts(v.state).get('Alt-Shift-h')?.(v);
    expect(v.state.doc.toString()).toContain('%%Word%% ==here==');
    v.destroy();
  });
});
