// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { clock, createTimerClient, parseDuration, parseTimer } from "../src/client/timer.js";
import { headingOffset } from "../src/client/layout.js";

describe("timer (v1.5)", () => {
  it("reads durations in units, clock form, and refuses other words", () => {
    expect(parseDuration("25m")).toBe(1500);
    expect(parseDuration("1h30m")).toBe(5400);
    expect(parseDuration("2.5 min")).toBe(150);
    expect(parseDuration("90s")).toBe(90);
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("1:02:03")).toBe(3723);
    expect(parseDuration("tea")).toBeNull();
    expect(parseDuration("5m tea")).toBeNull();
  });

  it("reads phases in either order, repeats them, and ends with the tail", () => {
    const { plan, problems } = parseTimer("# Morning\nKettle 4m\n1:30 Stretch\nrepeat 2\nthen Tea 3m\nsound off\nnonsense");
    expect(plan.title).toBe("Morning");
    expect(plan.sound).toBe(false);
    expect(plan.phases.map((p) => `${p.name} ${p.seconds}`)).toEqual(["Kettle 240", "Stretch 90", "Kettle 240", "Tea 180"]);
    expect(problems).toHaveLength(1);
  });

  it("an empty block is a pomodoro: four focus sessions, the last rest a long break", () => {
    const { plan } = parseTimer("", "pomodoro");
    expect(plan.phases.map((p) => p.name)).toEqual(["Focus", "Break", "Focus", "Break", "Focus", "Break", "Focus", "Long break"]);
    expect(clock(1500)).toBe("25:00");
    expect(clock(3723)).toBe("1:02:03");
  });

  it("counts down by the clock and moves to the next phase", () => {
    vi.useFakeTimers();
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "timer");
    el.textContent = "Tea 2s\nRest 5s\nsound off";
    document.body.append(el);
    createTimerClient().hydrate(el, {} as never);
    const time = (): string => el.querySelector(".selfp-timer-time")?.textContent ?? "";
    expect(time()).toBe("00:02");
    (el.querySelector(".selfp-timer-start") as HTMLButtonElement).click();
    vi.advanceTimersByTime(2600);
    expect(el.querySelector(".selfp-timer-phase")?.textContent).toBe("Rest");
    expect(time()).toBe("00:05");
    vi.useRealTimers();
    el.remove();
  });
});

describe("layout cells (v1.5)", () => {
  it("finds where a heading starts, by its text", () => {
    const text = "# Budget\n\nIntro.\n\n## Totals\n\nFour hundred.\n";
    expect(headingOffset(text, "Totals")).toBe(text.indexOf("## Totals"));
    expect(headingOffset(text, "totals")).toBe(text.indexOf("## Totals"));
    expect(headingOffset(text, "Nope")).toBe(0);
  });
});
