// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui/html is @stability unstable API: this module paints the toolbar.
/**
 * The toolbar's trailing edge: two quick toggles, the issues trigger while
 * something did not expand, and the settings trigger. The shape, the class
 * spellings and the accessible names are the contract's, and the glyphs
 * come from `icons.ts`.
 *
 * The export button is the page's one primary, and it exists only while the
 * session reports that a destination can be derived: a control that opens
 * nothing is a dead button, not parity.
 */
import type { Html } from "effect/ui/html";

import { buttonView, countBadge, iconButton, skipLink, statusRegion } from "../controls.ts";
import type { Model } from "../model.ts";
import { ViewEventSchema, type ToolbarEvent } from "./events.ts";
import { glyph } from "./icons.ts";

/** The toolbar's own facts, as its region reads them. */
export type ToolbarState = {
  readonly identity: Model["identity"];
  readonly view: Pick<Model["view"], "colorMode">;
  readonly states: Pick<Model["states"], "chrome" | "lineNumbers" | "exporting">;
  readonly export: Pick<Model["export"], "canExport">;
};

/** The toolbar sends the intent a control names; the region owns the message. */
export type ToolbarOn<Msg> = (event: ToolbarEvent) => Msg;

export type ToolbarInput<Msg> = {
  /** The state the bar paints, from its region's atoms. */
  readonly model: ToolbarState;
  /** How many reasons did not expand; the trigger is absent at zero. */
  readonly issues: number;
  /** True while a modal sheet owns the page, so the bar leaves the tab order. */
  readonly inactive: boolean;
  readonly on: ToolbarOn<Msg>;
  /** The page's one polite sentence, painted inside the banner landmark. */
  readonly status: string | null;
};

/** The dark-mode glyph: both stay mounted, so the exchange turns in place. */
const modeIcon = <Msg>(h: Html.H<Msg>, mode: "light" | "dark") =>
  h.span
    .attr("class", "mdv-mode-icon")
    .attr("data-mode-icon", mode === "dark" ? "moon" : "sun")
    .children(
      glyph(h, "sun", { "data-mode-glyph": "sun" }),
      glyph(h, "moon", { "data-mode-glyph": "moon" }),
    );

export const toolbarView = <Msg>(h: Html.H<Msg>, input: ToolbarInput<Msg>) => {
  const { model } = input;
  const panelOpen = model.states.chrome === "settings" && !input.inactive;
  const dark = model.view.colorMode === "dark";

  return (
    h.header
      .attr("class", "mdv-toolbar")
      .attr("role", "banner")
      // A modal sheet owns the page, so the bar leaves the tab order entirely.
      .attr("inert", input.inactive ? "" : undefined)
      .children(
        skipLink(h),
        h.div
          .attr("class", "mdv-toolbar__group mdv-toolbar__identity")
          .children(
            model.identity.heading === null
              ? null
              : h.h1.attr("class", "preview-title").children(model.identity.heading),
            model.identity.fileName === null
              ? null
              : h.span.attr("class", "preview-file-name").children(model.identity.fileName),
          ),
        h.div.attr("class", "mdv-toolbar__group mdv-toolbar__actions").children(
          // The scheme toggle states which appearance is on, not which is next.
          iconButton(h, {
            label: "Dark mode",
            title: dark ? "Use light appearance" : "Use dark appearance",
            pressed: dark,
            children: [modeIcon(h, model.view.colorMode)],
            on: input.on(ViewEventSchema.ModeToggled()),
          }),
          iconButton(h, {
            label: "Line numbers",
            title: "Line numbers",
            pressed: model.states.lineNumbers,
            children: [glyph(h, "hash")],
            on: input.on(ViewEventSchema.LineNumbersToggled()),
          }),
          input.issues === 0
            ? null
            : iconButton(h, {
                label: `Issues, ${String(input.issues)}`,
                title: "Issues",
                controls: "preview-issues",
                expanded: model.states.chrome === "issues" && !input.inactive,
                data: { "data-issues-toggle": "true" },
                children: [glyph(h, "alert"), countBadge(h, input.issues)],
                on: input.on(ViewEventSchema.IssuesToggled()),
              }),
          iconButton(h, {
            label: "Settings",
            title: "Settings",
            controls: "preview-panel",
            expanded: panelOpen,
            data: { "data-inspector-toggle": "true" },
            children: [glyph(h, "panel")],
            on: input.on(ViewEventSchema.InspectorToggled()),
          }),
          // The one primary: a sheet opens over the page, so it says so.
          model.export.canExport
            ? buttonView(h, {
                variant: "primary",
                children: "Export",
                hasPopup: "dialog",
                controls: "preview-export",
                expanded: model.states.exporting,
                data: { "data-export-toggle": "true" },
                on: input.on(ViewEventSchema.ExportOpened()),
              })
            : null,
        ),
        // The page's one live region: inside the banner landmark, as today.
        statusRegion(h, input.status),
      )
  );
};
