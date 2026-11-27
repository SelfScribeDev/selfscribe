import { describe, expect, it } from 'vitest';
import {
  DONE_CAPTION,
  HANDED_CAPTION,
  TUTORIALS,
  TutorialPlayer,
  actionsOf,
  diff,
  duration,
  placeCaption,
  resolveAction,
  textAt,
  toggleTask,
  type PlayerState,
  type Surface,
  type Tutorial,
} from '../src/tutorials/index.js';

const SMALL: Tutorial = {
  id: 'small',
  title: 'Small',
  promise: 'A test.',
  icon: 'wand-sparkles',
  start: '~~~ selfscribe\nuse markdown\n~~~\nHello\n',
  steps: [
    { caption: 'One', do: { type: 'type', after: 'use markdown', text: '\nline  !! _  -> p.warn' } },
    { caption: 'Two', do: { type: 'replace', find: 'Hello', with: 'Hi there' }, page: '.warn' },
    { caption: 'Three', do: { type: 'wait', ms: 300 } },
  ],
};

interface TestSurface extends Surface {
  value: string;
  log: string[];
  onReplace: (() => void) | null;
}

/** A surface over a string, recording what it was asked to do. */
function surface(initial = '', page: (s: string) => boolean = () => true): TestSurface {
  const log: string[] = [];
  const s: TestSurface = {
    value: initial,
    log,
    onReplace: null,
    text: () => s.value,
    replace(from: number, to: number, insert: string) {
      s.value = s.value.slice(0, from) + insert + s.value.slice(to);
      log.push(`replace ${from} ${to} ${JSON.stringify(insert)}`);
      s.onReplace?.();
    },
    select(from: number, to: number) {
      log.push(`select ${from} ${to}`);
    },
    anchorRect: () => ({ left: 0, top: 0, width: 10, height: 10 }),
    pageRect: (sel: string) => (page(sel) ? { left: 0, top: 0, width: 10, height: 10 } : null),
  };
  return s;
}

/** A clock that does not wait, and a way to let every pending step run. */
const sleep = (): Promise<void> => Promise.resolve();
async function settle(): Promise<void> {
  for (let i = 0; i < 50; i++) await new Promise((r) => setTimeout(r, 0));
}

function player(t: Tutorial, s: Surface, opts: { reduced?: boolean } = {}) {
  const states: PlayerState[] = [];
  const p = new TutorialPlayer(t, { surface: s, sleep, reducedMotion: opts.reduced ?? false, onChange: (x) => states.push(x) });
  return { p, states };
}

describe('the tutorial format', () => {
  it('types after the line that starts with the words, and replaces the first match', () => {
    expect(resolveAction('a\n  sea #1\nb', { type: 'type', after: 'sea', text: ' dark' })).toEqual({ from: 10, to: 10, insert: ' dark' });
    expect(resolveAction('x y x', { type: 'replace', find: 'x', with: 'z' })).toEqual({ from: 0, to: 1, insert: 'z' });
    expect(resolveAction('abc', { type: 'type', after: 'zzz', text: '!' })).toBeNull();
  });

  it('works out the text at every step without playing anything', () => {
    expect(textAt(SMALL, 0)).toBe(SMALL.start);
    expect(textAt(SMALL, 1)).toBe('~~~ selfscribe\nuse markdown\nline  !! _  -> p.warn\n~~~\nHello\n');
    expect(textAt(SMALL, 3)).toBe('~~~ selfscribe\nuse markdown\nline  !! _  -> p.warn\n~~~\nHi there\n');
  });

  it('finds the smallest edit between two texts', () => {
    expect(diff('hello world', 'hello there world')).toEqual({ from: 6, to: 6, insert: 'there ' });
    expect(diff('abc', 'abc')).toEqual({ from: 3, to: 3, insert: '' });
    expect(diff('aXc', 'aYc')).toEqual({ from: 1, to: 2, insert: 'Y' });
  });

  it.each(TUTORIALS.map((t) => [t.id, t] as const))('%s: every action finds its place, and it plays for 15 to 45 seconds (the Boss tour, 90): watchable, not skimmed', (_id, t) => {
    let text = t.start;
    for (const [i, step] of t.steps.entries()) {
      for (const a of actionsOf(step)) {
        expect(resolveAction(text, a), `step ${i + 1}: ${JSON.stringify(a)}`).not.toBeNull();
        text = textAt({ ...t, steps: [{ caption: '', do: a }] as never, start: text }, 1);
      }
      expect(step.caption.length, `step ${i + 1} caption`).toBeLessThan(110);
      expect(step.caption).not.toMatch(/!\s*$/);
    }
    expect(text).toBe(textAt(t, t.steps.length));
    expect(duration(t)).toBeGreaterThan(15_000);
    expect(duration(t)).toBeLessThan(t.level === 'Boss' ? 90_000 : 45_000);
  });

  it('has distinct tutorials with a level, a title, a promise and an icon', () => {
    expect(new Set(TUTORIALS.map((t) => t.id)).size).toBe(TUTORIALS.length);
    expect(TUTORIALS.map((t) => t.level)).toEqual(['Everyday', 'Useful', 'Unlock', 'Professional', 'Fun', 'Boss']);
    for (const t of TUTORIALS) {
      expect(t.title && t.promise && t.icon, t.id).toBeTruthy();
      expect(t.start.startsWith('~~~ selfscribe\n'), t.id).toBe(true);
    }
  });
});

