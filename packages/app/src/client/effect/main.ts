// @effect-diagnostics unstableApiUsage:off
// effect/reactivity is @stability unstable API: the page owns one AtomRegistry.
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
import { AtomRegistry } from "effect/reactivity";
import { BrowserHost } from "effect/ui/html";
import type { ServerMessage } from "@mdv/core/protocol";

import { normalizeSeed } from "../../appearance-seed.ts";
import { bootView } from "../boot.ts";
import { sheetLinks } from "../session.ts";
import { connectionClosed, connectionOpened } from "../store.ts";
import { installImageFallback, installScrollableBlocks } from "../controls.ts";
import {
  documentAtom,
  writeChrome,
  writeCode,
  writeDocument,
  writeExportJob,
  writeExportSheet,
  writeLineNumbers,
  reconnectAtom,
  writeReconnect,
  writeSlots,
  writeView,
} from "./atoms.ts";
import { bootOf, environmentOf } from "./environment.ts";
import { bootPorted, specimenRequested } from "./gate.ts";
import {
  byId,
  connectPageFrames,
  installPageContentActions,
  installScrollWatching,
  installTooltipReveal,
  showNotice,
  writeThemeSheets,
} from "./infrastructure.ts";
import { ingest } from "./ingest.ts";
import { Shell } from "./regions/shell.ts";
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
    // One reader of the two storages and the query, taken as fields: nothing
    // below this line reads a global for a stored or system answer.
    const environment = environmentOf(window);
    const booted = bootOf(environment, seed);
    const boot = bootView({
      matchMedia: environment.matchMedia,
      storage: environment.storage,
      display: booted.display,
      root: document.documentElement,
      seed,
    });
    // The atom graph starts where the page does: the seed, the stored card and
    // the display the boot resolved. Every value below is what a reload keeps.
    const registry = AtomRegistry.make();
    writeChrome(registry, booted.chrome);
    writeView(registry, boot.view);
    writeSlots(registry, boot.slots);
    writeCode(registry, { light: booted.display.light.id, dark: booted.display.dark.id });
    writeLineNumbers(registry, booted.display.lineNumbers);
    // The sheets are set before the first block paints, as today's page sets
    // them: the configured page and code sheets arrive with the session, and
    // an unconfigured slot starts with only the mode sheets.
    writeThemeSheets(document, sheetLinks(booted.display, null));
    // The page is one component: the shell, with its six regions mounted as
    // children. The registry is provided at this entrypoint, once, and every
    // region reads the one graph.
    yield* BrowserHost.mountEffect(Shell, {}, target).pipe(
      Effect.provideService(AtomRegistry.AtomRegistry, registry),
    );
    // The socket lives as long as the page does: it is not tied to the mount.
    // A session names the configured themes; the ingest edge resolves them
    // through the environment and writes the answer in the same batch as the
    // document, so the entry no longer resolves an appearance.
    installScrollWatching();
    const socket = connectPort(
      // One message in, one fold, one batch of atom writes; the regions paint
      // what the graph holds, so nothing is sent to a root.
      (message: ServerMessage) => {
        ingest({ registry, environment }, message);
      },
      {},
      {
        // A connection scopes the stale-seq floor and closes a sheet a previous
        // connection left running; the count and the notice follow the edge.
        onOpen: () => {
          writeDocument(registry, connectionOpened(registry.get(documentAtom)));
          writeReconnect(registry, { attempts: null });
        },
        onClose: () => {
          writeDocument(registry, connectionClosed(registry.get(documentAtom)));
          writeExportSheet(registry, false);
          writeExportJob(registry, {
            pending: null,
            cancelling: false,
            progress: null,
            failure: null,
          });
          writeReconnect(registry, {
            attempts: (registry.get(reconnectAtom).attempts ?? 0) + 1,
          });
        },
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
