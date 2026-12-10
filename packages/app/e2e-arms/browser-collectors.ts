// @effect-diagnostics asyncFunction:off
// The browser half of the collectors. It only observes and feeds numbers to the
// pure module; it never changes the application.
import type { Page } from "@playwright/test";

export type RenderReading = {
  readonly firstBlockPaint: number;
  readonly firstBlockAttach: number;
  readonly fcp: number;
  readonly lcp: number;
};

const INIT = `
(() => {
  if (window.__arms) return;
  const arms = { firstBlockAt: null, firstBlockPaintedAt: null, fcp: 0, lcp: 0, longtasks: [], events: [] };
  window.__arms = arms;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-contentful-paint") arms.fcp = entry.startTime;
        if (entry.entryType === "largest-contentful-paint") arms.lcp = entry.startTime;
      }
    }).observe({ type: "paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) arms.lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) arms.longtasks.push({ startTime: entry.startTime, duration: entry.duration });
    }).observe({ type: "longtask", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) arms.events.push({ startTime: entry.startTime, duration: entry.duration });
    }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  } catch {}
  // The attach timestamp is not a paint: the observer callback runs at the end of
  // the task that inserted the block, so work in that task (a sweep, a layout)
  // delays it without delaying the block. The reading is taken in the frame
  // after the one that painted the block.
  const painted = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (arms.firstBlockPaintedAt === null) arms.firstBlockPaintedAt = performance.now();
      }),
    );
  };
  const record = () => {
    if (arms.firstBlockAt !== null) return;
    if (document.querySelector("[data-block-id]") === null) return;
    arms.firstBlockAt = performance.now();
    painted();
  };
  const start = () => {
    const observer = new MutationObserver(record);
    observer.observe(document, { childList: true, subtree: true });
    record();
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
`;

export const installCollectors = async (page: Page): Promise<void> => {
  await page.addInitScript({ content: INIT });
};

export const waitForFirstBlock = async (page: Page, timeout = 30_000): Promise<void> => {
  await page.waitForSelector("[data-block-id]", { timeout, state: "attached" });
  await page.waitForTimeout(150);
};

export const readRender = async (page: Page): Promise<RenderReading> =>
  page.evaluate(() => {
    const arms = (
      window as unknown as {
        __arms: {
          firstBlockAt: number | null;
          firstBlockPaintedAt: number | null;
          fcp: number;
          lcp: number;
        };
      }
    ).__arms;
    const attach = arms.firstBlockAt ?? Number.NaN;
    return {
      // A frame that never arrived falls back to the attach, and the reading
      // equals the old one for that sample.
      firstBlockPaint: arms.firstBlockPaintedAt ?? attach,
      firstBlockAttach: attach,
      fcp: arms.fcp,
      lcp: arms.lcp,
    };
  });

/** A gesture's pointerdown-to-next-paint latency, measured in the page. */
export const measureGesture = async (page: Page, selector: string): Promise<number> => {
  await page.evaluate((target) => {
    const state = { start: 0, end: 0, fired: false };
    (window as unknown as { __gesture: typeof state }).__gesture = state;
    document.addEventListener(
      "pointerdown",
      () => {
        state.start = performance.now();
      },
      { once: true, capture: true },
    );
    document.addEventListener(
      "click",
      (event) => {
        const element = event.target;
        if (!(element instanceof Element) || element.closest(target) === null) return;
        state.fired = true;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            state.end = performance.now();
          }),
        );
      },
      { once: true, capture: true },
    );
  }, selector);
  await page.click(selector, { timeout: 5_000 });
  await page.waitForFunction(
    () => (window as unknown as { __gesture: { end: number } }).__gesture.end > 0,
    undefined,
    { timeout: 10_000 },
  );
  return page.evaluate(() => {
    const state = (window as unknown as { __gesture: { start: number; end: number } }).__gesture;
    return state.end - state.start;
  });
};

export const startFrameSampler = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const state = { frames: [] as number[], sampling: true };
    (window as unknown as { __frames: typeof state }).__frames = state;
    let last = performance.now();
    const tick = (time: number): void => {
      state.frames.push(time - last);
      last = time;
      if (state.sampling) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
};

export const stopFrameSampler = async (page: Page): Promise<readonly number[]> =>
  page.evaluate(() => {
    const state = (window as unknown as { __frames: { frames: number[]; sampling: boolean } })
      .__frames;
    state.sampling = false;
    return state.frames.slice(1);
  });

export const scrollAndSample = async (page: Page, distance: number): Promise<readonly number[]> => {
  await startFrameSampler(page);
  await page.mouse.wheel(0, distance);
  await page.waitForTimeout(700);
  return stopFrameSampler(page);
};

export const patchMarkCount = async (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      performance.getEntriesByType("mark").filter((entry) => entry.name === "preview:patch").length,
  );

export const paintAfterLastPatchMark = async (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const marks = performance
          .getEntriesByType("mark")
          .filter((entry) => entry.name === "preview:patch");
        const last = marks.at(-1);
        if (last === undefined) return resolve(Number.NaN);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(performance.now() - last.startTime)),
        );
      }),
  );