describe('the player', () => {
  it('plays every step into the surface and ends with the finished text', async () => {
    const s = surface(SMALL.start);
    const { p, states } = player(SMALL, s);
    p.play();
    await settle();
    expect(s.value).toBe(textAt(SMALL, 3));
    expect(p.state.phase).toBe('done');
    expect(p.state.caption).toBe(DONE_CAPTION);
    // Each caption showed, in order, with its step.
    const captions = states.map((x) => x.caption).filter((c, i, all) => c && c !== all[i - 1]);
    expect(captions).toEqual(['One', 'Two', 'Three', DONE_CAPTION]);
    // Typed a character at a time; the replace selected its words first.
    expect(s.log.filter((l) => l.startsWith('replace')).length).toBeGreaterThan(20);
    expect(s.log).toContain(`select ${textAt(SMALL, 1).indexOf('Hello')} ${textAt(SMALL, 1).indexOf('Hello') + 5}`);
  });

  it('points at the line being typed, then at the page element', async () => {
    const s = surface(SMALL.start);
    const { p, states } = player(SMALL, s);
    p.play();
    await settle();
    const one = states.find((x) => x.caption === 'One');
    expect(one?.target).toEqual({ kind: 'source', pos: SMALL.start.indexOf('use markdown') });
    // The typing moved on to the new line it made.
    expect(states.some((x) => x.step === 0 && x.target?.kind === 'source' && x.target.pos === SMALL.start.indexOf('\n~~~') + 1)).toBe(true);
    const two = states.filter((x) => x.caption === 'Two');
    expect(two.at(-1)?.target).toEqual({ kind: 'page', selector: '.warn' });
    expect(two.some((x) => x.pulse === '.warn')).toBe(true);
    expect(p.state.target).toBeNull();
  });

  it('with reduced motion, puts each edit in whole', async () => {
    const s = surface(SMALL.start);
    const { p } = player(SMALL, s, { reduced: true });
    p.play();
    await settle();
    expect(s.value).toBe(textAt(SMALL, 3));
    expect(s.log.filter((l) => l.startsWith('replace'))).toEqual([
      `replace ${SMALL.start.indexOf('\n~~~')} ${SMALL.start.indexOf('\n~~~')} "\\nline  !! _  -> p.warn"`,
      `replace ${textAt(SMALL, 1).indexOf('Hello')} ${textAt(SMALL, 1).indexOf('Hello') + 5} "Hi there"`,
    ]);
  });

  it('pauses mid-word and goes on from the same place', async () => {
    const s = surface(SMALL.start);
    const { p } = player(SMALL, s);
    let n = 0;
    s.onReplace = () => {
      if (++n === 5) p.pause();
    };
    p.play();
    await settle();
    expect(p.state.phase).toBe('paused');
    const held = s.value;
    expect(held).not.toBe(textAt(SMALL, 1));
    await settle();
    expect(s.value).toBe(held);
    s.onReplace = null;
    p.play();
    await settle();
    expect(p.state.phase).toBe('done');
    expect(s.value).toBe(textAt(SMALL, 3));
  });

  it('goes to the next and previous steps, and restarts', async () => {
    const s = surface(SMALL.start);
    const { p } = player(SMALL, s);
    let n = 0;
    s.onReplace = () => {
      if (++n === 3) {
        s.onReplace = null;
        p.next();
      }
    };
    p.play();
    await settle();
    expect(p.state.phase).toBe('done');
    expect(s.value).toBe(textAt(SMALL, 3));
    // Back from the end: the last step again, from the text before it.
    p.pause();
    p.prev();
    expect(p.state.step).toBe(2);
    await settle();
    expect(s.value).toBe(textAt(SMALL, 3));
    p.restart();
    expect(s.value).toBe(textAt(SMALL, 0));
    await settle();
    expect(s.value).toBe(textAt(SMALL, 3));
  });

  it('jumps while paused and stays paused on the step it reached', async () => {
    const s = surface(SMALL.start);
    const { p } = player(SMALL, s);
    s.onReplace = () => {
      s.onReplace = null;
      p.pause();
    };
    p.play();
    await settle();
    p.next();
    await settle();
    expect(p.state.phase).toBe('paused');
    expect(p.state.step).toBe(1);
    expect(p.state.caption).toBe('Two');
    expect(s.value).toBe(textAt(SMALL, 1));
    // Taken over there, the step the caption described is put in whole.
    p.handOver();
    expect(p.state.phase).toBe('handed');
    expect(s.value).toBe(textAt(SMALL, 2));
  });

  it('hands over the moment the reader takes the text, finishing the word it was typing', async () => {
    const s = surface(SMALL.start);
    const { p } = player(SMALL, s);
    let n = 0;
    s.onReplace = () => {
      if (++n === 4) {
        s.onReplace = null;
        p.handOver();
      }
    };
    p.play();
    await settle();
    expect(p.state.phase).toBe('handed');
    expect(p.state.caption).toBe(HANDED_CAPTION);
    expect(s.value).toBe(textAt(SMALL, 1));
    // Nothing more is typed after that.
    const after = s.log.length;
    await settle();
    expect(s.log.length).toBe(after);
  });

  it('shows a tutorial at rest without playing, and a hand-over at rest says nothing', () => {
    const s = surface('');
    const { p } = player(SMALL, s);
    p.load(SMALL);
    expect(s.value).toBe(textAt(SMALL, 3));
    expect(p.state.phase).toBe('ready');
    p.handOver();
    expect(p.state.phase).toBe('handed');
    expect(p.state.caption).toBe('');
    p.load(SMALL, 'start');
    expect(s.value).toBe(SMALL.start);
  });

  it('holds the page while half a line (or half an edit) is typed', async () => {
    const lines: Tutorial = { ...SMALL, steps: [{ caption: 'Lines', do: { type: 'type', after: 'Hello', text: '\nab\ncd', draw: 'line' } }, { caption: 'Whole', do: { type: 'replace', find: 'ab', with: 'xyz', draw: 'end' } }] };
    const s = surface(lines.start);
    const { p, states } = player(lines, s);
    const held: [string, boolean][] = [];
    s.onReplace = () => held.push([s.value.slice(s.value.indexOf('Hello')), p.state.hold]);
    p.play();
    await settle();
    // The page may be drawn once each line is finished, never in the middle of one.
    const free = held.filter(([, h]) => !h).map(([t]) => t);
    expect(free).toEqual(['Hello\n\n', 'Hello\nab\n\n']);
    expect(free.some((t) => t.startsWith('Hello\nx'))).toBe(false);
    expect(states.at(-1)?.hold).toBe(false);
    expect(s.value).toBe(textAt(lines, 2));
  });

  it('waits for a page element before pointing at it', async () => {
    let drawn = false;
    const s = surface(SMALL.start, () => drawn);
    const look: Tutorial = { ...SMALL, steps: [{ caption: 'Look', page: '.x', pause: 200 }] };
    const { p } = player(look, s);
    p.play();
    await Promise.resolve();
    expect(p.state.caption).toBe('');
    drawn = true;
    await settle();
    expect(p.state.phase).toBe('done');
  });
});

