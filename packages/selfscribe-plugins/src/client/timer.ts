/**
 * `timer` (fences `timer` and `pomodoro`, v1.5): countdowns written as text. Each line is a phase, a name and a
 * duration in either order (`Focus 25m`, `10m Tea`, `Stretch 1:30`); `repeat N` repeats the
 * phases above it N times, and lines after it (or starting with `then`) come once at the end.
 * `# Title` names it and `sound off` keeps it quiet. An empty block is 25 minutes of
 * focus and 5 of rest four times, then a long break. Nothing is written back.
 */

import type { ClientPlugin } from "selfscribe/client";
import { errorCard, h, prepare, sourceOf } from "./dom.js";

export interface Phase {
  name: string;
  seconds: number;
}

export interface TimerPlan {
  title: string;
  phases: Phase[];
  /** How many times the cycle runs (the phases before `repeat`). */
  rounds: number;
  sound: boolean;
}

const POMODORO = "Focus 25m\nBreak 5m\nrepeat 4\nthen Long break 15m";

const UNIT: Record<string, number> = { h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, m: 60, min: 60, mins: 60, minute: 60, minutes: 60, s: 1, sec: 1, secs: 1, second: 1, seconds: 1 };

/** Seconds of a duration: `25m`, `1h30m`, `90s`, `2.5 min`, `1:30`, `1:02:03`; else null. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  const clock = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(t);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    return c === null ? a * 60 + b : a * 3600 + b * 60 + c;
  }
  const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g;
  let total = 0;
  let used = "";
  for (let m = re.exec(t); m; m = re.exec(t)) {
    total += Number(m[1]) * (UNIT[m[2] ?? ""] ?? 0);
    used += m[0];
  }
  if (!used || t.replace(/\s+/g, "") !== used.replace(/\s+/g, "")) return null;
  return Math.round(total);
}

/** A phase line: its name and duration in either order. */
function phaseOf(line: string): Phase | null {
  const words = line.split(/\s+/);
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    const tail = parseDuration(words.slice(-n).join(" "));
    if (tail !== null && tail > 0) return { name: words.slice(0, -n).join(" ") || "Timer", seconds: tail };
    const head = parseDuration(words.slice(0, n).join(" "));
    if (head !== null && head > 0) return { name: words.slice(n).join(" ") || "Timer", seconds: head };
  }
  return null;
}

/** The plan of a block's text; `fence` is `pomodoro` or `timer`. */
export function parseTimer(text: string, fence = "timer"): { plan: TimerPlan; problems: string[] } {
  const src = text.trim() === "" && fence === "pomodoro" ? POMODORO : text;
  const plan: TimerPlan = { title: fence === "pomodoro" ? "Pomodoro" : "", phases: [], rounds: 1, sound: true };
  const problems: string[] = [];
  const tail: Phase[] = [];
  let repeated = false;
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("#")) {
      plan.title = line.replace(/^#+\s*/, "");
      continue;
    }
    const sound = /^sound\s+(on|off)$/i.exec(line);
    if (sound) {
      plan.sound = sound[1]?.toLowerCase() === "on";
      continue;
    }
    const rep = /^(?:repeat|rounds?)\s+(\d+)(?:\s*(?:times|x))?$/i.exec(line);
    if (rep) {
      plan.rounds = Math.max(1, Math.min(99, Number(rep[1])));
      repeated = true;
      continue;
    }
    const then = /^then\s+/i.test(line);
    const phase = phaseOf(line.replace(/^then\s+/i, ""));
    if (!phase) {
      problems.push(`“${line}” has no duration (write 25m, 90s, 1h30m or 1:30).`);
      continue;
    }
    if (then || repeated) tail.push(phase);
    else plan.phases.push(phase);
  }
  const cycle = plan.phases;
  plan.phases = [];
  for (let r = 0; r < plan.rounds; r++) {
    // The last round's rest gives way to a long break when there is one.
    const last = r === plan.rounds - 1 && tail.length > 0 && cycle.length > 1;
    plan.phases.push(...(last ? cycle.slice(0, -1) : cycle));
  }
  plan.phases.push(...tail);
  return { plan, problems };
}

