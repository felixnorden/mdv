// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics strictEffectProvide:off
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
import { Effect, Layer, Scope } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { BrowserHost } from "effect/ui/html";
import { PROTOCOL_VERSION, type ServerMessage } from "@mdv/core/protocol";

import { normalizeSeed } from "../../appearance-seed.ts";
import { bootView } from "../boot.ts";
import { sheetLinks } from "../session.ts";
import { installImageFallback, installScrollableBlocks } from "../controls.ts";
import { writeChrome, writeCode, writeLineNumbers, writeSlots, writeView } from "./atoms.ts";
import { bootOf, environmentOf } from "./environment.ts";
import { bootPorted, specimenRequested } from "./gate.ts";
import {
  byId,
  installPageContentActions,
  installScrollWatching,
  installTooltipReveal,
  showNotice,
  writeThemeSheets,
} from "./infrastructure.ts";
import { FollowLink, StartExport } from "./commands.ts";
import { ingest } from "./ingest.ts";
import { Shell, ShellMessage } from "./regions/shell.ts";
import { supervise } from "./supervisor.ts";
import { layerTransport, Transport, transportUrl } from "./transport.ts";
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
 * and the entry are one path. It arrives as its own chunk, because the page
 * under measurement never asks for it.
 */
const mountSpecimenPage = (target: HTMLElement): void => {
  void import("./specimen.ts").then(({ mountSpecimen }) => {
    mountSpecimen(target).pipe(Scope.provide(pageScope), Effect.runFork);
  });
};

/**
 * The seed is what the served page carried, read once and never again; the
 * session and the document arrive on the transport, one message each.
 */
const mountPage = (target: HTMLElement): void => {
  // The head snippet painted these four attributes from the stored choices; the
  // boot rule resolves the same values, so the graph starts equal to the page.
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
  // them: the configured page and code sheets arrive with the session, and an
  // unconfigured slot starts with only the mode sheets.
  writeThemeSheets(document, sheetLinks(booted.display, null));

  // The one fold: every frame the transport reads, and the only place one is
  // folded, lands in the graph through this function.
  const read = (message: ServerMessage): void => {
    ingest({ registry, environment }, message);
  };

  // The page's services: the transport and the two Commands that reach it.
  // `Effect.provide` runs here because this is the arm's only entrypoint.
  const services = Layer.mergeAll(StartExport.layer, FollowLink.layer).pipe(
    Layer.provideMerge(layerTransport({ url: transportUrl(), registry, read })),
  );

  const page = Effect.gen(function* () {
    // The page is one component: the shell, with its six regions mounted as
    // children. The registry is provided at this entrypoint, once, and every
    // region reads the one graph.
    const root = yield* BrowserHost.mountEffect(Shell, {}, target).pipe(
      Effect.provideService(AtomRegistry.AtomRegistry, registry),
    );
    // One subscription for the page's life: the transport opens it, the
    // supervisor keeps it open and restarts it after a restore.
    const transport = yield* Transport;
    yield* Effect.forkScoped(
      supervise({
        open: () => transport.document({ protocolVersion: PROTOCOL_VERSION }),
        read,
        listenPageShow: (run) => {
          const listener = (event: PageTransitionEvent): void => {
            if (event.persisted) run();
          };
          window.addEventListener("pageshow", listener);
          return () => {
            window.removeEventListener("pageshow", listener);
          };
        },
      }),
    );

    installScrollWatching();
    // The mention's reason is shown where the pointer rests, as today's page
    // shows it: a decoration on the reading surface, not a control.
    const surface = byId(document, "preview-document");
    if (surface !== null) {
      // The copy chips and the marked references: today's own handler, with the
      // page's deps bound where the imperative role lives. A link leaves the
      // page as a message, and the Shell runs the one FollowLink Command.
      installPageContentActions(window, surface, (href) =>
        root.send(ShellMessage.LinkRequested({ href })),
      );
      installTooltipReveal(document, surface);
      // A box that outgrows the column becomes a labelled tab stop, and gives
      // the stop back when it fits again: today's own rule, reused.
      installScrollableBlocks(surface);
      // A failed image becomes the placeholder that prints its reference, so a
      // broken picture still says what it was. Same rule, same default factory.
      installImageFallback(surface);
    }
    // The page runs for the document's life: completing here would close the
    // services' scope and interrupt the supervisor with it.
    return yield* Effect.never;
  });

  page.pipe(Effect.provide(services), Scope.provide(pageScope), Effect.runFork);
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
