// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui/html is @stability unstable API: the export sheet is the ported chrome.
/**
 * The export sheet: one modal dialog over a scrim, a head with its title and
 * its close control, and a body with two faces — the idle format pair, the
 * derived destination and the two ways out, or one determinate bar with the
 * exporter's stage while a request is in flight. Both faces are today's sheet's,
 * so the two arms paint the same control while a file is written.
 *
 * The node stays mounted while closed, as today's sheet does, so the toolbar's
 * `aria-controls` always resolves. The sheet's own keyboard and focus rules are
 * `infrastructure.ts`'s, installed while it is open; this module paints only.
 */
import type { ExportStage } from "@mdv/core/protocol";
import { Array as Arr, Number as Num } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { destinationLine } from "../export-destination.ts";
import { stageSentence } from "../export-copy.ts";
import type { ExportFormat } from "../store.ts";
import { ICON_BUTTON_CLASS, buttonView, iconButton, segmentedView } from "../controls.ts";
import { ViewEventSchema, type SheetEvent } from "./events.ts";
import { glyph } from "./icons.ts";
import type { SheetWatchMount } from "./layers.ts";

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

/** The bar's value before the first progress frame, as today's sheet says it. */
const STARTING = "Starting…";

/** One exporter stage, or the starting sentence before the first frame. */
const stageText = (stage: ExportStage | null): string =>
  stage === null ? STARTING : stageSentence(stage);

const clampFraction = Num.clamp({ minimum: 0, maximum: 1 });

/** Clamp one fraction to a whole percent, as today's bar states its value. */
const percentageOf = (fraction: number): number => Math.round(clampFraction(fraction) * 100);

/** The bar's own record: the exporter's stage and the fraction it reported. */
export type ExportProgress = { readonly stage: ExportStage; readonly fraction: number };

/**
 * One determinate bar. It carries no live region: progress is not news, and a
 * screen reader would read every frame. The stage is the bar's value text.
 */
const progressView = <Msg>(h: Html.H<Msg>, progress: ExportProgress | null): View.Content<Msg> => {
  const percentage = progress === null ? 0 : percentageOf(progress.fraction);
  const valueText = stageText(progress?.stage ?? null);
  return h.div
    .attr("class", "mdv-progress")
    .attrs({
      role: "progressbar",
      "aria-label": "Export",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(percentage),
      "aria-valuetext": valueText,
      style: `--progress:${percentage}%`,
    })
    .children(h.span);
};

export type ExportViewInput<Msg> = {
  readonly open: boolean;
  /** The sheet's own id; a second sheet on one page (the specimen) names its own. */
  readonly id?: string;
  /**
   * False when no page sits behind the sheet, as in the specimen's frames: the
   * scrim is absent and the sheet's own focus, Escape and scroll rules are not
   * installed, because there is no modal to own.
   */
  readonly scrim?: boolean;
  readonly format: ExportFormat;
  /** The displayed name only; this arm never derives a destination path. */
  readonly fileName: string | null;
  /** A request is in flight: the running body replaces the idle one. */
  readonly running: boolean;
  /** Between a cancel press and its frame: both ways out wait. */
  readonly cancelling: boolean;
  readonly progress: ExportProgress | null;
  readonly on: (event: SheetEvent) => Msg;
  /** The sheet's own mount, made for the region's messages. */
  readonly sheetWatch: SheetWatchMount<Msg>;
};

/** One request's body: the bar, the stage and the one way out. */
const runningBody = <Msg>(h: Html.H<Msg>, input: ExportViewInput<Msg>): View.Content<Msg> =>
  h.div.attr("class", "mdv-export__body mdv-export__body--running").children(
    progressView(h, input.progress),
    h.p.attr("class", "mdv-export__stage").children(stageText(input.progress?.stage ?? null)),
    h.div.attr("class", "mdv-export__actions").children(
      buttonView(h, {
        variant: "secondary",
        children: "Cancel",
        on: input.on(ViewEventSchema.ExportDismissed()),
        ...(input.cancelling ? { disabled: true } : {}),
      }),
    ),
  );

/** The idle body: the format pair, the destination and the two ways out. */
const idleBody = <Msg>(h: Html.H<Msg>, input: ExportViewInput<Msg>): View.Content<Msg> =>
  h.div.attr("class", "mdv-export__body mdv-export__body--idle").children(
    segmentedView(h, {
      label: "Format",
      value: input.format,
      data: {},
      disabled: input.cancelling,
      options: Arr.map(FORMATS, (format) => ({
        value: format.value,
        label: format.label,
        content: format.label,
      })),
      on: (value) =>
        input.on(ViewEventSchema.ExportFormatChosen({ format: value === "html" ? "html" : "pdf" })),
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
        on: input.on(ViewEventSchema.ExportDismissed()),
        ...(input.cancelling ? { disabled: true } : {}),
      }),
      buttonView(h, {
        variant: "primary",
        children: "Done",
        on: input.on(ViewEventSchema.ExportConfirmed()),
        ...(input.cancelling ? { disabled: true } : {}),
      }),
    ),
  );

/**
 * The scrim, painted by the page beside the sheet: it exists only while the
 * sheet is open, because a closed sheet behind a scrim would block the page.
 * It is a sibling of the sheet, as today, not a wrapper around it.
 */
export const scrimView = <Msg>(
  h: Html.H<Msg>,
  input: { readonly open: boolean; readonly on: (event: SheetEvent) => Msg },
): View.Content<Msg> | null =>
  input.open
    ? h.button
        .attrs({
          type: "button",
          "aria-label": "Close Export",
          tabindex: "-1",
        })
        .attr("class", "mdv-scrim")
        .on("click", input.on(ViewEventSchema.ExportDismissed()))
    : null;

/** The sheet alone, one node: the page paints the scrim as its sibling. */
export const sheetView = <Msg>(h: Html.H<Msg>, input: ExportViewInput<Msg>): View.Content<Msg> => {
  const id = input.id ?? EXPORT_ID;
  const titleId = `${id}-title`;
  const scrim = input.scrim ?? true;
  return h.section
    .attrs({
      id,
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId,
      "data-state": input.open ? "open" : "closed",
      hidden: input.open ? undefined : "",
    })
    .attr("class", "mdv-sheet mdv-export")
    .onMount(input.sheetWatch({ open: input.open && scrim, trigger: EXPORT_TOGGLE }))
    .children(
      h.div.attr("class", "mdv-export__head").children(
        h.h2.attr("class", "mdv-export__title").attr("id", titleId).children("Export"),
        iconButton(h, {
          label: "Close",
          // The head's own class joins the recipe, as today's control does.
          class: `${ICON_BUTTON_CLASS} mdv-export__close mdv-sheet__close`,
          data: { "data-sheet-close": "true" },
          children: [glyph(h, "close")],
          on: input.on(ViewEventSchema.ExportDismissed()),
        }),
      ),
      input.running ? runningBody(h, input) : idleBody(h, input),
    );
};

/**
 * The scrim and the sheet, in today's order: the two nodes the page's shell
 * spreads, so neither is wrapped.
 */
export const exportView = <Msg>(
  h: Html.H<Msg>,
  input: ExportViewInput<Msg>,
): readonly (View.Content<Msg> | null)[] => [
  (input.scrim ?? true) ? scrimView(h, { open: input.open, on: input.on }) : null,
  sheetView(h, input),
];
