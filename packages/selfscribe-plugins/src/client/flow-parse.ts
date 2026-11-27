/**
 * `flow`: the text of a flow diagram, read into nodes, groups and links. The format follows
 * Flowcraft's (the author's own diagram editor, MIT), with positions made optional:
 *
 *   set direction=LR
 *   group backend "Backend" {
 *     node api "API" :service
 *     node db "Orders" :database
 *   }
 *   link web -> api "HTTPS" moving
 *   step "The browser asks": web api
 *
 * `moving` makes dashes travel along a link (`set moving=on` for all of them), `step` lines
 * show the diagram in stages, and `a -> b -> c` is a chain of links. Circuit parts
 * (`:battery`, `:lamp`, `:switch` …) are schematic symbols joined by wires, and `set start=idle`
 * makes the diagram a state machine a reader can run (with `move "event": a b c` lines, one
 * driven over the drawing, stop to stop). `path` lines are ways through it to follow, and a
 * state's line written as a link (`a -> b color=red`) changes that link. `keep` lines are rules that hold the
 * boxes in line (flow-constrain.ts). No DOM here, so it runs in Node. Errors carry the 1-based line they were found on.
 */

import { checkKeeps } from "./flow-constrain.js";
import { REPEAT_MAX, copiesOf, copyAt, fillValue, type FlowRepeat } from "./flow-repeat.js";

export type { FlowRepeat } from "./flow-repeat.js";

export type Direction = "TB" | "LR" | "BT" | "RL";
export type Route = "ortho" | "straight" | "curved";
export type ArrowKind = "none" | "arrow" | "open" | "triangle" | "diamond" | "odiamond" | "circle" | "many" | "one";
export type PartName =
  | "battery" | "resistor" | "lamp" | "switch" | "switch-closed" | "button" | "led" | "diode" | "capacitor" | "ground" | "junction" | "motor";
export type ShapeName =
  | "rect" | "round" | "pill" | "ellipse" | "diamond" | "hexagon" | "parallelogram"
  | "cylinder" | "document" | "note" | "actor" | "cloud" | "table" | "text"
  | PartName;

/** Circuit parts: drawn as schematic symbols, and the links between two of them are wires. */
export const PARTS: readonly PartName[] = ["battery", "resistor", "lamp", "switch", "switch-closed", "button", "led", "diode", "capacitor", "ground", "junction", "motor"];
export const SHAPES: readonly ShapeName[] = ["rect", "round", "pill", "ellipse", "diamond", "hexagon", "parallelogram", "cylinder", "document", "note", "actor", "cloud", "table", "text", ...PARTS];
/** Friendlier names for shapes, so `:database` reads as what it is. */
const SHAPE_ALIASES: Record<string, ShapeName> = {
  box: "rect", service: "rect", process: "rect", step: "round", start: "pill", end: "pill", stop: "pill", terminal: "pill",
  circle: "ellipse", decision: "diamond", choice: "diamond", database: "cylinder", db: "cylinder", store: "cylinder",
  data: "parallelogram", io: "parallelogram", doc: "document", file: "document", person: "actor", user: "actor",
  entity: "table", label: "text",
  cell: "battery", bulb: "lamp", light: "lamp", "switch-open": "switch", "switch-off": "switch", "switch-on": "switch-closed",
  cap: "capacitor", earth: "ground", "push-button": "button", push: "button", dot: "junction", join: "junction",
};
export const isPart = (shape: ShapeName): shape is PartName => (PARTS as readonly string[]).includes(shape);
export type Speed = "on" | "slow" | "fast";
export const ARROWS: readonly ArrowKind[] = ["none", "arrow", "open", "triangle", "diamond", "odiamond", "circle", "many", "one"];
/** The link tokens and the arrow heads they put at the start and the end. */
const LINK_TOKENS: Record<string, [ArrowKind, ArrowKind, boolean]> = {
  "->": ["none", "arrow", false],
  "<-": ["arrow", "none", false],
  "<->": ["arrow", "arrow", false],
  "--": ["none", "none", false],
  "=>": ["none", "triangle", true],
};
/** Colour names that follow the theme; a #hex colour is used as written. */
export const TONES = ["accent", "green", "orange", "yellow", "purple", "teal", "red", "grey"] as const;

export interface FlowNode {
  id: string;
  text: string;
  shape: ShapeName;
  /** The name the shape was given by (`database`, `decision`), which picks its colour. */
  kind?: string;
  color?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  parent?: string;
  /** Table rows, `name | type`. */
  rows: string[];
  line: number;
  /** Part of placement `inside` (a `use` line): its line is that `use` line. */
  inside?: string;
  /** `record="Book the ferry"`: the record of `set data=` this step stands for (else its text). */
  record?: string;
  /** `do=send-invoice`: the automation action this step runs when the flow runs (D234). */
  does?: string;
  /**
   * `wait=answer|3d|2026-12-01|due`: a run stops here until a person picks the way on, until a
   * time has passed, until a day, or until the day in a column of the record (D237).
   */
  wait?: string;
  /**
   * A shape of the writer's own, from its type (`type valve draw="M0 50 L100 0 L100 100Z"`): an
   * SVG path in a box 100 by 100, stretched to the node's box.
   */
  draw?: string;
  /** A sign drawn large in the box (`type server icon="🖥"`). */
  icon?: string;
  /** The text goes under the box, not in it (a drawn shape's or an icon's own). */
  labelBelow?: boolean;
  /** `motion=spin|pulse|blink|float`: it moves, for as long as it is shown that way. */
  motion?: Motion;
}

export const MOTIONS = ["spin", "pulse", "blink", "float"] as const;
export type Motion = (typeof MOTIONS)[number];
/** `spin`, `pulse`, `blink`, `float`; `none` (or `off`) for stillness; undefined for anything else. */
function motionOf(v: string): Motion | "none" | undefined {
  const m = v.toLowerCase();
  if (m === "none" || m === "off" || m === "still") return "none";
  return (MOTIONS as readonly string[]).includes(m) ? (m as Motion) : undefined;
}
/** A path that only draws: the letters and numbers of SVG path data, nothing else, and not endless. */
const DRAWING = /^[MmLlHhVvCcSsQqTtAaZz0-9\s,.\-+eE]{2,4000}$/;

/** What `wait=` takes (D237). */
const WAIT = /^(?:answer|\d{1,4}[mhdw]|\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2})?|[A-Za-z_][A-Za-z0-9_.-]*)$/;
export interface FlowGroup {
  id: string;
  text: string;
  lane: boolean;
  parent?: string;
  color?: string;
  line: number;
  /** A placement of a block (`use NAME as ID`): the block's name. */
  use?: string;
  /** Part of placement `inside`. */
  inside?: string;
  /** A placement's place, `at X,Y` on its `use` line. */
  x?: number;
  y?: number;
}
/** `block NAME "Title" key=default { … }`: lines to place many times. */
export interface FlowBlock {
  name: string;
  title: string;
  /** The values `{key}` takes when a placement does not give one. */
  params: Record<string, string>;
  /** The lines between the braces, as written. */
  body: string;
  /** The `block` line and the closing `}` line. */
  line: number;
  end: number;
  /** The file it came from, when imported. */
  file?: string;
}
/** `use NAME as ID at X,Y key=value`: one placement of a block. */
export interface FlowUse {
  block: string;
  id: string;
  x?: number;
  y?: number;
  values: Record<string, string>;
  line: number;
  /** The group the `use` line is written in. */
  parent?: string;
  /** One copy made by a `repeat` line (`line` is that line): its number, row and column, from 1 (D256). */
  rep?: { prefix: string; i: number; row: number; col: number };
}
/** `type valve draw="…" size 70x50 color=teal motion=pulse`: a kind of box, with a shape of its own if it draws one. */
interface FlowTypeDef {
  shape?: ShapeName;
  kind?: string;
  color?: string;
  draw?: string;
  icon?: string;
  labelBelow?: boolean;
  w?: number;
  h?: number;
  motion?: Motion | "none";
}
/** One line of a state: what is different about one node, group or placement. */
export interface FlowStateItem {
  id: string;
  line: number;
  /** `motion=spin` in this state; `none` stops what moves otherwise. */
  motion?: Motion | "none";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  color?: string;
  /** `hidden` or `shown`. */
  hidden?: boolean;
  /** `closed` or `open` (a switch). */
  closed?: boolean;
  text?: string;
}
/**
 * One link line of a state, written as the link is (`web -> api color=red dashed moving`): what
 * is different about the links between those two boxes there.
 */
export interface FlowStateLink {
  from: string;
  to: string;
  line: number;
  color?: string;
  dash?: FlowLink["dash"];
  /** `moving` (or `moving=slow`, `fast`); `still` or `moving=off` stops one that moves. */
  moving?: Speed | "off";
  /** `hidden` or `shown`. */
  hidden?: boolean;
  text?: string;
  /** The links it changes, found once every line is read. */
  ids: string[];
}
/** `state night "At night" { lamp color=yellow … }`: a named set of differences. */
export interface FlowState {
  name: string;
  title: string;
  items: FlowStateItem[];
  /** What it changes about links. */
  links?: FlowStateLink[];
  line: number;
  end: number;
}
/** What `parseFlow` may be given: blocks from imported files, and the blocks being expanded. */
export interface ParseOptions {
  library?: ReadonlyMap<string, FlowBlock>;
  /** Imported files that could not be read. */
  missing?: ReadonlySet<string>;
  /** Blocks being expanded around this text, to stop a block using itself. */
  stack?: readonly string[];
}
export interface FlowLink {
  id: string;
  from: string;
  to: string;
  fromPort?: string;
  toPort?: string;
  start: ArrowKind;
  end: ArrowKind;
  text: string;
  route?: Route;
  dash: "solid" | "dashed" | "dotted";
  heavy: boolean;
  color?: string;
  /** Dashes travel along the link (`moving`, `moving=slow`); `off` overrides `set moving`. */
  moving?: Speed | "off";
  /** Written `<-`: what moves goes from `to` to `from`. */
  back: boolean;
  /** Both ends are circuit parts: a wire, without arrow heads unless it asks for them. */
  wire: boolean;
  line: number;
  /** Part of placement `inside`. */
  inside?: string;
  /** `if="total > 500"`: when the flow runs, this way is taken only when the test holds (D234). */
  test?: string;
}
/** `step "Caption": a b`: the nodes, groups or links that appear at this step. */
export interface FlowStep {
  text: string;
  names: string[];
  line: number;
  /** `state=night`: from this step on, the diagram is shown in that state. */
  state?: string;
  /** `path=incoming`: this step shows that path (a later step without one shows none). */
  path?: string;
}
/**
 * `path incoming "For this machine": netin raw route input proc color=green`: a named way
 * through the diagram, box by box. Shown, its boxes and the links between them are lit, the
 * rest is dimmed, and a packet travels along it (flow-path.ts).
 */
