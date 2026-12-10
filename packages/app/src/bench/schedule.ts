// The schedule is data so it can be asserted: one condition, four repeats, one
// context per window. The page is the only one served, so no window names an arm.
import { Schema } from "effect";
export const CONDITIONS = [{ name: "unthrottled", cpuRate: 1, iterations: 20 }] as const;

export type Condition = (typeof CONDITIONS)[number];
export type ConditionName = Condition["name"];

/** Four repeats of the measured windows, for a median a single outlier cannot move. */
export const REPEATS = 4;

export type WindowKind = "capture" | "warmup" | "measure";

export type Window = {
  readonly index: number;
  readonly kind: WindowKind;
  readonly condition: ConditionName;
  readonly cpuRate: number;
  readonly repeat: number;
  readonly iteration: number;
  readonly context: number;
};

/** Two windows in one context: the tag keeps it distinct in a failure channel. */
export class WindowOverlap extends Schema.TaggedError<
  WindowOverlap,
  { readonly brand: unique symbol }
>()("WindowOverlap", { message: Schema.String }) {}

/** One window at a time; a measured window only in a context of its own. */
export class WindowLease {
  #open: Window | null = null;

  get open(): Window | null {
    return this.#open;
  }

  openWindow(window: Window): void {
    if (this.#open !== null) {
      throw WindowOverlap.make({
        message: `window ${String(this.#open.index)} (${this.#open.kind}) is still open; cannot open ${String(window.index)} (${window.kind})`,
      });
    }
    this.#open = window;
  }

  close(): void {
    this.#open = null;
  }
}

/** The whole schedule, deterministic, one context id per window. */
export const schedule = (options: { readonly iterations?: number } = {}): readonly Window[] => {
  const windows: Window[] = [];
  const push = (window: Omit<Window, "index" | "context">): void => {
    const index = windows.length;
    windows.push({ ...window, index, context: index });
  };

  for (const condition of CONDITIONS) {
    push({
      kind: "capture",
      condition: condition.name,
      cpuRate: condition.cpuRate,
      repeat: 0,
      iteration: 0,
    });
  }

  for (const condition of CONDITIONS) {
    const iterations = options.iterations ?? condition.iterations;
    for (let repeat = 1; repeat <= REPEATS; repeat += 1) {
      push({
        kind: "warmup",
        condition: condition.name,
        cpuRate: condition.cpuRate,
        repeat,
        iteration: 0,
      });
      for (let iteration = 0; iteration < iterations; iteration += 1) {
        push({
          kind: "measure",
          condition: condition.name,
          cpuRate: condition.cpuRate,
          repeat,
          iteration,
        });
      }
    }
  }

  return windows;
};

/** Counts the schedule fixes: 80 measured, 4 warmups, 1 capture. */
export const scheduleCounts = (windows: readonly Window[]) => ({
  capture: windows.filter((window) => window.kind === "capture").length,
  warmup: windows.filter((window) => window.kind === "warmup").length,
  measure: windows.filter((window) => window.kind === "measure").length,
  total: windows.length,
});
