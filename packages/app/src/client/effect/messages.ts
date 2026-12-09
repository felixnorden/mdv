// @effect-diagnostics unstableApiUsage:off
// effect/ui's schema entry is @stability unstable API: the port's message enum is its own.
/**
 * The frame's messages, in their own module so a view can name one without
 * importing the component that owns the update. Two carry a fact from the
 * socket; the rest are the chrome's own.
 */
import { EXPORT_FORMATS } from "@mdv/core/protocol";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { SessionAppearanceSchema, SlotsSchema } from "./model.ts";

export const FrameMessage = UiSchema.TaggedEnum({
  ConnectionOpened: {},
  // A close is a fact too: today's page closes the sheet, counts the attempt
  // and clears the count on the next frame. The counter is the arm's own state,
  // so the message carries nothing.
  ConnectionClosed: {},
  // A wire frame arrives already folded: the ingest edge ran the shared reducer
  // once and the reader hands the document it produced, so the frame paints
  // what the edge wrote instead of folding a second time. A session's axes were
  // resolved by the environment into `appearanceAtom`, and the reader hands
  // that answer on so the frame paints it in the same render.
  Received: {
    message: Schema.Any,
    document: Schema.Any,
    appearance: Schema.NullOr(SessionAppearanceSchema).pipe(Schema.optionalKey),
  },
  // The chrome's own messages: one panel slot, one modal sheet, three toggles.
  InspectorToggled: {},
  IssuesToggled: {},
  ChromeClosed: {},
  // A shared dismissal: Escape, a press outside or focus leaving the layer,
  // with the focus decision the page's own rule made at the event.
  ChromeDismissed: { returnFocus: Schema.Boolean },
  // The sheet: the trigger opens it, a segment picks a format, and the two ways
  // out. Confirm carries nothing: the Command sends the format the Model holds.
  ExportOpened: {},
  ExportFormatChosen: { format: Schema.Literals(EXPORT_FORMATS) },
  ExportConfirmed: {},
  ExportDismissed: {},
  LineNumbersToggled: {},
  ModeToggled: {},
  // One preset axis, carried by the control that moved it.
  PresetChanged: { axis: Schema.Literals(["width", "scale"]), value: Schema.String },
  // The Appearance group's two lists: which one opened at what row, the active
  // row the keyboard moved to, the measured placement, and a choice. `slot`
  // names the list element when one surface paints the same menu twice, which
  // only the specimen does (the inspector card and the specification section);
  // the panel has one of each, so it leaves the field out.
  MenuOpened: {
    menu: Schema.Literals(["pageTheme", "codeTheme"]),
    active: Schema.Finite,
    slot: Schema.String.pipe(Schema.optionalKey),
  },
  MenuClosed: { returnFocus: Schema.Boolean },
  MenuMoved: { index: Schema.Finite },
  MenuPlaced: { top: Schema.Finite, left: Schema.Finite, width: Schema.Finite },
  MenuChosen: { value: Schema.String },
  // The rail: one of its four keys, the row focus landed on (or left), the
  // section the reading line measured, and a row's navigation intent. The
  // navigation travels as a message so the scroll is a Command, never a handler.
  RailKeyPressed: { key: Schema.String },
  RailFocused: { id: Schema.NullOr(Schema.String) },
  RailActive: { id: Schema.NullOr(Schema.String) },
  RailNavigated: { id: Schema.String },
  // What the page's own write functions answered with: the remembered slots and
  // the display's two ids, fed back so the update can paint and persist them.
  PageThemeSet: { slots: SlotsSchema },
  CodeThemeSet: { light: Schema.String, dark: Schema.String },
});

export type FrameMessage = typeof FrameMessage.Type;
