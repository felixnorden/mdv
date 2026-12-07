// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: asking the runtime to run the write is the experiment.
/**
 * The frame's side effects, as Commands: pure data the update returns, run after
 * the transition is applied. Both write through `infrastructure.ts`, which owns
 * the only direct document contact in the ported subtree, so no view grows one.
 *
 * Neither Command reports back. What a reader sees after a toggle is the next
 * render, and the stored choice is the page's own memory, not the model's.
 */
import { Effect, Schema } from "effect";
import { Command, Component } from "effect/ui";

import { writeAxes, writeLineNumbers } from "./infrastructure.ts";
import { ViewSchema } from "./model.ts";

/** The root's four axes and their two stored presets, in one write. */
export const WriteAxes = Command.make("WriteAxes", { args: { view: ViewSchema } }, ({ view }) =>
  Effect.sync(() =>
    writeAxes(view, { storage: window.sessionStorage, root: document.documentElement }),
  ).pipe(Effect.as(Component.noop)),
);

/** The display's one stored flag. */
export const WriteLineNumbers = Command.make(
  "WriteLineNumbers",
  { args: { on: Schema.Boolean } },
  ({ on }) =>
    Effect.sync(() => writeLineNumbers(on, window.sessionStorage)).pipe(Effect.as(Component.noop)),
);
