// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: a layer's mount is how the port hears the page.
/**
 * The two mounts the chrome needs, so the page's keyboard, pointer and
 * placement rules live beside the element they belong to rather than in a view
 * or in the update. `infrastructure.ts` owns every DOM contact; these mounts
 * turn its plain requests into the view's events.
 *
 * Each mount is made for one caller, which supplies the function that maps an
 * event to its own region's message. A region makes its mounts once at module
 * scope, so two regions never share a message type.
 *
 * The trigger mount runs while a list is closed (an arrow opens it), and the
 * layer mount runs while a layer is open: focus in, the active row's scroll,
 * Escape, a press outside and focus leaving are one installation for both the
 * panels and the lists.
 */
import { Cause, Effect, Match, Queue, Schema, Stream } from "effect";
import { Mount } from "effect/ui";

import {
  focusLayer,
  installLayerWatch,
  installMenuTrigger,
  installRailKeys,
  installSheet,
  scrollActiveOption,
  watchRailActive,
  type LayerRequest,
  type RailRequest,
} from "../infrastructure.ts";
import type { MenuName } from "../model.ts";
import { ViewEventSchema, type RailEvent, type SheetEvent, type ViewEvent } from "./events.ts";

/** How a mount hands its event to the region that owns it. */
export type LayerOn<Msg> = (event: LayerEvent) => Msg;

/** The events a layer's mount can raise: a list, a card, or the sheet. */
export type LayerEvent = Extract<
  ViewEvent,
  {
    _tag:
      | "MenuOpened"
      | "MenuClosed"
      | "MenuMoved"
      | "MenuChosen"
      | "MenuPlaced"
      | "ChromeDismissed";
  }
>;

/** What a menu's trigger mount takes, and what it issues. */
export type MenuTriggerMount<Msg> = ReturnType<typeof menuTriggerFor<Msg>>;

/** One open layer's watch, as a view installs it. */
export type LayerWatchMount<Msg> = ReturnType<typeof layerWatchFor<Msg>>;

/** The rail's own watch, as the rail view installs it. */
export type RailWatchMount<Msg> = ReturnType<typeof railWatchFor<Msg>>;

/** One modal sheet's rules, as the sheet view installs them. */
export type SheetWatchMount<Msg> = ReturnType<typeof sheetWatchFor<Msg>>;

/** One layer's kind: a list, the settings panel, or the issues card. */
type LayerKind = "menu" | "panel" | "issues";

/** One request, as the event the region's update answers. */
const messageOf = (
  kind: LayerKind,
  menu: MenuName | null,
  request: LayerRequest,
  slot?: string,
): LayerEvent | null => {
  const dismissed = (returnFocus: boolean): LayerEvent =>
    kind === "menu"
      ? ViewEventSchema.MenuClosed({ returnFocus })
      : ViewEventSchema.ChromeDismissed({ returnFocus });
  return Match.value(request).pipe(
    Match.discriminator("type")("dismiss", "close", (current) => dismissed(current.returnFocus)),
    Match.discriminator("type")("open", (current) =>
      menu === null
        ? null
        : ViewEventSchema.MenuOpened({
            menu,
            active: current.active,
            ...(slot === undefined ? {} : { slot }),
          }),
    ),
    Match.discriminator("type")("move", (current) =>
      ViewEventSchema.MenuMoved({ index: current.index }),
    ),
    Match.discriminator("type")("choose", (current) =>
      ViewEventSchema.MenuChosen({ value: current.value }),
    ),
    Match.discriminator("type")("place", (current) =>
      ViewEventSchema.MenuPlaced(current.placement),
    ),
    Match.exhaustive,
  );
};

/** One request's event, offered into the mount's own queue. */
const deliver = <Msg, Event>(
  queue: Queue.Queue<Msg, Cause.Done>,
  on: (event: Event) => Msg,
  event: Event | null,
): void => {
  if (event !== null) Queue.offerUnsafe(queue, on(event));
};

/** The trigger's own keys: an arrow opens the list at its selected row. */
export const menuTriggerFor = <Msg>(on: LayerOn<Msg>) =>
  Mount.makeStream(
    "MenuTrigger",
    {
      args: Schema.Struct({
        menu: Schema.Literals(["pageTheme", "codeTheme"]),
        open: Schema.Boolean,
        // The list's own id, when a surface paints the same menu twice.
        slot: Schema.String.pipe(Schema.optionalKey),
      }),
    },
    (node: HTMLElement, args, changes) =>
      // The mount's own args are the first value, so a trigger mounted closed
      // still runs its listener once.
      Stream.concat(Stream.make(args), changes).pipe(
        Stream.switchMap((current) =>
          current.open
            ? Stream.empty
            : Stream.callback<Msg>((queue) =>
                Effect.acquireRelease(
                  Effect.sync(() =>
                    installMenuTrigger(node, (request) =>
                      deliver(queue, on, messageOf("menu", current.menu, request, current.slot)),
                    ),
                  ),
                  (release) => Effect.sync(release),
                ),
              ),
        ),
      ),
  );