/** `mm:ss`, or `h:mm:ss` from an hour. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const two = (n: number): string => String(n).padStart(2, "0");
  return hh ? `${hh}:${two(mm)}:${two(ss)}` : `${two(mm)}:${two(ss)}`;
}

let audio: AudioContext | null = null;

function chime(): void {
  try {
    const Ctx = (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    const now = audio.currentTime;
    [0, 0.22, 0.44].forEach((at, i) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.frequency.value = i === 2 ? 1046 : 784;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(0.18, now + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.2);
      osc.connect(gain).connect(audio!.destination);
      osc.start(now + at);
      osc.stop(now + at + 0.22);
    });
  } catch {
    // No sound: the flash still shows.
  }
}

export function createTimerClient(): ClientPlugin {
  return {
    name: "timer",
    hydrate(element) {
      const doc = prepare(element, "timer");
      const src = sourceOf(element);
      // An empty block (```pomodoro or ```timer) is the classic pomodoro.
      const fence = /^\s*$/.test(src) ? "pomodoro" : "timer";
      const { plan, problems } = parseTimer(src, fence);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      if (plan.phases.length === 0) {
        element.replaceChildren(errorCard(doc, "Timer", problems[0] ?? "Write a name and a duration per line: Focus 25m, Break 5m.", src));
        return;
      }
      let at = 0;
      let left = plan.phases[0]?.seconds ?? 0;
      let running = false;
      let last = 0;
      let tick: ReturnType<typeof setInterval> | null = null;

      const root = h(doc, "div", { class: "selfp-timer-root", tabindex: "0", role: "timer", "aria-label": plan.title || "Timer" });
      const head = h(doc, "div", { class: "selfp-timer-head" });
      const face = h(doc, "div", { class: "selfp-timer-face" });
      const phaseName = h(doc, "div", { class: "selfp-timer-phase" });
      const time = h(doc, "div", { class: "selfp-timer-time", "aria-live": "off" });
      const bar = h(doc, "div", { class: "selfp-timer-bar" });
      const fill = h(doc, "div", { class: "selfp-timer-fill" });
      bar.append(fill);
      face.append(phaseName, time, bar);
      const steps = h(doc, "ol", { class: "selfp-timer-steps", "aria-label": "Phases" });
      const controls = h(doc, "div", { class: "selfp-timer-bar-buttons" });
      const start = h(doc, "button", { type: "button", class: "selfp-btn selfp-timer-start" }, "Start");
      const skip = h(doc, "button", { type: "button", class: "selfp-btn" }, "Skip");
      const reset = h(doc, "button", { type: "button", class: "selfp-btn" }, "Reset");
      controls.append(reset, skip, start);
      const status = h(doc, "div", { class: "selfp-sr-only", "aria-live": "polite" });

      const stop = (): void => {
        running = false;
        if (tick !== null) clearInterval(tick);
        tick = null;
      };
      const draw = (): void => {
        const p = plan.phases[at];
        const done = p === undefined;
        head.replaceChildren(h(doc, "span", { class: "selfp-timer-title" }, plan.title || "Timer"), h(doc, "span", { class: "selfp-timer-count" }, done ? "Done" : `${at + 1} of ${plan.phases.length}`));
        phaseName.textContent = done ? "All done" : (p?.name ?? "");
        time.textContent = clock(done ? 0 : left);
        fill.style.width = `${done ? 100 : Math.min(100, 100 - (left / (p?.seconds || 1)) * 100)}%`;
        start.textContent = running ? "Pause" : done ? "Again" : left < (p?.seconds ?? 0) ? "Resume" : "Start";
        skip.toggleAttribute("disabled", done);
        root.classList.toggle("is-running", running);
        root.classList.toggle("is-done", done);
        steps.replaceChildren(
          ...plan.phases.map((ph, i) => h(doc, "li", { class: `selfp-timer-step${i === at ? " is-now" : i < at ? " is-past" : ""}`, title: `${ph.name} ${clock(ph.seconds)}` }, `${ph.name} ${clock(ph.seconds)}`)),
        );
      };
      const advance = (sound: boolean): void => {
        at++;
        const p = plan.phases[at];
        if (sound && plan.sound) chime();
        root.classList.remove("is-flash");
        void root.offsetWidth;
        root.classList.add("is-flash");
        if (!p) {
          stop();
          status.textContent = `${plan.title || "Timer"} done.`;
        } else {
          left = p.seconds;
          status.textContent = `${p.name}: ${clock(p.seconds)}.`;
        }
        draw();
      };
      const run = (): void => {
        if (!element.isConnected) return stop();
        const now = Date.now();
        left -= (now - last) / 1000;
        last = now;
        while (left <= 0 && plan.phases[at]) {
          const over = -left;
          advance(true);
          if (plan.phases[at]) left -= over;
        }
        draw();
      };
      const toggle = (): void => {
        if (plan.phases[at] === undefined) {
          at = 0;
          left = plan.phases[0]?.seconds ?? 0;
        }
        if (running) stop();
        else {
          running = true;
          last = Date.now();
          tick = setInterval(run, 250);
        }
        draw();
      };
      start.addEventListener("click", toggle);
      skip.addEventListener("click", () => advance(false));
      reset.addEventListener("click", () => {
        stop();
        at = 0;
        left = plan.phases[0]?.seconds ?? 0;
        draw();
      });
      root.addEventListener("keydown", (e) => {
        const k = e as KeyboardEvent;
        if (k.target !== root) return;
        if (k.key === " " || k.key === "Enter") toggle();
        else return;
        k.preventDefault();
      });
      root.append(head, face, controls, steps, status);
      if (problems.length) root.append(h(doc, "p", { class: "selfp-timer-note" }, problems.join(" ")));
      draw();
      element.replaceChildren(root);
    },
  };
}
