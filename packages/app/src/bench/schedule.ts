// The schedule is data so it can be asserted: two conditions, four repeats, an
// arm order that alternates every iteration, and one context per window.
export const CONDITIONS = [
  { name: "unthrottled", cpuRate: 1, iterations: 20 },
  { name: "throttled", cpuRate: 4, iterations: 10 },
] as const;

export type Condition = (typeof CONDITIONS)[number];
export type ConditionName = Condition["name"];

export const REPEATS = [
  { repeat: 1, first: "react" },
  { repeat: 2, first: "effect" },
  { repeat: 3, first: "effect" },
  { repeat: 4, first: "react" },
] as const;

export type Arm = "react" | "effect";

export type WindowKind = "capture" | "warmup" | "measure";

export type Window = {
  readonly index: number;
  readonly kind: WindowKind;
  readonly condition: ConditionName;
  readonly cpuRate: number;
  readonly repeat: number;
  readonly iteration: number;
  readonly arm: Arm | null;
  readonly context: number;
};

export class WindowOverlap extends Error {
  constructor(detail: string) {
    super(`window lease refused: ${detail}`);
    this.name = "WindowOverlap";
  }
}

/** One window at a time; a measured window only in a context of its own. */
export class WindowLease {
  #open: Window | null = null;

  get open(): Window | null {
    return this.#open;
  }

  openWindow(window: Window): void {
    if (this.#open !== null) {
      throw new WindowOverlap(
        `window ${String(this.#open.index)} (${this.#open.kind}) is still open; cannot open ${String(window.index)} (${window.kind})`,
      );
    }
    this.#open = window;
  }

  close(): void {
    this.#open = null;
  }
}

const other = (arm: Arm): Arm => (arm === "react" ? "effect" : "react");

/** The whole schedule, deterministic, one context id per window. */
export const schedule = (
  options: {
    readonly iterations?: Partial<Readonly<Record<ConditionName, number>>>;
  } = {},
): readonly Window[] => {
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
      arm: null,
    });
  }

  for (const condition of CONDITIONS) {
    const iterations = options.iterations?.[condition.name] ?? condition.iterations;
    for (const repeat of REPEATS) {
      push({
        kind: "warmup",
        condition: condition.name,
        cpuRate: condition.cpuRate,
        repeat: repeat.repeat,
        iteration: 0,
        arm: "react",
      });
      push({
        kind: "warmup",
        condition: condition.name,
        cpuRate: condition.cpuRate,
        repeat: repeat.repeat,
        iteration: 0,
        arm: "effect",
      });
      for (let iteration = 0; iteration < iterations; iteration += 1) {
        const order: readonly [Arm, Arm] =
          iteration % 2 === 0
            ? [repeat.first, other(repeat.first)]
            : [other(repeat.first), repeat.first];
        for (const arm of order) {
          push({
            kind: "measure",
            condition: condition.name,
            cpuRate: condition.cpuRate,
            repeat: repeat.repeat,
            iteration,
            arm,
          });
        }
      }
    }
  }

  return windows;
};

/** Counts the plan fixes: 160 + 80 measured, 16 warmups, 2 captures. */
export const scheduleCounts = (windows: readonly Window[]) => ({
  capture: windows.filter((window) => window.kind === "capture").length,
  warmup: windows.filter((window) => window.kind === "warmup").length,
  measure: windows.filter((window) => window.kind === "measure").length,
  unthrottled: windows.filter(
    (window) => window.kind === "measure" && window.condition === "unthrottled",
  ).length,
  throttled: windows.filter(
    (window) => window.kind === "measure" && window.condition === "throttled",
  ).length,
  total: windows.length,
});
