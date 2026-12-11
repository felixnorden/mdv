/**
 * Makes the page's ambient surfaces throw while `run` runs: a model, an
 * environment reader or an ingest edge that read the clock, the DOM or a
 * storage would fail here instead of drifting silently.
 */
import { Array as Arr } from "effect";
import { vi } from "vitest";

const NAMES = ["document", "sessionStorage", "localStorage"] as const;

export const withoutAmbient = <A>(run: () => A): A => {
  const saved = Arr.map(
    NAMES,
    (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  const clock = vi.spyOn(Date, "now").mockImplementation(() => {
    throw new Error("the Model read Date.now");
  });

  for (const name of NAMES) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => {
        throw new Error(`the Model read ${name}`);
      },
    });
  }

  try {
    return run();
  } finally {
    clock.mockRestore();
    for (const [name, descriptor] of saved) {
      if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name];
      else Object.defineProperty(globalThis, name, descriptor);
    }
  }
};
