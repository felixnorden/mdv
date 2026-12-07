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
  scrollActiveOption,
  type LayerRequest,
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
): FrameMessage | null => {
  switch (request.type) {
    case "dismiss":
    case "close":
      return kind === "menu"
        ? FrameMessage.MenuClosed({ returnFocus: request.returnFocus })
        : FrameMessage.ChromeDismissed({ returnFocus: request.returnFocus });
    case "open":
      return menu === null ? null : FrameMessage.MenuOpened({ menu, active: request.active });
    case "move":
      return FrameMessage.MenuMoved({ index: request.index });
    case "choose":
      return FrameMessage.MenuChosen({ value: request.value });
    case "place":
      return FrameMessage.MenuPlaced(request.placement);
  }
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
                    offer(queue, messageOf("menu", current.menu, request)),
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
