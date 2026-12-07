// @effect-diagnostics unstableApiUsage:off
// effect/ui's schema entry is @stability unstable API: the port's message enum is its own.
/**
 * The frame's messages, in their own module so a view can name one without
 * importing the component that owns the update. Two carry a fact from the
 * socket; the rest are the chrome's own.
 */
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

export const FrameMessage = UiSchema.TaggedEnum({
  ConnectionOpened: {},
  Received: { message: Schema.Any },
  // The chrome's own messages: one panel slot, one modal sheet, three toggles.
  InspectorToggled: {},
  IssuesToggled: {},
  ChromeClosed: {},
  ExportOpened: {},
  ExportDismissed: {},
  LineNumbersToggled: {},
  ModeToggled: {},
  // One preset axis, carried by the control that moved it.
  PresetChanged: { axis: Schema.Literals(["width", "scale"]), value: Schema.String },
});

export type FrameMessage = typeof FrameMessage.Type;
