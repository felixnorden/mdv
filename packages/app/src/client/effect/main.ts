/**
 * The ported arm's entry. It is built into production and mounts only when the
 * dev gate is open, so a wrong address paints nothing and says why.
 *
 * This is the arm's only entrypoint, so it is the only place that runs an
 * Effect program and the only place a layer would ever be provided: the frame
 * needs none beyond the browser host `BrowserHost.mountEffect` builds from the
 * container's own document.
 */
import { Effect, Scope } from "effect";
import type { ServerMessage } from "@mdv/core/protocol";

import { normalizeSeed } from "../../appearance-seed.ts";
import { bootView } from "../boot.ts";
import { sheetLinks } from "../session.ts";
import { sessionAppearance } from "../session-appearance.ts";
import { installImageFallback, installScrollableBlocks } from "../controls.ts";
import { readDisplay } from "../display.ts";
import { readChromeState } from "../inspector-state.ts";
import { bootPorted, specimenRequested } from "./gate.ts";
import {
  announceExportHere,
  byId,
  captureAnchorHere,
  connectPageFrames,
  installPageContentActions,
  installScrollWatching,
  installTooltipReveal,
  portChromeOf,
  showNotice,
  writeThemeSheets,
} from "./infrastructure.ts";
import { mountFrame } from "./mount.ts";
import { mountSpecimen } from "./specimen.ts";
import { connectPort } from "./socket.ts";
// The frame is the page, so it paints from the page's own sheets, in today's
// order: the framework layer, the math sheet the markup needs, then the app
// rules that alias both. `page-sheets.test.ts` holds the two entries to it.
// oxlint-disable-next-line import/no-unassigned-import
import "../daisyui.css";
// oxlint-disable-next-line import/no-unassigned-import
import "katex/dist/katex.min.css";
// oxlint-disable-next-line import/no-unassigned-import
import "../styles.css";

declare global {
  interface Window {
    readonly __mdvAppearance?: unknown;
  }
}

const container = byId(document, "effect-root");
const notice = byId(document, "effect-notice");

/** The gate's message, with the notice element bound once. */
const announce = (text: string): void => {
  showNotice(notice, text);
};

/**
 * The mount's Scope is the page's, so the tree stays mounted: a mount that
 * completed inside `Effect.scoped` would be unmounted the moment its own effect
 * finished, which is exactly the flash this avoids.
 */
const pageScope = Scope.makeUnsafe();

/**
 * The design-system page the same instruction keeps: a static review surface
 * with no document and no socket, mounted from the same container so the gate
 * and the entry are one path.
 */
const mountSpecimenPage = (target: HTMLElement): void => {
  mountSpecimen(target).pipe(Scope.provide(pageScope), Effect.runFork);
};

/**
 * The seed is what the served page carried, read once and never again; the
 * session and the document arrive on the socket, one message each.
 */
const mountPage = (target: HTMLElement): void => {
  const page = Effect.gen(function* () {
    // The head snippet painted these four attributes from the stored choices;
    // the boot rule resolves the same values, so the Model starts equal to the
    // document and the model itself reads no environment.
    const seed = normalizeSeed(window.__mdvAppearance);
    const display = readDisplay({
      storage: window.sessionStorage,
      ...(seed === null ? {} : { configured: seed.code }),
    });
    const booted = bootView({
      matchMedia: (query) => window.matchMedia(query),
      storage: window.sessionStorage,
      display,
      root: document.documentElement,
      seed,
    });
    // The sheets are set before the first block paints, as today's page sets
    // them: the configured page and code sheets arrive with the session, and
    // an unconfigured slot starts with only the mode sheets.
    writeThemeSheets(document, sheetLinks(display, null));
    const root = yield* mountFrame({
      container: target,
      props: {
        seed,
        session: null,
        view: booted.view,
        slots: booted.slots,
        // The display the boot resolved is the code pair the panel paints, so
        // the model takes its ids rather than reading storage again.
        code: { light: display.light.id, dark: display.dark.id },
        lineNumbers: booted.display.lineNumbers,
        // The stored card is what a reload reopens, so the Model starts on it.
        chrome: portChromeOf(readChromeState({ storage: window.sessionStorage })),
      },
    });
    // The socket lives as long as the page does: it is not tied to the mount.
    // A session names the configured themes, and today's page re-derives the
    // four axes from it on every session frame: the appearance is resolved here,
    // where storage and the media query live, and the fold takes it as data.
    installScrollWatching();
    const socket = connectPort(
      root,
      {},
      // The export's success is announced after the fold, as today's page does
      // it: the banner is the visible copy and the polite region is the heard
      // one, and the same sentence serves both.
      (message: ServerMessage) => {
        if (message._tag === "exportResult" && message.outcome === "written") {
          announceExportHere(message.fileName);
        }
      },
      (message) =>
        message._tag === "session"
          ? sessionAppearance({
              session: message,
              storage: window.sessionStorage,
              matchMedia: (query) => window.matchMedia(query),
            })
          : null,
      // A patch is measured before it folds, so the correction after the paint
      // compares the reader's block against where it now sits.
      (message) => {
        if (message._tag === "patch") captureAnchorHere();
      },
    );
    // A page restored from the back-forward cache never re-mounts, so its
    // socket runs the handshake again; today's page ignores the first,
    // unreported `pageshow` and rehandshakes only on a reported restore.
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) socket.rehandshake();
    });
    // The Commands that send a frame cannot name the socket: the entry hands
    // its send over once, at the same seam the content actions use.
    connectPageFrames((message) => socket.send(message));
    // The mention's reason is shown where the pointer rests, as today's page
    // shows it: a decoration on the reading surface, not a control.
    const surface = byId(document, "preview-document");
    if (surface !== null) {
      // The copy chips and the marked references: today's own handler, with the
      // page's deps bound where the imperative role lives.
      installPageContentActions(window, surface, (href) => socket.send({ _tag: "link", href }));
      installTooltipReveal(document, surface);
      // A box that outgrows the column becomes a labelled tab stop, and gives
      // the stop back when it fits again: today's own rule, reused.
      installScrollableBlocks(surface);
      // A failed image becomes the placeholder that prints its reference, so a
      // broken picture still says what it was. Same rule, same default factory.
      installImageFallback(surface);
    }
    return socket;
  });
  page.pipe(Scope.provide(pageScope), Effect.runFork);
};

if (container === null) {
  announce("the ported page has no #effect-root");
} else if (specimenRequested(window.location)) {
  // The design-system page is a review surface, not the experiment: today's
  // page serves it at this address with no flag, so the ported build does too.
  mountSpecimenPage(container);
} else {
  bootPorted({
    location: window.location,
    container,
    mount: mountPage,
    notice: announce,
  });
}
