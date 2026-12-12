// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui's schema entry is @stability unstable API: the views' events are their own.
/**
 * The events a view emits. A view names its own controls' intents here and
 * takes one `on` function, so it never imports a region's message union. Each
 * region maps an event to the one message it declares, and no module above the
 * views holds a page-wide union.
 */
import { EXPORT_FORMATS } from "@mdv/core/protocol";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { SlotsSchema } from "../model.ts";

export const ViewEventSchema = UiSchema.TaggedEnum({
  // The chrome's own: one panel slot, one modal sheet, three toggles.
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
  // row the keyboard moved to, the measured placement, and a choice.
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
  // section the reading line measured, and a row's navigation intent.
  RailKeyPressed: { key: Schema.String },
  RailFocused: { id: Schema.NullOr(Schema.String) },
  RailActive: { id: Schema.NullOr(Schema.String) },
  RailNavigated: { id: Schema.String },
  // What the page's own write functions answered with.
  PageThemeSet: { slots: SlotsSchema },
  CodeThemeSet: { light: Schema.String, dark: Schema.String },
});

export type ViewEvent = typeof ViewEventSchema.Type;

/** The events one view can emit: each view names its own subset. */
export type ToolbarEvent = Extract<
  ViewEvent,
  {
    _tag:
      | "ModeToggled"
      | "LineNumbersToggled"
      | "IssuesToggled"
      | "InspectorToggled"
      | "ExportOpened";
  }
>;

export type PanelEvent = Extract<
  ViewEvent,
  {
    _tag:
      | "MenuOpened"
      | "MenuClosed"
      | "MenuMoved"
      | "MenuChosen"
      | "MenuPlaced"
      | "PresetChanged"
      | "ChromeClosed"
      | "ChromeDismissed";
  }
>;

export type IssuesEvent = Extract<ViewEvent, { _tag: "ChromeClosed" | "ChromeDismissed" }>;

export type RailEvent = Extract<
  ViewEvent,
  { _tag: "RailKeyPressed" | "RailFocused" | "RailActive" | "RailNavigated" }
>;

export type SheetEvent = Extract<
  ViewEvent,
  { _tag: "ExportFormatChosen" | "ExportConfirmed" | "ExportDismissed" }
>;
