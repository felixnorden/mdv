// @effect-diagnostics asyncFunction:off
// The CDP seams: CPU throttling must be on only inside a measured window, and
// the heap is read after a forced collection.
import type { BrowserContext, Page } from "@playwright/test";

export type Cdp = Awaited<ReturnType<BrowserContext["newCDPSession"]>>;

export const openCdp = async (context: BrowserContext, page: Page): Promise<Cdp> =>
  context.newCDPSession(page);

export const throttle = async (cdp: Cdp, cpuRate: number): Promise<void> => {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
};

export const collectHeap = async (cdp: Cdp): Promise<number> => {
  await cdp.send("HeapProfiler.collectGarbage");
  const usage = (await cdp.send("Runtime.getHeapUsage")) as { usedSize: number };
  return usage.usedSize;
};