export interface FlowPath {
  name: string;
  title: string;
  /** The boxes it passes, in order. */
  stops: string[];
  color?: string;
  /** How fast the packet travels. */
  speed?: Speed;
  line: number;
}
/**
 * `move "accepted": filter_in proc`: an event of a machine driven over the drawing (with `set
 * start=`). From the first box (a stop), the reader can press the event; the packet travels the
 * boxes in order, along their links, and stops at the last (the next stop). The boxes between
 * are passed on the way. Without move lines a machine's every box is a state and every link an event.
 */
export interface FlowMove {
  /** The event: what the button says. */
  text: string;
  /** The boxes it passes, from the stop it leaves to the stop it reaches. */
  stops: string[];
  speed?: Speed;
  line: number;
}
/** `view checkout "Checkout" at 0,0 size 400x300 step=2 start=idle`: a named window onto the diagram. */
export interface FlowView {
  name: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  step?: number;
  start?: string;
  state?: string;
  line: number;
}
/** `from orders.flow view checkout`: this block shows (a view of) another diagram. */
export interface FlowSource {
  /** A file of the folder (`orders.flow`), or the name of a diagram on the same page. */
  file?: string;
  name?: string;
  view?: string;
  line: number;
}
/** The rules a `keep` line can end in (or have in the middle: `keep a left-of b`). */
export const KEEP_RULES = ["in-a-row", "in-a-column", "left-of", "above", "same-size", "same-width", "same-height", "centred-on", "inside"] as const;
export type KeepRule = (typeof KEEP_RULES)[number];
/**
 * Rules written the other way round (D256): `keep b right-of a` and `keep a beside b` are
 * left-of, `keep b below a` is above; read so that the one placed by the other comes second.
 */
export const KEEP_ALIASES = { "right-of": "left-of", beside: "left-of", below: "above" } as const;
/** Every word a keep line may use as its rule. */
export const KEEP_WORDS: readonly string[] = [...KEEP_RULES, ...Object.keys(KEEP_ALIASES), "centered-on"];
/** `keep a b c in-a-row gap=40`: a rule that keeps the drawing tidy while it is edited (flow-constrain.ts). */
export interface FlowKeep {
  rule: KeepRule;
  /** The first stays; the others follow it. */
  ids: string[];
  gap?: number;
  line: number;
  /** Written the other way round, with this word (`below`, `right-of`, `beside`). */
  as?: keyof typeof KEEP_ALIASES;
  /** Brought by a `repeat` line to keep its copies in order (D256): not a keep line of its own. */
  made?: boolean;
}
export interface FlowDiagram {
  title: string;
  /** `diagram NAME "Title"`: the name other blocks show it by. */
  name?: string;
  /** `set hidden=on`: drawn only through its views. */
  hidden?: boolean;
  views: FlowView[];
  source?: FlowSource;
  /** Blocks written here (not imported ones). */
  blocks: FlowBlock[];
  uses: FlowUse[];
  /** `repeat` lines (D256); their copies are in `uses`, marked `rep`. */
  repeats?: FlowRepeat[];
  /** `import parts.flow` lines. */
  imports: { file: string; line: number }[];
  states: FlowState[];
  /** `set state=night`: the whole diagram is shown in that state. */
  state?: string;
  direction: Direction;
  route: Route;
  hops: boolean;
  /** `kind` colours nodes by what they are; `plain` draws everything in the text colour. */
  colors: "kind" | "plain";
  /** `set moving=on`: every link moves unless it says `moving=off`. */
  moving?: Speed;
  /** `set start=idle`: the diagram is a state machine a reader can run, starting here. */
  start?: string;
  /** `set keep=panel`: what the reader clicks is kept in the data block `panel` of the document (flow-keep.ts). */
  keep?: string;
  /** The line `set keep=` is on, for the note a diagram file shows. */
  keepLine?: number;
  /** `set open=front`: the view the diagram opens on, in the page and in the editor (D247). */
  open?: string;
  /** `set data=tasks`: the records whose state the steps show (flow-records.ts). */
  data?: string;
  /**
   * `set data=tasks lane=status`: the column of those records whose value puts each step that
   * stands for one in a lane of its own (D251). Worked out when drawn, so it follows the records.
   */
  laneColumn?: string;
  /** `set track=orders column=status`: records whose column follows this flow (D234, the editor enforces it). */
  track?: string;
  trackColumn?: string;
  nodes: FlowNode[];
  groups: FlowGroup[];
  links: FlowLink[];
  steps: FlowStep[];
  /** `keep` lines: rules the boxes are held to after layout. */
  keeps: FlowKeep[];
  /** `path` lines: named ways through the diagram a reader can follow. */
  paths: FlowPath[];
  /** `set path=incoming`: the path shown from the start (and in a printed or exported copy). */
  path?: string;
  /** `move` lines: the events of a machine driven over the drawing, stop to stop (with `set start=`). */
  moves?: FlowMove[];
}
export interface FlowError {
  line: number;
  message: string;
}

type Token = { t: "w"; v: string } | { t: "s"; v: string } | { t: "kv"; k: string; v: string };

/** Words, "quoted text" (with \n, \" and \\) and key=value pairs; `//` starts a comment. */
export function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const quoted = (): string => {
    let s = "";
    i++;
    while (i < line.length && line[i] !== '"') {
      if (line[i] === "\\" && i + 1 < line.length) {
        const c = line[++i];
        s += c === "n" ? "\n" : (c ?? "");
      } else s += line[i];
      i++;
    }
    if (line[i] !== '"') throw new Error("a quote is not closed");
    i++;
    return s;
  };
  while (i < line.length) {
    const c = line[i] ?? "";
    if (c === " " || c === "\t") i++;
    else if (c === "/" && line[i + 1] === "/") break;
    else if (c === '"') out.push({ t: "s", v: quoted() });
    else if (c === "{" || c === "}") {
      out.push({ t: "w", v: c });
      i++;
    } else {
      let w = "";
      let q: string | null = null;
      // Braces end a word (`group g { a b }`), except in a value: `n={i*2}` is one (D256).
      while (i < line.length && !/\s/.test(line[i] ?? "") && (!/[{}]/.test(line[i] ?? "") || w.includes("="))) {
        if (line[i] === '"' && w.endsWith("=")) {
          q = quoted();
          break;
        }
        w += line[i++];
      }
      const eq = w.indexOf("=");
      if (eq > 0 && !/[<>-]/.test(w.slice(0, eq)) && w[eq + 1] !== ">") out.push({ t: "kv", k: w.slice(0, eq).toLowerCase(), v: q ?? w.slice(eq + 1) });
      else out.push({ t: "w", v: w });
    }
  }
  return out;
}

const ID = /^[\p{L}\p{N}_-]+$/u;
const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6})$/i;

const PORT = /^([nesw]|[ewr]\d+)$/;
/** A link's end as written: `a`, `a.e` (a side), `p1.motor` and `p1.motor.e` (a part of a placement). */
function endOf(word: string): [string, string | undefined] {
  const dot = word.lastIndexOf(".");
  if (dot > 0 && PORT.test(word.slice(dot + 1))) return [word.slice(0, dot), word.slice(dot + 1)];
  return [word, undefined];
}

function shapeOf(name: string): ShapeName | undefined {
  const n = name.toLowerCase();
  return (SHAPES as readonly string[]).includes(n) ? (n as ShapeName) : Object.hasOwn(SHAPE_ALIASES, n) ? SHAPE_ALIASES[n] : undefined;
}
function colorOf(v: string): string | undefined {
  const c = v.toLowerCase();
  if (c === "gray") return "grey";
  return (TONES as readonly string[]).includes(c) || COLOR.test(c) ? c : undefined;
}
function num(v: string | undefined, re: RegExp): [number, number] | null {
  const m = re.exec(v ?? "");
  return m ? [Number(m[1]), Number(m[2])] : null;
}
/** `on`, `slow`, `fast` or `off` for `moving=`; undefined when it is none of them. */
function speedOf(v: string): Speed | "off" | undefined {
  const s = v.toLowerCase();
  if (/^(on|yes|true|normal)$/.test(s)) return "on";
  if (/^(off|no|false|none)$/.test(s)) return "off";
  return s === "slow" || s === "fast" ? s : undefined;
}
const MOVING_WORDS = new Set(["moving", "animated", "animate"]);