describe('placing a caption', () => {
  const bounds = { left: 0, top: 0, width: 600, height: 400 };
  it('goes below its anchor when there is room, with the arrow on top', () => {
    const r = placeCaption({ left: 100, top: 50, width: 200, height: 20 }, { width: 240, height: 60 }, bounds);
    expect(r.side).toBe('top');
    expect(r.top).toBe(82);
    expect(r.left).toBe(98);
    expect(r.arrow).toBe(30);
  });
  it('goes above near the bottom, and stays inside the bounds', () => {
    const r = placeCaption({ left: 580, top: 360, width: 20, height: 20 }, { width: 240, height: 60 }, bounds);
    expect(r.side).toBe('bottom');
    expect(r.top).toBe(360 - 12 - 60);
    expect(r.left).toBe(600 - 8 - 240);
    expect(r.arrow).toBeGreaterThan(200);
    expect(r.arrow).toBeLessThanOrEqual(226);
  });
  it('goes beside an anchor too tall for above or below, preferring its left', () => {
    const r = placeCaption({ left: 340, top: 20, width: 240, height: 360 }, { width: 240, height: 60 }, bounds);
    expect(r.side).toBe('right');
    expect(r.left).toBe(340 - 12 - 240);
    expect(r.arrow).toBe(20 + 56 - r.top);
    const l = placeCaption({ left: 20, top: 20, width: 240, height: 360 }, { width: 240, height: 60 }, bounds);
    expect(l.side).toBe('left');
    expect(l.left).toBe(272);
  });
  it('can prefer above, for the line being typed', () => {
    expect(placeCaption({ left: 100, top: 200, width: 200, height: 20 }, { width: 240, height: 60 }, bounds, undefined, 'above').side).toBe('bottom');
    expect(placeCaption({ left: 100, top: 20, width: 200, height: 20 }, { width: 240, height: 60 }, bounds, undefined, 'above').side).toBe('top');
  });
});


describe('ticking a task on the page', () => {
  const doc = '~~~ selfscribe\nline  [] _  -> li  input=checkbox\n~~~\n[] call the dentist\n[x] water the plants\n- [ ] Charger\n';
  it('ticks and unticks the nth task line, keeping its own spelling', () => {
    expect(toggleTask(doc, 0)).toBe(doc.replace('[] call', '[x] call'));
    expect(toggleTask(doc, 1)).toBe(doc.replace('[x] water', '[] water'));
    expect(toggleTask(doc, 2)).toBe(doc.replace('- [ ] Charger', '- [x] Charger'));
    expect(toggleTask(toggleTask(doc, 2) ?? '', 2)).toBe(doc);
  });
  it('never counts the rules block, and says when there is no such task', () => {
    expect(toggleTask(doc, 3)).toBeNull();
  });
});