/** One open layer: focus in, the list's active row, and the shared dismissal. */
export const layerWatchFor = <Msg>(on: LayerOn<Msg>) =>
  Mount.makeStream(
    "LayerWatch",
    {
      args: Schema.Struct({
        kind: Schema.Literals(["menu", "panel", "issues"]),
        menu: Schema.NullOr(Schema.Literals(["pageTheme", "codeTheme"])),
        open: Schema.Boolean,
        active: Schema.Finite,
        count: Schema.Finite,
        values: Schema.Array(Schema.String),
        trigger: Schema.String,
      }),
    },
    (node: HTMLElement, args, changes) =>
      Stream.concat(Stream.make(args), changes).pipe(
        Stream.switchMap((current) =>
          current.open
            ? Stream.callback<Msg>((queue) =>
                Effect.acquireRelease(
                  Effect.sync(() => {
                    focusLayer(node, current.kind);
                    if (current.kind === "menu") scrollActiveOption(node);
                    return installLayerWatch({
                      node,
                      kind: current.kind,
                      trigger: current.trigger,
                      active: current.active,
                      count: current.count,
                      values: current.values,
                      onRequest: (request) =>
                        deliver(queue, on, messageOf(current.kind, current.menu, request)),
                    });
                  }),
                  (release) => Effect.sync(release),
                ),
              )
            : Stream.empty,
        ),
      ),
  );

/** One rail request, as the event the region's update answers. */
const railMessageOf = (request: RailRequest): RailEvent =>
  Match.value(request).pipe(
    Match.discriminator("type")("key", (current) =>
      ViewEventSchema.RailKeyPressed({ key: current.key }),
    ),
    Match.discriminator("type")("focus", (current) =>
      ViewEventSchema.RailFocused({ id: current.id }),
    ),
    Match.discriminator("type")("navigate", (current) =>
      ViewEventSchema.RailNavigated({ id: current.id }),
    ),
    Match.exhaustive,
  );

/**
 * The rail's own mount: its keys, its roving focus and the reading line's
 * measurement, installed on the nav while it renders. The update owns the
 * arithmetic and the scroll; this mount only turns the page's events into
 * messages, and a changed outline restarts both watchers.
 */
export const railWatchFor = <Msg>(on: (event: RailEvent) => Msg) =>
  Mount.makeStream(
    "RailWatch",
    {
      args: Schema.Struct({
        entries: Schema.Array(
          Schema.Struct({ id: Schema.String, text: Schema.String, level: Schema.Finite }),
        ),
      }),
    },
    (node: HTMLElement, args, changes) =>
      Stream.concat(Stream.make(args), changes).pipe(
        Stream.switchMap((current) =>
          Stream.callback<Msg>((queue) =>
            Effect.acquireRelease(
              Effect.sync(() => {
                const releaseKeys = installRailKeys(node, (request) =>
                  deliver(queue, on, railMessageOf(request)),
                );
                const releaseActive = watchRailActive(current.entries, (id) =>
                  deliver(queue, on, ViewEventSchema.RailActive({ id })),
                );
                return () => {
                  releaseKeys();
                  releaseActive();
                };
              }),
              (release) => Effect.sync(release),
            ),
          ),
        ),
      ),
  );

/**
 * One modal sheet's own rules, installed while it is open: focus in, Escape,
 * the tab order's two edges, and the trigger's focus back on release. The two
 * requests are the sheet's only effects, and both are events the region owns.
 */
export const sheetWatchFor = <Msg>(on: (event: SheetEvent) => Msg) =>
  Mount.makeStream(
    "SheetWatch",
    {
      args: Schema.Struct({
        open: Schema.Boolean,
        trigger: Schema.String,
      }),
    },
    (node: HTMLElement, args, changes) =>
      Stream.concat(Stream.make(args), changes).pipe(
        Stream.switchMap((current) =>
          current.open
            ? Stream.callback<Msg>((queue) =>
                Effect.acquireRelease(
                  Effect.sync(() =>
                    installSheet({
                      section: node,
                      trigger: current.trigger,
                      onDismiss: () => deliver(queue, on, ViewEventSchema.ExportDismissed()),
                    }),
                  ),
                  (release) => Effect.sync(release),
                ),
              )
            : Stream.empty,
        ),
      ),
  );
