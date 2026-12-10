// @effect-diagnostics asyncFunction:off
// The replay driver. It is the only file that touches Playwright: the schedule
// hands it a window, it opens one context, replays the capture and reads.
import type { Browser, BrowserContext, Page, WebSocketRoute } from "@playwright/test";
import { PROTOCOL_VERSION } from "@mdv/core/protocol";

import {
  answersTo,
  initialEnvelopes,
  patchEnvelopes,
  type EnvelopeCapture,
} from "../src/bench/replay.ts";
import { GATE_NOTICE } from "../src/client/effect/gate.ts";
import { installCollectors } from "./browser-collectors.ts";

export type WindowSession = {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly capture: EnvelopeCapture;
  readonly sendPatch: (frame: string) => void;
  readonly close: () => Promise<void>;
};

/** The page's one RPC route. */
const RPC_PATH = /\/rpc$/u;

/**
 * The page an address opens, proven before a reading is taken: it paints its own
 * root and carries no gate notice. A wrong address stops the run here.
 */
const assertPage = async (page: Page): Promise<void> => {
  await page.waitForFunction(
    () => {
      const container = document.querySelector("#effect-root");
      const notice = document.querySelector("#effect-notice")?.textContent?.trim() ?? "";
      return (container?.childElementCount ?? 0) > 0 || notice.length > 0;
    },
    undefined,
    { timeout: 30_000 },
  );
  const notice = await page.locator("#effect-notice").textContent();
  if ((notice ?? "").includes(GATE_NOTICE)) throw new Error("the window loaded the gate");
  const painted = await page.locator("#effect-root > *").count();
  if (painted === 0) throw new Error("the window painted nothing");
};

const textOf = (message: string | Buffer): string =>
  typeof message === "string" ? message : message.toString("utf8");

const isPatchEnvelope = (envelope: string): boolean => {
  try {
    const parsed = JSON.parse(envelope) as { _tag?: string; values?: readonly unknown[] };
    if (parsed._tag !== "Chunk" || !Array.isArray(parsed.values)) return false;
    return parsed.values.some(
      (value) =>
        typeof value === "object" &&
        value !== null &&
        (value as { _tag?: unknown })._tag === "patch",
    );
  } catch {
    return false;
  }
};

/**
 * Capture mode: connect to the real server and record the page's own wire. The
 * caller triggers one patch afterwards so the stream carries one.
 */
export const captureWindow = async (input: {
  readonly browser: Browser;
  readonly url: string;
  readonly poke: () => Promise<void>;
  readonly timeoutMs?: number;
}): Promise<EnvelopeCapture> => {
  const context = await input.browser.newContext();
  const page = await context.newPage();
  const recorded: string[] = [];
  let route: WebSocketRoute | null = null;
  await context.routeWebSocket(RPC_PATH, (websocket) => {
    route = websocket;
    const server = websocket.connectToServer();
    server.onMessage((message) => {
      recorded.push(textOf(message));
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
    await assertPage(page);
    await page.waitForTimeout(300);
    await input.poke();
    const capture: EnvelopeCapture = {
      protocolVersion: PROTOCOL_VERSION,
      kind: "envelopes",
      envelopes: recorded,
    };
    const deadline = Date.now() + (input.timeoutMs ?? 30_000);
    while (!recorded.some(isPatchEnvelope) && Date.now() < deadline) {
      await page.waitForTimeout(100);
    }
    await page.waitForTimeout(300);
    if (route === null) throw new Error("capture: the page never opened its socket");
    return capture;
  } finally {
    await context.close();
  }
};

/**
 * The fake `/rpc`: each client message is answered as the protocol requires, and
 * the first `document` request releases the recorded envelopes. No response
 * envelope is built here; the capture supplies every one of them.
 */
const releaseEnvelopes = (websocket: WebSocketRoute, capture: EnvelopeCapture): void => {
  let opened = false;
  websocket.onMessage((message) => {
    const text = textOf(message);
    for (const answer of answersTo(text)) websocket.send(answer);
    if (opened || !text.includes('"tag":"document"')) return;
    opened = true;
    for (const envelope of initialEnvelopes(capture, PROTOCOL_VERSION)) websocket.send(envelope);
  });
};

/**
 * Replay mode: no server connection. The page's own request releases the
 * recorded wire, so the socket is open before the first envelope arrives.
 */
export const openReplayed = async (input: {
  readonly browser: Browser;
  readonly url: string;
  readonly capture: EnvelopeCapture;
}): Promise<WindowSession> => {
  const context = await input.browser.newContext();
  const page = await context.newPage();
  await installCollectors(page);
  let route: WebSocketRoute | null = null;
  await context.routeWebSocket(RPC_PATH, (websocket) => {
    route = websocket;
    releaseEnvelopes(websocket, input.capture);
  });
  await page.goto(input.url, { waitUntil: "domcontentloaded" });
  await assertPage(page);
  return {
    context,
    page,
    capture: input.capture,
    sendPatch: (frame) => {
      if (route === null) throw new Error("replay: the page never opened its socket");
      route.send(frame);
    },
    close: () => context.close(),
  };
};

export const replayPatches = (session: WindowSession): readonly string[] =>
  patchEnvelopes(session.capture);
