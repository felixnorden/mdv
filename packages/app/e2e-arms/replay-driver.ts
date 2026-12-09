// @effect-diagnostics asyncFunction:off
// The replay driver. It is the only file that touches Playwright: the schedule
// hands it a window, it opens one context, replays the arm's capture and reads.
import type { Browser, BrowserContext, Page, WebSocketRoute } from "@playwright/test";
import { PROTOCOL_VERSION } from "@mdv/core/protocol";

import {
  answersTo,
  initialEnvelopes,
  initialFrames,
  patchEnvelopes,
  patchFrames,
  type Capture,
  type EnvelopeCapture,
  type FrameCapture,
} from "../src/bench/replay.ts";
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
/** The ported arm's one RPC route, beside the React page's socket. */
const RPC_PATH = /\/rpc$/u;

/** The route an arm's page dials: frames for today's page, envelopes for the port. */
const routeOf = (arm: Arm): RegExp => (arm === "effect" ? RPC_PATH : WS_PATH);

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

const textOf = (message: string | Buffer): string =>
  typeof message === "string" ? message : message.toString("utf8");

/** A patch, whether it rides as a whole frame or inside a `Chunk` envelope. */
const isPatchFrame = (frame: string): boolean => {
  try {
    return (JSON.parse(frame) as { _tag?: string })._tag === "patch";
  } catch {
    return false;
  }
};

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

/** The capture's own patch test: the arm that recorded it decides the shape. */
const isPatch = (capture: Capture, message: string): boolean =>
  capture.kind === "envelopes" ? isPatchEnvelope(message) : isPatchFrame(message);

/**
 * Capture mode: connect to the real server and record the arm's own wire. The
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
  const recorded: string[] = [];
  let route: WebSocketRoute | null = null;
  await context.routeWebSocket(routeOf(input.arm), (websocket) => {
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
    await assertArmPage(page, input.arm);
    await page.waitForTimeout(300);
    await input.poke();
    const shape: Capture =
      input.arm === "effect"
        ? { protocolVersion: PROTOCOL_VERSION, kind: "envelopes", envelopes: recorded }
        : { protocolVersion: PROTOCOL_VERSION, kind: "frames", frames: recorded };
    const deadline = Date.now() + (input.timeoutMs ?? 30_000);
    while (!recorded.some((message) => isPatch(shape, message)) && Date.now() < deadline) {
      await page.waitForTimeout(100);
    }
    await page.waitForTimeout(300);
    if (route === null) throw new Error("capture: the page never opened its socket");
    return shape;
  } finally {
    await context.close();
  }
};

/** The frames a page opens with: the recorded ones, in order, byte for byte. */
const releaseFrames = (websocket: WebSocketRoute, capture: FrameCapture): void => {
  let sent = false;
  websocket.onMessage(() => {
    if (sent) return;
    sent = true;
    for (const frame of initialFrames(capture)) websocket.send(frame);
  });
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
    for (const envelope of initialEnvelopes(capture)) websocket.send(envelope);
  });
};

/**
 * Replay mode: no server connection. The page's own request releases the
 * recorded wire, so the socket is open before the first frame arrives.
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
  await context.routeWebSocket(routeOf(input.arm), (websocket) => {
    route = websocket;
    if (input.capture.kind === "envelopes") releaseEnvelopes(websocket, input.capture);
    else releaseFrames(websocket, input.capture);
  });
  await page.goto(input.url, { waitUntil: "domcontentloaded" });
  await assertArmPage(page, input.arm);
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
  session.capture.kind === "envelopes"
    ? patchEnvelopes(session.capture)
    : patchFrames(session.capture);
