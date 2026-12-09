// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: a layer's mount is how the port hears the page.
/**
 * The two mounts the chrome needs, so the page's keyboard, pointer and
 * placement rules live beside the element they belong to rather than in a view
 * or in the update. `infrastructure.ts` owns every DOM contact; these mounts
 * map its plain requests to the frame's messages.
 *
 * The trigger mount runs while a list is closed (an arrow opens it), and the
 * layer mount runs while a layer is open: focus in, the active row's scroll,
 * Escape, a press outside and focus leaving are one installation for both the
 * panels and the lists.
 */
import { Cause, Effect, Queue, Schema, Stream } from "effect";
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
import { FrameMessage } from "../messages.ts";
import type { MenuName } from "../model.ts";

/** One layer's kind: a list, the settings panel, or the issues card. */
type LayerKind = "menu" | "panel" | "issues";

/** One request, as the message the frame's update answers. */
const messageOf = (
  kind: LayerKind,
  menu: MenuName | null,
  request: LayerRequest,
  slot?: string,
): FrameMessage | null => {
  // One return, so the shape is a value rather than five exits: the switch
  // assigns, and the type checker still refuses a request left unanswered.
  let message: FrameMessage | null;
  switch (request.type) {
    case "dismiss":
    case "close":
      message =
        kind === "menu"
          ? FrameMessage.MenuClosed({ returnFocus: request.returnFocus })
          : FrameMessage.ChromeDismissed({ returnFocus: request.returnFocus });
      break;
    case "open":
      message =
        menu === null
          ? null
          : FrameMessage.MenuOpened({
              menu,
              active: request.active,
              ...(slot === undefined ? {} : { slot }),
            });
      break;
    case "move":
      message = FrameMessage.MenuMoved({ index: request.index });
      break;
    case "choose":
      message = FrameMessage.MenuChosen({ value: request.value });
      break;
    case "place":
      message = FrameMessage.MenuPlaced(request.placement);
      break;
  }
  return message;
};

/** One request's message, offered into the mount's own queue. */
const offer = (
  queue: Queue.Queue<FrameMessage, Cause.Done>,
  message: FrameMessage | null,
): void => {
  if (message !== null) Queue.offerUnsafe(queue, message);
};

/** The trigger's own keys: an arrow opens the list at its selected row. */
export const MenuTrigger = Mount.makeStream(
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
          : Stream.callback<FrameMessage>((queue) =>
              Effect.acquireRelease(
                Effect.sync(() =>
                  installMenuTrigger(node, (request) =>
                    offer(queue, messageOf("menu", current.menu, request, current.slot)),
                  ),
                ),
                (release) => Effect.sync(release),
              ),
            ),
      ),
    ),
);

/** One open layer: focus in, the list's active row, and the shared dismissal. */
export const LayerWatch = Mount.makeStream(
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
          ? Stream.callback<FrameMessage>((queue) =>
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
                      offer(queue, messageOf(current.kind, current.menu, request)),
                  });
                }),
                (release) => Effect.sync(release),
              ),
            )
          : Stream.empty,
      ),
    ),
);

/** One rail request, as the message the frame's update answers. */
const railMessageOf = (request: RailRequest): FrameMessage => {
  let message: FrameMessage;
  switch (request.type) {
    case "key":
      message = FrameMessage.RailKeyPressed({ key: request.key });
      break;
    case "focus":
      message = FrameMessage.RailFocused({ id: request.id });
      break;
    case "navigate":
      message = FrameMessage.RailNavigated({ id: request.id });
      break;
  }
  return message;
};

/**
 * The rail's own mount: its keys, its roving focus and the reading line's
 * measurement, installed on the nav while it renders. The update owns the
 * arithmetic and the scroll; this mount only turns the page's events into
 * messages, and a changed outline restarts both watchers.
 */
export const RailWatch = Mount.makeStream(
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
        Stream.callback<FrameMessage>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const releaseKeys = installRailKeys(node, (request) =>
                offer(queue, railMessageOf(request)),
              );
              const releaseActive = watchRailActive(current.entries, (id) =>
                offer(queue, FrameMessage.RailActive({ id })),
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
 * requests are the sheet's only effects, and both are messages the frame's
 * update answers.
 */
export const SheetWatch = Mount.makeStream(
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
          ? Stream.callback<FrameMessage>((queue) =>
              Effect.acquireRelease(
                Effect.sync(() =>
                  installSheet({
                    section: node,
                    trigger: current.trigger,
                    onDismiss: () => offer(queue, FrameMessage.ExportDismissed()),
                  }),
                ),
                (release) => Effect.sync(release),
              ),
            )
          : Stream.empty,
      ),
    ),
);
