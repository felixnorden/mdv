// @effect-diagnostics asyncFunction:off
// The replay driver. It is the only file that touches Playwright: the schedule
// hands it a window, it opens one context, replays recorded frames and reads.
import type { Browser, BrowserContext, Page, WebSocketRoute } from "@playwright/test";
import { PROTOCOL_VERSION } from "@mdv/core/protocol";

import { initialFrames, patchFrames, type Capture } from "../src/bench/replay.ts";
import type { Arm } from "../src/bench/schedule.ts";
import { GATE_NOTICE } from "../src/client/effect/gate.ts";
import { installCollectors } from "./browser-collectors.ts";

export type WindowSession = {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly capture: Capture;
  readonly sendPatch: (frame: string) => void;
  readonly close: () => Promise<void>;
};

const WS_PATH = /\/ws$/u;

/**
 * The page an arm's address opens, proven before a reading is taken: the ported
 * entry paints its own root and carries no gate notice, and today's page paints
 * `#root` and no ported root. A wrong address stops the run here.
 */
const assertArmPage = async (page: Page, arm: Arm): Promise<void> => {
  const root = arm === "effect" ? "#effect-root" : "#root";
  await page.waitForFunction(
    (selector) => {
      const container = document.querySelector(selector);
      const notice = document.querySelector("#effect-notice")?.textContent?.trim() ?? "";
      return (container?.childElementCount ?? 0) > 0 || notice.length > 0;
    },
    root,
    { timeout: 30_000 },
  );
  if (arm === "effect") {
    const notice = await page.locator("#effect-notice").textContent();
    if ((notice ?? "").includes(GATE_NOTICE)) throw new Error("the effect window loaded the gate");
  }
  const painted = await page.locator(`${root} > *`).count();
  if (painted === 0) throw new Error(`the ${arm} window painted nothing`);
};

const isPatch = (frame: string): boolean => {
  try {
    return (JSON.parse(frame) as { _tag?: string })._tag === "patch";
  } catch {
    return false;
  }
};

/**
 * Capture mode: connect to the real server and record every server frame. The
 * caller triggers one patch afterwards so the stream carries one.
 */
export const captureWindow = async (input: {
  readonly browser: Browser;
  readonly url: string;
  readonly arm: Arm;
  readonly poke: () => Promise<void>;
  readonly timeoutMs?: number;
}): Promise<Capture> => {
  const context = await input.browser.newContext();
  const page = await context.newPage();
  const frames: string[] = [];
  let route: WebSocketRoute | null = null;
  await context.routeWebSocket(WS_PATH, (websocket) => {
    route = websocket;
    const server = websocket.connectToServer();
    server.onMessage((message) => {
      frames.push(typeof message === "string" ? message : message.toString("utf8"));
      // Intercepting on the server side disables auto-forward, so forward by hand.
      websocket.send(message);
    });
  });
  try {
    await page.goto(input.url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-block-id]", {
      state: "attached",
      timeout: input.timeoutMs ?? 30_000,
    });
    await assertArmPage(page, input.arm);
    await page.waitForTimeout(300);
    await input.poke();
    const deadline = Date.now() + (input.timeoutMs ?? 30_000);
    while (!frames.some(isPatch) && Date.now() < deadline) await page.waitForTimeout(100);
    await page.waitForTimeout(300);
    if (route === null) throw new Error("capture: the page never opened the socket");
    return { protocolVersion: PROTOCOL_VERSION, frames };
  } finally {
    await context.close();
  }
};

/**
 * Replay mode: no server connection. The page's own hello releases the recorded
 * frames, so the socket is open before the first frame arrives.
 */
export const openReplayed = async (input: {
  readonly browser: Browser;
  readonly url: string;
  readonly arm: Arm;
  readonly capture: Capture;
}): Promise<WindowSession> => {
  const context = await input.browser.newContext();
  const page = await context.newPage();
  await installCollectors(page);
  let route: WebSocketRoute | null = null;
  let sent = false;
  const initial = initialFrames(input.capture);
  await context.routeWebSocket(WS_PATH, (websocket) => {
    route = websocket;
    websocket.onMessage(() => {
      if (sent) return;
      sent = true;
      for (const frame of initial) websocket.send(frame);
    });
  });
  await page.goto(input.url, { waitUntil: "domcontentloaded" });
  await assertArmPage(page, input.arm);
  return {
    context,
    page,
    capture: input.capture,
    sendPatch: (frame) => {
      if (route === null) throw new Error("replay: the page never opened the socket");
      route.send(frame);
    },
    close: () => context.close(),
  };
};

export const replayPatches = (session: WindowSession): readonly string[] =>
  patchFrames(session.capture);
