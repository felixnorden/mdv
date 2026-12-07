// @effect-diagnostics unstableApiUsage:off
// effect/ui/html is @stability unstable API: the export sheet is the ported chrome.
/**
 * The export sheet: one modal dialog over a scrim, a head with its title and
 * its close control, and the idle body — the format pair, the derived
 * destination and the two ways out. It generates nothing: the arm has no
 * exporter, so the running body today's sheet shows while a file is written is
 * absent here, and `Model.export.generation` says so where a reader looks.
 *
 * The node stays mounted while closed, as today's sheet does, so the toolbar's
 * `aria-controls` always resolves. The sheet's own keyboard and focus rules are
 * `infrastructure.ts`'s, installed while it is open; this module paints only.
 */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { destinationLine } from "../../export-destination.ts";
import type { ExportFormat } from "../../store.ts";
import { ICON_BUTTON_CLASS, buttonView, iconButton, segmentedView } from "../controls.ts";
import { FrameMessage } from "../messages.ts";
import { glyph } from "./icons.ts";
import { SheetWatch } from "./layers.ts";

/** The sheet's own ids: stable, so the trigger's relation survives a render. */
export const EXPORT_ID = "preview-export";
export const EXPORT_TITLE_ID = "preview-export-title";

/** The trigger the sheet returns focus to, as today's sheet names it. */
export const EXPORT_TOGGLE = "[data-export-toggle]";

/** The two formats the pair offers, in today's order and with today's names. */
const FORMATS: readonly { readonly value: ExportFormat; readonly label: string }[] = [
  { value: "pdf", label: "PDF" },
  { value: "html", label: "HTML" },
];

export type ExportViewInput = {
  readonly open: boolean;
  readonly format: ExportFormat;
  /** The displayed name only; this arm never derives a destination path. */
  readonly fileName: string | null;
};

/**
 * The scrim and the sheet, in today's order: the scrim exists only while the
 * sheet is open, because a closed sheet behind a scrim would block the page.
 */
export const exportView = (
  h: Html.H<FrameMessage>,
  input: ExportViewInput,
): readonly (View.Content<FrameMessage> | null)[] => [
  input.open
    ? h.button
        .attrs({
          type: "button",
          "aria-label": "Close Export",
          tabindex: "-1",
        })
        .attr("class", "mdv-scrim")
        .on("click", FrameMessage.ExportDismissed())
    : null,
  h.section
    .attrs({
      id: EXPORT_ID,
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": EXPORT_TITLE_ID,
      "data-state": input.open ? "open" : "closed",
      hidden: input.open ? undefined : "",
    })
    .attr("class", "mdv-sheet mdv-export")
    .onMount(SheetWatch({ open: input.open, trigger: EXPORT_TOGGLE }))
    .children(
      h.div.attr("class", "mdv-export__head").children(
        h.h2.attr("class", "mdv-export__title").attr("id", EXPORT_TITLE_ID).children("Export"),
        iconButton(h, {
          label: "Close",
          // The head's own class joins the recipe, as today's control does.
          class: `${ICON_BUTTON_CLASS} mdv-export__close mdv-sheet__close`,
          data: { "data-sheet-close": "true" },
          children: [glyph(h, "close")],
          on: FrameMessage.ExportDismissed(),
        }),
      ),
      h.div.attr("class", "mdv-export__body mdv-export__body--idle").children(
        segmentedView(h, {
          label: "Format",
          value: input.format,
          data: {},
          options: FORMATS.map((format) => ({
            value: format.value,
            label: format.label,
            content: format.label,
          })),
          on: (value) =>
            FrameMessage.ExportFormatChosen({ format: value === "html" ? "html" : "pdf" }),
        }),
        h.p
          .attr("class", "mdv-export__destination")
          .attr("aria-label", "Destination")
          .children(
            input.fileName === null
              ? ""
              : destinationLine({ fileName: input.fileName, format: input.format }),
          ),
        h.div.attr("class", "mdv-export__actions").children(
          buttonView(h, {
            variant: "secondary",
            children: "Cancel",
            on: FrameMessage.ExportDismissed(),
          }),
          buttonView(h, {
            variant: "primary",
            children: "Done",
            on: FrameMessage.ExportConfirmed(),
          }),
        ),
      ),
    ),
];