/** Reads a flow block. The diagram is always returned; `errors` says what was skipped. */
export function parseFlow(text: string, opts: ParseOptions = {}): { diagram: FlowDiagram; errors: FlowError[] } {
  let capture: { block: FlowBlock; depth: number; lines: string[] } | null = null;
  let stateCap: FlowState | null = null;
  let stateLine = 0;
  const d: FlowDiagram = { title: "", views: [], blocks: [], uses: [], imports: [], states: [], direction: "TB", route: "ortho", hops: true, colors: "kind", nodes: [], groups: [], links: [], steps: [], keeps: [], paths: [] };
  const errors: FlowError[] = [];
  let pathLine = 0;
  let directionSet = false;
  let startLine = 0;
  let openLine = 0;
  let laneLine = 0;
  const headsGiven = new Set<FlowLink>();
  const unlabelled = new Set<FlowNode>();
  const types = new Map<string, FlowTypeDef>();
  const ids = new Set<string>();
  const members: { group: string; id: string; line: number }[] = [];
  const open: FlowGroup[] = [];
  let table: { node: FlowNode; indent: number } | null = null;
  const err = (line: number, message: string) => errors.push({ line, message });
  /** A problem said once on its line, however many copies or placements meet it. */
  const said = new Set<string>();
  const once = (line: number, message: string): void => {
    if (said.has(`${line}\n${message}`)) return;
    said.add(`${line}\n${message}`);
    err(line, message);
  };

  const lines = text.split(/\r?\n/);
  lines.forEach((raw, index) => {
    const ln = index + 1;
    // The lines of a state: one thing each, and what is different about it there.
    if (stateCap) {
      const t = raw.trim();
      if (t === "}" || t.startsWith("} ")) {
        stateCap.end = ln;
        d.states.push(stateCap);
        stateCap = null;
      } else if (t && !t.startsWith("//") && !t.startsWith("#")) stateItem(t, ln);
      return;
    }
    // The lines of a block are kept as written, to be read again for each placement.
    if (capture) {
      const t = raw.trim();
      if (/^(group|lane|block)\b/.test(t) && t.includes("{") && !t.includes("}")) capture.depth++;
      else if (t === "}" || t.startsWith("} ")) {
        if (capture.depth === 0) {
          capture.block.body = capture.lines.join("\n");
          capture.block.end = ln;
          d.blocks.push(capture.block);
          capture = null;
          return;
        }
        capture.depth--;
      }
      capture.lines.push(raw);
      return;
    }
    const indent = /^[ \t]*/.exec(raw)?.[0].replace(/\t/g, "    ").length ?? 0;
    const tr = raw.trim();
    if (tr === "" || tr.startsWith("//") || tr.startsWith("#")) return;
    if (table && indent > table.indent) {
      table.node.rows.push(tr);
      return;
    }
    table = null;
    let toks: Token[];
    try {
      toks = tokenize(tr);
    } catch (e) {
      err(ln, (e as Error).message);
      return;
    }
    const first = toks[0];
    if (!first) return;
    const kw = first.t === "w" ? first.v : "";
    const rest = toks.slice(1);
    const second = toks[1];
    if (second?.t === "w" && Object.hasOwn(LINK_TOKENS, second.v)) return void link(toks, ln);
    switch (kw) {
      case "}":
        if (!open.pop()) err(ln, "there is no open group to close");
        return;
      case "diagram":
      case "title": {
        // `diagram orders "Orders"`: a name other blocks can show it by, and a title.
        const w = rest[0];
        if (kw === "diagram" && w?.t === "w" && ID.test(w.v)) d.name = w.v;
        const s = rest.find((t) => t.t === "s") ?? rest[0];
        d.title = s && s.t !== "kv" ? s.v : "";
        return;
      }
      case "view":
        return void view(rest, ln);
      case "from":
        return void from(rest, ln);
      case "state": {
        const name = rest[0];
        if (name?.t !== "w" || !ID.test(name.v)) return void err(ln, 'a state needs a name: state night "At night" {');
        if (rest[rest.length - 1]?.v !== "{") return void err(ln, `state ${name.v} opens with { at the end of its line, and closes with } on a line of its own`);
        if (d.states.some((s) => s.name === name.v)) return void err(ln, `there is already a state called "${name.v}"`);
        const st: FlowState = { name: name.v, title: "", items: [], line: ln, end: ln };
        for (const t of rest.slice(1, -1)) {
          if (t.t === "s") st.title = t.v;
          else err(ln, `unexpected "${t.t === "kv" ? `${t.k}=${t.v}` : t.v}" on a state line`);
        }
        stateCap = st;
        return;
      }
      case "block": {
        const name = rest[0];
        if (name?.t !== "w" || !ID.test(name.v)) return void err(ln, 'a block needs a name: block pump "Pump" {');
        if (rest[rest.length - 1]?.v !== "{") return void err(ln, `block ${name.v} opens with { at the end of its line, and closes with } on a line of its own`);
        if (d.blocks.some((b) => b.name === name.v)) return void err(ln, `there is already a block called "${name.v}"`);
        const b: FlowBlock = { name: name.v, title: "", params: {}, body: "", line: ln, end: ln };
        for (const t of rest.slice(1, -1)) {
          if (t.t === "s") b.title = t.v;
          else if (t.t === "kv" && ID.test(t.k)) b.params[t.k] = t.v;
          else err(ln, `unexpected "${t.t === "kv" ? `${t.k}=${t.v}` : t.v}" on a block line`);
        }
        capture = { block: b, depth: 0, lines: [] };
        return;
      }
      case "use":
        return void use(rest, ln);
      case "repeat":
        return void repeatLine(rest, ln);
      case "import": {
        const f = rest[0];
        if (f?.t !== "w" || !/\.flow$/i.test(f.v)) return void err(ln, "import names a .flow file: import parts.flow");
        d.imports.push({ file: f.v, line: ln });
        if (opts.missing?.has(f.v)) err(ln, `there is no file called "${f.v}" next to this document`);
        return;
      }
      case "direction":
        return void setting("direction", rest[0]?.t === "w" ? rest[0].v : "", ln);
      case "set":
        for (const t of rest) {
          if (t.t === "kv") setting(t.k, t.v, ln);
          else err(ln, `set expects key=value, not "${t.v}"`);
        }
        return;
      case "type": {
        const name = rest[0];
        if (name?.t !== "w" || !ID.test(name.v)) return void err(ln, "type needs a name: type service shape=rect color=teal");
        const ty: FlowTypeDef = {};
        const words = rest.slice(1);
        for (let i = 0; i < words.length; i++) {
          const t = words[i] as Token;
          if (t.t === "kv" && t.k === "shape" && shapeOf(t.v)) {
            ty.shape = shapeOf(t.v);
            ty.kind = t.v.toLowerCase();
          }
          else if (t.t === "kv" && t.k === "color" && colorOf(t.v)) ty.color = colorOf(t.v);
          // A shape of your own: the path of its outline in a box 100 by 100.
          else if (t.t === "kv" && t.k === "draw") {
            if (DRAWING.test(t.v) && /^\s*[Mm]/.test(t.v)) ty.draw = t.v.trim();
            else err(ln, 'draw= is the path of the shape in a box 100 by 100, in SVG path letters: draw="M0 50 L100 0 L100 100 Z"');
          } else if (t.t === "kv" && t.k === "icon" && t.v.trim() && [...t.v.trim()].length <= 4) ty.icon = t.v.trim();
          else if (t.t === "kv" && t.k === "icon") err(ln, 'icon= is one sign, like icon="🖥"');
          else if (t.t === "kv" && t.k === "label" && /^(below|inside)$/i.test(t.v)) ty.labelBelow = t.v.toLowerCase() === "below";
          else if (t.t === "kv" && t.k === "motion" && motionOf(t.v)) ty.motion = motionOf(t.v);
          else if (t.t === "kv" && t.k === "motion") err(ln, `motion is ${MOTIONS.join(", ")} or none`);
          else if ((t.t === "w" && t.v === "size") || (t.t === "kv" && t.k === "size")) {
            const p = num(t.t === "kv" ? t.v : words[++i]?.v, /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
            if (p) [ty.w, ty.h] = [Math.max(8, p[0]), Math.max(8, p[1])];
            else err(ln, "size expects WxH, like size 70x50");
          } else err(ln, `unexpected "${t.t === "kv" ? `${t.k}=${t.v}` : t.v}" in a type: it can say shape=, color=, draw=, icon=, size WxH, label=below and motion=`);
        }
        types.set(name.v, ty);
        return;
      }
      case "node":
        return void node(rest, ln, indent);
      case "group":
      case "lane":
        return void group(rest, ln, kw === "lane");
      case "link":
        return void link(rest, ln);
      case "step":
      case "step:":
        return void step(rest, ln);
      case "path":
        return void pathLineOf(rest, ln);
      case "move":
      case "move:":
        return void moveLine(rest, ln);
      case "keep":
        return void keepLine(rest, ln);
      default:
        err(ln, `unknown word "${kw || tr.slice(0, 20)}": a line starts with node, group, lane, link, step, path, move, view, keep, use, repeat, set or type`);
    }
  });

  /**
   * Each `use` line becomes its block's lines read again with the placement's values, every
   * name inside given the placement's name in front (`p1.motor`), in a group named for the
   * placement. A block's own `at X,Y` are counted from its top-left corner.
   */
  function expandUses(): void {
    const library = new Map<string, FlowBlock>(opts.library ?? []);
    for (const b of d.blocks) library.set(b.name, b);
    const stack = opts.stack ?? [];
    for (const u of d.uses) {
      const b = library.get(u.block);
      if (!b) {
        const names = [...library.keys()];
        once(u.line, `no block called "${u.block}"${names.length ? `: the blocks here are ${names.join(", ")}` : ""}`);
        continue;
      }
      if (stack.includes(b.name)) {
        once(u.line, `block "${b.name}" uses itself (${[...stack, b.name].join(" → ")})`);
        continue;
      }
      const values: Record<string, string> = {};
      for (const [k, v] of Object.entries(b.params)) values[k.toLowerCase()] = v;
      if (u.rep) {
        // A copy made by a repeat line: its number, row and column, and its values worked out
        // from them, the block's values and the line's plain values (D256).
        const own: Record<string, string> = { i: String(u.rep.i), row: String(u.rep.row), col: String(u.rep.col) };
        const plain = (name: string): string | undefined => {
          const v = Object.entries(u.values).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
          return v !== undefined && !v.includes("{") ? v : undefined;
        };
        const vars = (name: string) => own[name.toLowerCase()] ?? plain(name) ?? values[name.toLowerCase()];
        Object.assign(values, own);
        for (const [k, v] of Object.entries(u.values)) values[k.toLowerCase()] = fillValue(v, vars, (m) => once(u.line, m));
      } else {
        // A placement on its own line is as the first copy would be: number 1, row 1, column 1.
        for (const k of ["i", "row", "col"]) if (!(k in values)) values[k] = "1";
        for (const [k, v] of Object.entries(u.values)) values[k.toLowerCase()] = v;
      }
      const missing = new Set<string>();
      const fill = (s: string) =>
        s.replace(/\{([\p{L}\p{N}_-]+)\}/gu, (m, k: string) => {
          const v = values[k.toLowerCase()];
          if (v === undefined) missing.add(k);
          return v ?? m;
        });
      const body = fill(b.body);
      const title = fill(b.title);
      for (const k of missing) once(u.line, `"{${k}}" in block "${b.name}" has no value: write ${k.toLowerCase()}=… on this line, or a default on the block line`);
      const sub = parseFlow(body, { library, stack: [...stack, b.name] });
      for (const e of sub.errors) once(u.line, `in block "${b.name}", its line ${e.line}: ${e.message}`);
      const s = sub.diagram;
      const pre = (id: string) => `${u.id}.${id}`;
      const placed = [...s.nodes, ...s.groups].filter((x) => x.x !== undefined);
      const mx = placed.length ? Math.min(...placed.map((x) => x.x ?? 0)) : 0;
      const my = placed.length ? Math.min(...placed.map((x) => x.y ?? 0)) : 0;
      const at = (x: { x?: number; y?: number }) => (x.x !== undefined && u.x !== undefined ? { x: u.x + x.x - mx, y: (u.y ?? 0) + (x.y ?? 0) - my } : {});
      d.groups.push({ id: u.id, text: title, lane: false, line: u.line, use: b.name, ...(u.parent ? { parent: u.parent } : {}), ...(u.x !== undefined ? { x: u.x, y: u.y ?? 0 } : {}) });
      for (const g of s.groups) {
        const { x: _x, y: _y, ...rest } = g;
        d.groups.push({ ...rest, ...at(g), id: pre(g.id), parent: g.parent ? pre(g.parent) : u.id, line: u.line, inside: u.id });
      }
      for (const n of s.nodes) {
        const { x: _x, y: _y, ...rest } = n;
        d.nodes.push({ ...rest, ...at(n), id: pre(n.id), parent: n.parent ? pre(n.parent) : u.id, line: u.line, inside: u.id });
      }
      for (const L of s.links) d.links.push({ ...L, id: pre(L.id), from: pre(L.from), to: pre(L.to), line: u.line, inside: u.id });
      // A block's own rules hold in every placement, between its own parts.
      for (const k of s.keeps) d.keeps.push({ ...k, ids: k.ids.map(pre), line: u.line });
    }
  }

  /** `lamp color=yellow`, `door at 120,40 size 80x40`, `guard hidden`, `sw closed`, `sign "Closed"`. */
  function stateItem(line: string, ln: number): void {
    let toks: Token[];
    try {
      toks = tokenize(line);
    } catch (e) {
      return void err(ln, (e as Error).message);
    }
    const idT = toks[0];
    if (idT?.t !== "w") return void err(ln, 'a state line starts with a name: lamp color=yellow');
    const second = toks[1];
    if (second?.t === "w" && Object.hasOwn(LINK_TOKENS, second.v)) return void stateLink(toks, ln);
    const it: FlowStateItem = { id: idT.v, line: ln };
    for (let i = 1; i < toks.length; i++) {
      const t = toks[i];
      if (!t) break;
      if (t.t === "s") it.text = t.v;
      else if (t.t === "w" && t.v === "at") {
        const p = num(toks[++i]?.v, /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
        if (p) [it.x, it.y] = p;
        else err(ln, "at expects X,Y, like at 120,40");
      } else if (t.t === "w" && t.v === "size") {
        const p = num(toks[++i]?.v, /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
        if (p) [it.w, it.h] = [Math.max(8, p[0]), Math.max(8, p[1])];
        else err(ln, "size expects WxH, like size 160x60");
      } else if (t.t === "w" && (t.v === "hidden" || t.v === "shown")) it.hidden = t.v === "hidden";
      else if (t.t === "w" && (t.v === "closed" || t.v === "open")) it.closed = t.v === "closed";
      else if (t.t === "kv" && (t.k === "color" || t.k === "colour") && colorOf(t.v)) it.color = colorOf(t.v);
      else if (t.t === "kv" && t.k === "motion" && motionOf(t.v)) it.motion = motionOf(t.v);
      else if (t.t === "kv" && t.k === "motion") err(ln, `motion is ${MOTIONS.join(", ")} or none`);
      // A colour that is not one of the theme's: say which there are (writing a lesson, `blue` was the first guess).
      else if (t.t === "kv" && (t.k === "color" || t.k === "colour")) err(ln, `"${t.v}" is not a colour here: use ${TONES.join(", ")}, or a hex colour such as #4f7cff`);
      else err(ln, `unexpected "${t.t === "kv" ? `${t.k}=${t.v}` : t.v}": a state line can say at X,Y, size WxH, color=…, motion=…, hidden, shown, open, closed or "text"`);
    }
    (stateCap as FlowState).items.push(it);
  }

  /**
   * `web -> api color=red dashed moving`, `a -> b -> c hidden`, `db -- api "reads" still`: the
   * links between those boxes (either way round) in the state. A chain is a line for each pair.
   */
  function stateLink(toks: Token[], ln: number): void {
    const ends: [string, string][] = [];
    let j = 0;
    for (;;) {
      const p = toks[j];
      const k = toks[j + 1];
      const q = toks[j + 2];
      if (p?.t !== "w" || k?.t !== "w" || !Object.hasOwn(LINK_TOKENS, k.v) || q?.t !== "w") break;
      ends.push([endOf(p.v)[0], endOf(q.v)[0]]);
      j += 2;
    }
    const ch: Omit<FlowStateLink, "from" | "to" | "ids" | "line"> = {};
    for (const t of toks.slice(j + 1)) {
      if (t.t === "s") ch.text = t.v;
      else if (t.t === "w" && (t.v === "hidden" || t.v === "shown")) ch.hidden = t.v === "hidden";
      else if (t.t === "w" && (t.v === "dashed" || t.v === "dotted" || t.v === "solid")) ch.dash = t.v;
      else if (t.t === "w" && MOVING_WORDS.has(t.v.toLowerCase())) ch.moving = "on";
      else if (t.t === "w" && t.v === "still") ch.moving = "off";
      else if (t.t === "kv" && t.k === "dash" && (t.v === "solid" || t.v === "dashed" || t.v === "dotted")) ch.dash = t.v;
      else if (t.t === "kv" && (t.k === "moving" || t.k === "animated") && speedOf(t.v)) ch.moving = speedOf(t.v);
      else if (t.t === "kv" && (t.k === "moving" || t.k === "animated")) err(ln, "moving is on, slow, fast or off");
      else if (t.t === "kv" && (t.k === "color" || t.k === "colour") && colorOf(t.v)) ch.color = colorOf(t.v);
      else if (t.t === "kv" && (t.k === "color" || t.k === "colour")) err(ln, `"${t.v}" is not a colour here: use ${TONES.join(", ")}, or a hex colour such as #4f7cff`);
      else err(ln, `unexpected "${t.t === "kv" ? `${t.k}=${t.v}` : t.v}": a link in a state can say color=…, dashed, dotted, solid, moving (or moving=slow, fast), still, hidden, shown or "text"`);
    }
    const st = stateCap as FlowState;
    for (const [from, to] of ends) (st.links ??= []).push({ from, to, line: ln, ids: [], ...ch });
  }

  function use(rest: Token[], ln: number): void {
    const name = rest[0];
    const as = rest[1];
    const idT = rest[2];
    if (name?.t !== "w" || as?.t !== "w" || as.v !== "as" || idT?.t !== "w") return void err(ln, "a placement reads: use pump as p1 at 100,40");
    if (!claim(idT.v, ln)) return;
    const u: FlowUse = { block: name.v, id: idT.v, values: {}, line: ln };
    const inside = open[open.length - 1];
    if (inside) u.parent = inside.id;
    for (let i = 3; i < rest.length; i++) {
      const t = rest[i];
      if (!t) break;
      if (t.t === "w" && t.v === "at") {
        const p = num(rest[++i]?.v, /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
        if (p) [u.x, u.y] = p;
        else err(ln, "at expects X,Y, like at 120,40");
      } else if (t.t === "kv") u.values[t.k] = t.v;
      else err(ln, `unexpected "${t.v}" on a use line`);
    }
    d.uses.push(u);
  }

  /**
   * `repeat cell as c 4x3 at 0,0 gap 20,30 n={i} joined` (D256): the block placed as a row
   * (`5 across`, or just `5`), a column (`5 down`) or a grid (across x down), the copies named
   * c1, c2 … across then down. Each is a placement like a `use` line's, its values worked out
   * for it; `keep` rules keep them in order, `gap` apart, whatever size each is drawn; `joined`
   * links each to the next, `join="{this}.out -> {next}.in"` writes a link of your own for each.
   */
  function repeatLine(rest: Token[], ln: number): void {
    const [bT, asT, pT, nT] = rest;
    if (bT?.t !== "w" || asT?.t !== "w" || asT.v !== "as" || pT?.t !== "w" || nT?.t !== "w") return void err(ln, "a repeat line reads: repeat cell as c 5 across at 0,0 gap 20 (or 5 down, or 4x3 for four across and three down)");
    if (!ID.test(pT.v)) return void err(ln, `"${pT.v}" is not a name for the copies: use letters, digits, - and _`);
    const r: FlowRepeat = { block: bT.v, prefix: pT.v, cols: 1, rows: 1, way: "across", x: 0, y: 0, gapX: 20, gapY: 20, values: {}, joined: false, joins: [], line: ln };
    const grid = /^(\d+)[x×](\d+)$/i.exec(nT.v);
    let i = 4;
    if (grid) {
      r.cols = Number(grid[1]);
      r.rows = Number(grid[2]);
      r.way = "grid";
    } else if (/^\d+$/.test(nT.v)) {
      const way = rest[4];
      if (way?.t === "w" && (way.v === "across" || way.v === "down")) {
        r.way = way.v;
        i = 5;
      }
      if (r.way === "down") r.rows = Number(nT.v);
      else r.cols = Number(nT.v);
    } else return void err(ln, `"${nT.v}" is not how many: write a number (5 across, 5 down), or across x down (4x3)`);
    if (r.cols < 1 || r.rows < 1) return void err(ln, "a repeat makes at least one copy");
    const total = r.cols * r.rows;
    if (total > REPEAT_MAX) return void err(ln, `this repeat would make ${total} copies, and one line makes at most ${REPEAT_MAX}: make fewer, or write a second line`);
    const gapOf = (v: string | undefined): void => {
      const m = /^(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?$/.exec(v ?? "");
      if (!m) return void err(ln, "gap expects a number, or across,down like gap 20,30");
      r.gapX = Number(m[1]);
      r.gapY = Number(m[2] ?? m[1]);
    };
    for (; i < rest.length; i++) {
      const t = rest[i] as Token;
      if (t.t === "w" && t.v === "at") {
        const p = num(rest[++i]?.v, /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
        if (p) [r.x, r.y] = p;
        else err(ln, "at expects X,Y, like at 0,0");
      } else if (t.t === "w" && t.v === "gap") gapOf(rest[++i]?.v);
      else if (t.t === "kv" && t.k === "gap") gapOf(t.v);
      else if (t.t === "w" && t.v === "joined") {
        // `joined all`: through the grid in number order, each row's end to the next row's start.
        const all = rest[i + 1];
        if (all?.t === "w" && all.v === "all") {
          r.joined = "all";
          i++;
        } else r.joined = "rows";
      }
      else if (t.t === "kv" && t.k === "join") r.joins.push(t.v);
      else if (t.t === "w" && (t.v === "across" || t.v === "down")) err(ln, grid ? `${nT.v} says across and down already: across or down goes with one number, like 5 across` : `across or down is written once, after the number`);
      else if (t.t === "kv") r.values[t.k] = t.v;
      else err(ln, `unexpected "${t.v}" on a repeat line: it can say at X,Y, gap 20 (or gap 20,30), name=value, joined, or join="{this} -> {next}"`);
    }
    (d.repeats ??= []).push(r);
    const made = copiesOf(r);
    const inside = open[open.length - 1];
    for (const c of made) {
      if (!claim(c.id, ln)) continue;
      // Each starts where the line says; the rules below move it to its place in the row.
      const u: FlowUse = { block: r.block, id: c.id, x: r.x, y: r.y, values: { ...r.values }, line: ln, rep: { prefix: r.prefix, i: c.i, row: c.row, col: c.col } };
      if (inside) u.parent = inside.id;
      d.uses.push(u);
    }
    // Each row a row, and the first of each row a column, `gap` apart: a grid whatever the copies' sizes.
    // Joined copies keep room for their arrows between them: at least 40 apart, whatever the gap says.
    const room = r.joined || r.joins.length ? 40 : 0;
    for (let row = 1; row <= r.rows && r.cols > 1; row++) {
      d.keeps.push({ rule: "in-a-row", ids: made.filter((c) => c.row === row).map((c) => c.id), gap: Math.max(r.gapX, room), line: ln, made: true });
    }
    if (r.rows > 1) d.keeps.push({ rule: "in-a-column", ids: made.filter((c) => c.col === 1).map((c) => c.id), gap: Math.max(r.gapY, room), line: ln, made: true });
    // Links: `joined` from each to the next (along its row; down a column); `joined all` also from
    // the end of each row to the start of the next, out of its bottom and into the top of the
    // other, so the line runs back between the rows, not along them.
    for (const c of r.joined ? made : []) {
      const next = r.cols > 1 ? copyAt(r, c.row, c.col + 1) : copyAt(r, c.row + 1, c.col);
      if (next) link(tokenize(`${c.id} -> ${next}`), ln);
      else if (r.joined === "all" && r.cols > 1 && c.row < r.rows) link(tokenize(`${c.id}.s -> ${copyAt(r, c.row + 1, 1)}.n`), ln);
    }
    // Each `join=`: `{next}` in the row, `{below}` under it, `{after}` by number.
    for (const tpl of r.joins) {
      for (const c of made) {
        const next = r.cols > 1 ? copyAt(r, c.row, c.col + 1) : copyAt(r, c.row + 1, c.col);
        const after = c.i < made.length ? `${r.prefix}${c.i + 1}` : null;
        const near: Record<string, string | null> = { this: c.id, next, after, below: copyAt(r, c.row + 1, c.col), i: String(c.i), row: String(c.row), col: String(c.col) };
        // A copy at the end of its row has no next (and the last none after it): no link from it.
        if ([...tpl.matchAll(/\{\s*(next|below|after)\s*\}/g)].some((m) => !near[m[1] as string])) continue;
        const text = fillValue(tpl.replace(/^\s*link\s+/, ""), (name) => near[name.toLowerCase()] ?? undefined, (m) => once(ln, `in join=: ${m}`));
        let toks: Token[];
        try {
          toks = tokenize(text);
        } catch (e) {
          once(ln, `in join=: ${(e as Error).message}`);
          break;
        }
        if (!toks.some((t) => t.t === "w" && Object.hasOwn(LINK_TOKENS, t.v))) {
          once(ln, `join= is a link, like join="{this} -> {next}": "${tpl}" has no arrow`);
          break;
        }
        link(toks, ln);
      }
    }
  }

  function view(rest: Token[], ln: number): void {
    const name = rest[0];
    if (name?.t !== "w" || !ID.test(name.v)) return void err(ln, 'a view needs a name: view checkout "Checkout" at 0,0 size 400x300');
    if (d.views.some((v) => v.name === name.v)) return void err(ln, `there is already a view called "${name.v}"`);
    const v: FlowView = { name: name.v, title: "", x: NaN, y: NaN, w: NaN, h: NaN, line: ln };
    for (let i = 1; i < rest.length; i++) {
      const t = rest[i];
      if (!t) break;
      if (t.t === "s") v.title = t.v;
      else if (t.t === "w" && t.v === "at") {
        const p = num(rest[++i]?.v, /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
        if (p) [v.x, v.y] = p;
        else err(ln, "at expects X,Y, like at 120,40");
      } else if (t.t === "w" && t.v === "size") {
        const p = num(rest[++i]?.v, /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
        if (p) [v.w, v.h] = [Math.max(20, p[0]), Math.max(20, p[1])];
        else err(ln, "size expects WxH, like size 400x300");
      } else if (t.t === "kv" && t.k === "step" && /^\d+$/.test(t.v)) v.step = Number(t.v);
      else if (t.t === "kv" && t.k === "start" && ID.test(t.v)) v.start = t.v;
      else if (t.t === "kv" && t.k === "state" && ID.test(t.v)) v.state = t.v;
      else err(ln, `unexpected "${t.t === "kv" ? `${t.k}=${t.v}` : t.v}" in a view`);
    }
    if (Number.isNaN(v.x) || Number.isNaN(v.w)) return void err(ln, `view "${v.name}" needs at X,Y and size WxH`);
    d.views.push(v);
  }

  function from(rest: Token[], ln: number): void {
    // `from orders.flow`, `from orders.flow view checkout`, `from orders view checkout`.
    const what = rest[0];
    if (what?.t !== "w") return void err(ln, "from names a diagram: from orders.flow view checkout");
    const src: FlowSource = { line: ln };
    if (/\.flow$/i.test(what.v) || what.v.includes("/")) src.file = what.v;
    else if (ID.test(what.v)) src.name = what.v;
    else return void err(ln, `"${what.v}" is not a diagram: name a .flow file or a diagram on this page`);
    if (rest[1]?.t === "w" && rest[1].v === "view") {
      const v = rest[2];
      if (v?.t === "w" && ID.test(v.v)) src.view = v.v;
      else return void err(ln, "view needs a name: from orders.flow view checkout");
      if (rest.length > 3) err(ln, "nothing may follow the view's name");
    } else if (rest.length > 1) err(ln, "from reads: from orders.flow view checkout");
    d.source = src;
  }

  function setting(k: string, v: string, ln: number): void {
    if (k === "direction" || k === "dir") {
      const u = v.toUpperCase().replace("TD", "TB");
      if (u === "TB" || u === "LR" || u === "BT" || u === "RL") {
        d.direction = u;
        directionSet = true;
      } else err(ln, "direction is TB, LR, BT or RL");
    } else if (k === "route") {
      if (v === "ortho" || v === "straight" || v === "curved") d.route = v;
      else err(ln, "route is ortho, straight or curved");
    } else if (k === "hops") d.hops = !/^(off|no|false|0)$/i.test(v);
    else if (k === "colors" || k === "colours") {
      if (v === "plain" || v === "kind") d.colors = v;
      else err(ln, "colors is kind or plain");
    } else if (k === "moving" || k === "animated") {
      const sp = speedOf(v);
      if (sp === "off") delete d.moving;
      else if (sp) d.moving = sp;
      else err(ln, "moving is on, slow, fast or off");
    } else if (k === "start") {
      if (ID.test(v)) {
        d.start = v;
        startLine = ln;
      } else err(ln, 'start names the state to begin in, like set start=idle');
    } else if (k === "hidden") d.hidden = !/^(off|no|false|0)$/i.test(v);
    else if (k === "path") {
      if (ID.test(v)) {
        d.path = v;
        pathLine = ln;
      } else err(ln, "path names a path to show, like set path=incoming");
    } else if (k === "state") {
      if (ID.test(v)) {
        d.state = v;
        stateLine = ln;
      } else err(ln, "state names a state, like set state=night");
    } else if (k === "keep") {
      // The name of a data block (```data panel), whose rows hold what the reader clicked.
      if (ID.test(v)) {
        d.keep = v;
        d.keepLine = ln;
      } else err(ln, "keep names a data block of this document, like set keep=panel");
    } else if (k === "open") {
      // The view to open on. Checked against the views once every line is read.
      if (ID.test(v)) {
        d.open = v;
        openLine = ln;
      } else err(ln, "open names a view of this diagram, like set open=front");
    } else if (k === "data" || k === "records") {
      // The records (a data block, `places.csv`, `shop.sqlite/tasks`) whose state the steps show.
      if (v.trim()) d.data = v.trim();
      else err(ln, "data names the records the steps stand for, like set data=tasks");
    } else if (k === "lane" || k === "lanes") {
      // A column of those records: each step that stands for one goes in the lane of its value (D251).
      if (v.trim()) {
        d.laneColumn = v.trim();
        laneLine = ln;
      } else err(ln, "lane names a column of the records to sort the steps by, like set data=tasks lane=status");
    } else if (k === "track") {
      // Records whose column follows this flow (D234): its steps are the values, its links the moves.
      if (v.trim()) d.track = v.trim();
      else err(ln, "track names the records whose column follows this flow, like set track=orders column=status");
    } else if (k === "column") {
      if (v.trim()) d.trackColumn = v.trim();
      else err(ln, "column names the column that follows this flow, like column=status");
    }
    else err(ln, `unknown setting "${k}"`);
  }

  /**
   * `keep a b c in-a-row gap=40`, `keep a left-of b`: names, then the rule (or a rule between
   * two names). The names are checked once everything is read (checkKeeps).
   */
  function keepLine(rest: Token[], ln: number): void {
    const words: string[] = [];
    let gap: number | undefined;
    for (const t of rest) {
      if (t.t === "kv" && t.k === "gap" && /^\d+(\.\d+)?$/.test(t.v)) gap = Number(t.v);
      else if (t.t === "kv") return void err(ln, `unexpected "${t.k}=${t.v}" on a keep line: only gap=40 goes there`);
      else if (t.t === "s") return void err(ln, `unexpected "${t.v}" in quotes on a keep line: write the names of boxes and groups`);
      else words.push(t.v);
    }
    const ruleOf = (w: string): { rule: KeepRule; as?: keyof typeof KEEP_ALIASES } | undefined => {
      const v = w.toLowerCase().replace(/^centered-on$/, "centred-on");
      if (Object.hasOwn(KEEP_ALIASES, v)) return { rule: KEEP_ALIASES[v as keyof typeof KEEP_ALIASES], as: v as keyof typeof KEEP_ALIASES };
      return (KEEP_RULES as readonly string[]).includes(v) ? { rule: v as KeepRule } : undefined;
    };
    const at = words.findIndex((w) => ruleOf(w));
    const got = at >= 0 ? ruleOf(words[at] ?? "") : undefined;
    if (!got) {
      const last = words[words.length - 1];
      return void err(ln, `${words.length > 1 && last ? `"${last}" is not a keep rule: ` : ""}a keep line ends in in-a-row, in-a-column, same-size, same-width or same-height, or says a left-of b, a right-of b, a above b, a below b, a centred-on b or a inside g`);
    }
    const { rule, as } = got;
    const word = as ?? rule;
    const pair = rule === "left-of" || rule === "above" || rule === "centred-on" || rule === "inside";
    if (pair && (at !== 1 || words.length !== 3)) return void err(ln, `write it with one name each side: keep a ${word} ${rule === "inside" ? "g" : "b"}`);
    if (!pair && (at !== words.length - 1 || words.length < 3)) return void err(ln, `write two or more names, then the rule: keep a b ${rule}`);
    if (gap !== undefined && (rule === "same-size" || rule === "same-width" || rule === "same-height" || rule === "centred-on" || rule === "inside")) return void err(ln, `gap= goes with in-a-row, in-a-column, left-of, right-of, beside, above and below, not ${word}`);
    const ids = words.filter((_, i) => i !== at);
    // Written the other way round (`b below a`, `a inside g`): the one that stays comes first.
    if (as === "right-of" || as === "below" || rule === "inside") ids.reverse();
    d.keeps.push({ rule, ids, ...(as ? { as } : {}), ...(gap !== undefined ? { gap } : {}), line: ln });
  }

  function claim(id: string, ln: number): boolean {
    if (!ID.test(id)) {
      err(ln, `"${id}" is not a name: use letters, digits, - and _`);
      return false;
    }
    if (ids.has(id)) {
      err(ln, `"${id}" is already used`);
      return false;
    }
    ids.add(id);
    return true;
  }

  function node(rest: Token[], ln: number, indent: number): void {
    const idT = rest[0];
    if (idT?.t !== "w") return void err(ln, 'node needs a name: node api "API"');
    if (!claim(idT.v, ln)) return;
    const n: FlowNode = { id: idT.v, text: idT.v, shape: "rect", rows: [], line: ln };
    const inside = open[open.length - 1];
    if (inside) n.parent = inside.id;
    let gotText = false;
    // `motion=none` on the node: its type's motion is left off, wherever on the line it is said.
    let stilled = rest.some((t) => t.t === "kv" && t.k === "motion" && motionOf(t.v) === "none");
    for (let i = 1; i < rest.length; i++) {
      const t = rest[i];
      if (!t) break;
      if (t.t === "s") {
        if (gotText) err(ln, "a node has one text; use \\n for a new line");
        n.text = t.v;
        gotText = true;
      } else if (t.t === "kv") {
        if (t.k === "shape" && shapeOf(t.v)) {
          n.shape = shapeOf(t.v) ?? n.shape;
          n.kind = t.v.toLowerCase();
        }
        else if (t.k === "color" && colorOf(t.v)) n.color = colorOf(t.v);
        else if (t.k === "motion" && motionOf(t.v)) {
          const m = motionOf(t.v);
          if (m === "none") {
            stilled = true;
            delete n.motion;
          } else if (m) n.motion = m;
        } else if (t.k === "motion") err(ln, `motion is ${MOTIONS.join(", ")} or none`);
        else if (t.k === "record" && t.v.trim()) n.record = t.v.trim();
        else if (t.k === "do" && /^[a-z0-9][a-z0-9-]*$/.test(t.v.trim())) n.does = t.v.trim();
        else if (t.k === "do") err(ln, `do= names an action: small letters, digits and -, like do=send-invoice`);
        else if (t.k === "wait" && WAIT.test(t.v.trim())) n.wait = t.v.trim();
        else if (t.k === "wait") err(ln, `wait= is answer (a person picks the way on), a time (30m, 4h, 3d, 2w), a day (2026-12-01) or a column of the record (wait=due)`);
        else err(ln, `unexpected "${t.k}=${t.v}"`);
      } else if (t.v === "at") {
        const p = num(rest[++i]?.v, /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
        if (p) [n.x, n.y] = p;
        else err(ln, "at expects X,Y, like at 120,40");
      } else if (t.v === "size") {
        const p = num(rest[++i]?.v, /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
        if (p) [n.w, n.h] = [Math.max(8, p[0]), Math.max(8, p[1])];
        else err(ln, "size expects WxH, like size 160x60");
      } else if (t.v === "in") {
        const g = rest[++i];
        if (g?.t === "w") n.parent = g.v;
        else err(ln, "in expects a group name");
      } else if (t.v.startsWith(":") && t.v.length > 1) {
        const name = t.v.slice(1);
        const ty = types.get(name);
        if (ty) {
          if (ty.shape) n.shape = ty.shape;
          n.kind = ty.kind ?? ty.shape ?? name.toLowerCase();
          if (ty.color && !n.color) n.color = ty.color;
          if (ty.draw) n.draw = ty.draw;
          if (ty.icon) n.icon = ty.icon;
          // A drawn shape or an icon has its text under it, unless the type says inside.
          if (ty.draw || ty.icon) n.labelBelow = ty.labelBelow ?? true;
          else if (ty.labelBelow) n.labelBelow = true;
          if (ty.w !== undefined && n.w === undefined) [n.w, n.h] = [ty.w, ty.h];
          // Its text is under it, so its box is the drawing's alone: a size of its own, not the text's.
          else if ((ty.draw || ty.icon) && (ty.labelBelow ?? true) && n.w === undefined) [n.w, n.h] = [64, 56];
          if (ty.motion && ty.motion !== "none" && !n.motion && !stilled) n.motion = ty.motion;
        } else if (shapeOf(name)) {
          n.shape = shapeOf(name) ?? n.shape;
          n.kind = name.toLowerCase();
        }
        else err(ln, `unknown shape or type "${name}"`);
      } else err(ln, `unexpected "${t.v}"`);
    }
    d.nodes.push(n);
    if (!gotText) unlabelled.add(n);
    if (n.shape === "table") table = { node: n, indent };
  }

  function group(rest: Token[], ln: number, lane: boolean): void {
    const kind = lane ? "lane" : "group";
    const idT = rest[0];
    if (idT?.t !== "w" || idT.v === "{") return void err(ln, `${kind} needs a name: ${kind} backend "Backend" { api db }`);
    if (!claim(idT.v, ln)) return;
    const g: FlowGroup = { id: idT.v, text: "", lane, line: ln };
    const inside = open[open.length - 1];
    if (inside) g.parent = inside.id;
    let i = 1;
    for (; i < rest.length; i++) {
      const t = rest[i];
      if (!t || (t.t === "w" && t.v === "{")) break;
      if (t.t === "s") g.text = t.v;
      else if (t.t === "kv" && t.k === "color" && colorOf(t.v)) g.color = colorOf(t.v);
      else if (t.t === "w" && t.v === "in" && rest[i + 1]?.t === "w") g.parent = (rest[++i] as { v: string }).v;
      else err(ln, `unexpected "${t.t === "kv" ? `${t.k}=${t.v}` : t.v}"`);
    }
    d.groups.push(g);
    if (rest[i]?.v !== "{") return;
    const close = rest.findIndex((t, k) => k > i && t.t === "w" && t.v === "}");
    for (const t of rest.slice(i + 1, close < 0 ? undefined : close)) {
      if (t.t === "w" && ID.test(t.v)) members.push({ group: g.id, id: t.v, line: ln });
      else err(ln, `a group lists names, not "${t.v}"`);
    }
    if (close < 0) open.push(g);
    else if (close < rest.length - 1) err(ln, "nothing may follow the closing }");
  }

  function link(rest: Token[], ln: number): void {
    let i = 0;
    let id = "";
    const r0 = rest[0];
    if (r0?.t === "w" && r0.v.endsWith(":") && r0.v.length > 1) {
      id = r0.v.slice(0, -1);
      i = 1;
    }
    const kindOf = (t: Token | undefined) => (t?.t === "w" && Object.hasOwn(LINK_TOKENS, t.v) ? { tok: t.v, k: LINK_TOKENS[t.v] as [ArrowKind, ArrowKind, boolean] } : undefined);
    const a = rest[i];
    const b = rest[i + 2];
    if (a?.t !== "w" || b?.t !== "w" || !kindOf(rest[i + 1])) return void err(ln, "a link reads: link from -> to, with ->, <-, <->, -- or =>");
    // A chain, `a -> b -> c`, is a link for each step; what follows the last name applies to each.
    const made: FlowLink[] = [];
    let j = i;
    for (;;) {
      const p = rest[j];
      const kind = kindOf(rest[j + 1]);
      const q = rest[j + 2];
      if (p?.t !== "w" || q?.t !== "w" || !kind) break;
      // `a.e` is a side of `a`; `p1.motor` is a part of placement `p1` (checked at the end).
      const [from, fromPort] = endOf(p.v);
      const [to, toPort] = endOf(q.v);
      const n = made.length;
      const L: FlowLink = {
        id: id && n === 0 ? id : id ? `${id}-${n + 1}` : `l${d.links.length + n + 1}`,
        from: from ?? "", to: to ?? "", start: kind.k[0], end: kind.k[1], heavy: kind.k[2], text: "", dash: "solid", back: kind.tok === "<-", wire: false, line: ln,
      };
      if (fromPort) L.fromPort = fromPort;
      if (toPort) L.toPort = toPort;
      made.push(L);
      j += 2;
    }
    for (const t of rest.slice(j + 1)) {
      // Each option is checked once, then applies to every link of the chain.
      let apply: ((L: FlowLink) => void) | null = null;
      if (t.t === "s") apply = (L) => (L.text = t.v);
      else if (t.t === "w") {
        if (MOVING_WORDS.has(t.v.toLowerCase())) apply = (L) => (L.moving = "on");
        else err(ln, `unexpected "${t.v}"; put a link's text in quotes, or write moving to make it move`);
      } else if (t.k === "route" && (t.v === "ortho" || t.v === "straight" || t.v === "curved")) apply = (L) => (L.route = t.v as Route);
      else if (t.k === "dash" && (t.v === "solid" || t.v === "dashed" || t.v === "dotted")) apply = (L) => (L.dash = t.v as FlowLink["dash"]);
      else if (t.k === "color" && colorOf(t.v)) apply = (L) => (L.color = colorOf(t.v));
      else if (t.k === "moving" || t.k === "animated") {
        const sp = speedOf(t.v);
        if (sp) apply = (L) => (L.moving = sp);
        else err(ln, "moving is on, slow, fast or off");
      } else if (t.k === "if" && t.v.trim()) {
        const test = t.v.trim();
        apply = (L) => (L.test = test);
      } else if ((t.k === "start" || t.k === "end") && (ARROWS as readonly string[]).includes(t.v)) {
        const k = t.k;
        apply = (L) => {
          L[k] = t.v as ArrowKind;
          headsGiven.add(L);
        };
      } else err(ln, `unexpected "${t.k}=${t.v}"`);
      if (apply) made.forEach(apply);
    }
    d.links.push(...made);
  }

  function step(rest: Token[], ln: number): void {
    const st: FlowStep = { text: "", names: [], line: ln };
    for (const t of rest) {
      if (t.t === "s") {
        if (st.text) err(ln, "a step has one caption");
        st.text = t.v;
      } else if (t.t === "kv" && t.k === "state" && ID.test(t.v)) st.state = t.v;
      else if (t.t === "kv" && t.k === "path" && ID.test(t.v)) st.path = t.v;
      else if (t.t === "kv") err(ln, `unexpected "${t.k}=${t.v}" in a step`);
      else {
        // `"Caption": a b`, `a, b` and `a b` all name the same things.
        for (const part of t.v.split(/[,:]/)) {
          if (!part) continue;
          if (ID.test(part)) st.names.push(part);
          else err(ln, `"${part}" is not a name: use letters, digits, - and _`);
        }
      }
    }
    if (!st.text && st.names.length === 0 && !st.state && !st.path) return void err(ln, 'a step names what it shows: step "The browser asks": web api');
    d.steps.push(st);
  }

  /** `path NAME "Title": a b c color=green speed=slow`. */
  function pathLineOf(rest: Token[], ln: number): void {
    const name = rest[0];
    if (name?.t !== "w" || !ID.test(name.v.replace(/:$/, ""))) return void err(ln, 'a path needs a name: path incoming "For this machine": door hall kitchen');
    const p: FlowPath = { name: name.v.replace(/:$/, ""), title: "", stops: [], line: ln };
    for (const t of rest.slice(1)) {
      if (t.t === "s") p.title = t.v;
      else if (t.t === "kv" && (t.k === "color" || t.k === "colour")) {
        const c = colorOf(t.v);
        if (c) p.color = c;
        else err(ln, `"${t.v}" is not a colour here: use ${TONES.join(", ")}, or a hex colour such as #4f7cff`);
      } else if (t.t === "kv" && t.k === "speed") {
        const sp = speedOf(t.v);
        if (sp && sp !== "off") p.speed = sp;
        else err(ln, "speed is slow, on or fast");
      } else if (t.t === "kv") err(ln, `unexpected "${t.k}=${t.v}" in a path: it can say color= and speed=`);
      else {
        // `a b c`, `a, b, c` and `a -> b -> c` all name the same way.
        for (const part of t.v.split(/[,:]|->/)) {
          if (!part) continue;
          if (ID.test(part)) p.stops.push(part);
          else err(ln, `"${part}" is not a name: use letters, digits, - and _`);
        }
      }
    }
    if (p.stops.length < 2) return void err(ln, `path ${p.name} names the boxes it passes, at least two: path ${p.name}: door hall kitchen`);
    if (d.paths.some((x) => x.name === p.name)) return void err(ln, `there is a path called "${p.name}" already`);
    d.paths.push(p);
  }

  /** `move "accepted": filter_in proc speed=fast`: the event, then the boxes from stop to stop. */
  function moveLine(rest: Token[], ln: number): void {
    const m: FlowMove = { text: "", stops: [], line: ln };
    for (const t of rest) {
      if (t.t === "s") {
        if (m.text) err(ln, "a move has one event, in quotes");
        m.text = t.v.replace(/\s*\n\s*/g, " ");
      } else if (t.t === "kv" && t.k === "speed") {
        const sp = speedOf(t.v);
        if (sp && sp !== "off") m.speed = sp;
        else err(ln, "speed is slow, on or fast");
      } else if (t.t === "kv") err(ln, `unexpected "${t.k}=${t.v}" in a move: it can say speed=`);
      else {
        for (const part of t.v.split(/[,:]|->/)) {
          if (!part) continue;
          if (ID.test(part)) m.stops.push(part);
          else err(ln, `"${part}" is not a name: use letters, digits, - and _`);
        }
      }
    }
    if (m.stops.length < 2) return void err(ln, 'a move names its event and the boxes from one stop to the next, at least two: move "accepted": filter proc');
    (d.moves ??= []).push(m);
  }

  for (const g of open) err(g.line, `group "${g.id}" is not closed with }`);
  if (capture) err((capture as { block: FlowBlock }).block.line, `block "${(capture as { block: FlowBlock }).block.name}" is not closed with }`);
  expandUses();
  // Names are checked at the end, so a link or a group may mention a node written below it.
  const nodeIds = new Set(d.nodes.map((n) => n.id));
  const groupIds = new Set(d.groups.map((g) => g.id));
  for (const m of members) {
    const n = d.nodes.find((x) => x.id === m.id);
    const g = d.groups.find((x) => x.id === m.id);
    if (n) n.parent = m.group;
    else if (g && g.id !== m.group) g.parent = m.group;
    else err(m.line, `no node called "${m.id}"`);
  }
  // `keep a inside g` (D256): a is in group g, wherever it is written, so the group is drawn
  // round it and takes it along. A thing in another group already stays there, with a problem.
  for (const k of d.keeps) {
    if (k.rule !== "inside") continue;
    const [g, id] = k.ids as [string, string];
    const box = d.groups.find((x) => x.id === g);
    const thing = d.nodes.find((x) => x.id === id && !x.inside) ?? d.groups.find((x) => x.id === id && !x.inside);
    if (!box) err(k.line, `keep … inside ${g}: there is no group or placement called "${g}"`);
    else if (!thing) err(k.line, `keep ${id} inside ${g}: there is no box, group or placement called "${id}" here`);
    else if (thing.parent && thing.parent !== g) err(k.line, `"${id}" is in group "${thing.parent}" already, so it cannot be kept inside "${g}" too`);
    else if (thing.id === g) err(k.line, `"${g}" cannot be inside itself`);
    else thing.parent = g;
  }
  d.keeps = d.keeps.filter((k) => k.rule !== "inside" || d.groups.some((x) => x.id === k.ids[0]));
  for (const x of [...d.nodes, ...d.groups]) {
    if (x.parent && !groupIds.has(x.parent)) {
      err(x.line, `no group called "${x.parent}"`);
      delete x.parent;
    }
  }
  for (const g of d.groups) {
    // A group may not sit inside itself, however far round.
    const seen = new Set<string>([g.id]);
    for (let p = g.parent; p; p = d.groups.find((x) => x.id === p)?.parent) {
      if (seen.has(p)) {
        err(g.line, `group "${g.id}" is inside itself`);
        delete g.parent;
        break;
      }
      seen.add(p);
    }
  }
  for (const L of d.links) {
    for (const end of [L.from, L.to]) {
      if (nodeIds.has(end) || groupIds.has(end)) continue;
      // `a.x` where `a` exists: a side that is not one.
      const dot = end.lastIndexOf(".");
      const base = dot > 0 ? end.slice(0, dot) : "";
      if (base && (nodeIds.has(base) || groupIds.has(base)) && !d.groups.find((g) => g.id === base)?.use) err(L.line, `"${end.slice(dot + 1)}" is not a side: use n, e, s, w, or a table row like e2`);
      else err(L.line, `no node called "${end}"`);
    }
  }
  d.links = d.links.filter((L) => (nodeIds.has(L.from) || groupIds.has(L.from)) && (nodeIds.has(L.to) || groupIds.has(L.to)));
  // A step may name a node, a group or a link written anywhere in the block.
  const linkIds = new Set(d.links.map((L) => L.id));
  for (const st of d.steps) {
    st.names = st.names.filter((name) => {
      if (nodeIds.has(name) || groupIds.has(name) || linkIds.has(name)) return true;
      err(st.line, `no node called "${name}"`);
      return false;
    });
  }
  // States: what they name must exist, and so must the states named elsewhere.
  if (stateCap) err((stateCap as FlowState).line, `state "${(stateCap as FlowState).name}" is not closed with }`);
  for (const st of d.states) {
    st.items = st.items.filter((it) => {
      if (nodeIds.has(it.id) || groupIds.has(it.id)) return true;
      err(it.line, `no node called "${it.id}" for state "${st.name}"`);
      return false;
    });
    // A link line changes the links between its two boxes: those written that way round, else
    // those written the other way.
    if (st.links) st.links = st.links.filter((sl) => {
      const lost = [sl.from, sl.to].find((id) => !nodeIds.has(id) && !groupIds.has(id));
      if (lost) {
        err(sl.line, `no node called "${lost}" for state "${st.name}"`);
        return false;
      }
      const forward = d.links.filter((L) => L.from === sl.from && L.to === sl.to);
      const found = forward.length ? forward : d.links.filter((L) => L.from === sl.to && L.to === sl.from);
      if (!found.length) {
        err(sl.line, `state "${st.name}" changes the link between "${sl.from}" and "${sl.to}", and there is no link between them: write it in the diagram first, like ${sl.from} -> ${sl.to}`);
        return false;
      }
      sl.ids = found.map((L) => L.id);
      return true;
    });
  }
  const stateNames = new Set(d.states.map((s) => s.name));
  const unknownState = (name: string | undefined, line: number): boolean => {
    if (!name || stateNames.has(name)) return false;
    err(line, `there is no state called "${name}"${stateNames.size ? `: the states here are ${[...stateNames].join(", ")}` : ""}`);
    return true;
  };
  if (unknownState(d.state, stateLine)) delete d.state;
  for (const st of d.steps) if (unknownState(st.state, st.line)) delete st.state;
  for (const v of d.views) if (unknownState(v.state, v.line)) delete v.state;
  // A path passes boxes that are there, each joined to the next by a link (either way round).
  d.paths = d.paths.filter((p) => {
    const lost = p.stops.find((id) => !nodeIds.has(id));
    if (lost) {
      err(p.line, `path ${p.name}: no node called "${lost}"`);
      return false;
    }
    for (let i = 0; i + 1 < p.stops.length; i++) {
      const [a, b] = [p.stops[i] as string, p.stops[i + 1] as string];
      if (!d.links.some((L) => (L.from === a && L.to === b) || (L.from === b && L.to === a))) err(p.line, `path ${p.name}: there is no link between "${a}" and "${b}", so the packet jumps there`);
    }
    return true;
  });
  const pathNames = new Set(d.paths.map((p) => p.name));
  const unknownPath = (name: string | undefined, line: number): boolean => {
    if (!name || pathNames.has(name)) return false;
    err(line, `there is no path called "${name}"${pathNames.size ? `: the paths here are ${[...pathNames].join(", ")}` : ""}`);
    return true;
  };
  if (unknownPath(d.path, pathLine)) delete d.path;
  for (const st of d.steps) if (unknownPath(st.path, st.line)) delete st.path;
  for (const v of d.views) {
    if (v.start && !nodeIds.has(v.start)) {
      err(v.line, `no node called "${v.start}"`);
      delete v.start;
    }
    if (v.step !== undefined && (v.step < 1 || v.step > d.steps.length)) {
      err(v.line, d.steps.length ? `there is no step ${v.step}: the steps go from 1 to ${d.steps.length}` : `there is no step ${v.step}: this diagram has no steps`);
      delete v.step;
    }
  }
  if (d.start && !nodeIds.has(d.start)) {
    err(startLine, `no node called "${d.start}"`);
    delete d.start;
  }
  // Moves: boxes that are there, each joined to the next by a link (as a path's are), and a
  // start to drive from that one of them leaves.
  if (d.moves) {
    d.moves = d.moves.filter((m) => {
      const lost = m.stops.find((id) => !nodeIds.has(id));
      if (lost) {
        err(m.line, `move "${m.text}": no node called "${lost}"${groupIds.has(lost) ? ": a move goes from box to box, not to a group" : ""}`);
        return false;
      }
      for (let i = 0; i + 1 < m.stops.length; i++) {
        const [a, b] = [m.stops[i] as string, m.stops[i + 1] as string];
        if (!d.links.some((L) => (L.from === a && L.to === b) || (L.from === b && L.to === a))) err(m.line, `move "${m.text}": there is no link between "${a}" and "${b}", so the packet jumps there`);
      }
      return true;
    });
    const first = d.moves[0];
    if (first && !d.start && !startLine) {
      err(first.line, `move lines make a machine the reader drives over the drawing: say where the packet starts, like set start=${first.stops[0]}`);
      d.start = first.stops[0];
    } else if (first && d.start && !d.moves.some((m) => m.stops[0] === d.start)) {
      err(startLine, `the packet starts at "${d.start}", and no move leaves it: begin a move line there, like move "go": ${d.start} …`);
    }
  }
  if (d.open && !d.source && !d.views.some((v) => v.name === d.open)) {
    const names = d.views.map((v) => v.name);
    err(openLine, `no view called "${d.open}"${names.length ? `: the views are ${names.join(", ")}` : ": add one with a line like view front at 0,0 size 300x200"}`);
    delete d.open;
  }
  // Lanes come from a column of the records, so there must be records (D251). Whether the
  // column is there is known only once the records are on the page (flow-records.ts says so).
  if (d.laneColumn && !d.data) {
    err(laneLine, `lane=${d.laneColumn} sorts the steps by a column of their records, and this diagram names none: write it with data=, like set data=tasks lane=${d.laneColumn}`);
    delete d.laneColumn;
  }
  // Circuit parts: a part shows its own label only when it is given one, and the links
  // between two parts are wires, square-cornered and without heads unless asked for.
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  for (const n of d.nodes) if (isPart(n.shape) && unlabelled.has(n)) n.text = "";
  for (const L of d.links) {
    const a = byId.get(L.from);
    const b = byId.get(L.to);
    if (!a || !b || !isPart(a.shape) || !isPart(b.shape)) continue;
    L.wire = true;
    L.route ??= "ortho";
    if (!headsGiven.has(L)) [L.start, L.end] = ["none", "none"];
  }
  // A drawing made only of parts reads left to right, like a schematic.
  if (!directionSet && d.nodes.length > 0 && d.nodes.every((n) => isPart(n.shape))) d.direction = "LR";
  // A repeat whose block is missing has said so on its line: its own rules have nothing to keep.
  d.keeps = d.keeps.filter((k) => !k.made || k.ids.every((id) => groupIds.has(id)));
  d.keeps = checkKeeps(d, err);
  errors.sort((a, b) => a.line - b.line);
  return { diagram: d, errors };
}
