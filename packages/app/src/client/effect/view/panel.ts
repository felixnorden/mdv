// @effect-diagnostics unstableApiUsage:off
// effect/ui is @stability unstable API: the inspector panel is the ported chrome.
/**
 * The inspector panel: one dialog under the toolbar, a head with its title and
 * its close control, and one section per group of settings.
 *
 * The panel is a dialog in the accessibility tree, not a modal: it does not own
 * the page, so the reader keeps reading while it is open. That is why it is
 * `hidden` when closed rather than unmounted — `aria-controls` stays resolvable
 * and the trigger's relation never dangles.
 *
 * The ids are the port's own. A generated id per render would break the
 * relation between `aria-labelledby` and the heading across a re-render, which
 * is the one thing the browser assertion checks.
 */
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { FrameMessage } from "../messages.ts";
import type { Model } from "../model.ts";
import {
  ICON_BUTTON_CLASS,
  dropdownView,
  groupView,
  iconButton,
  segmentedView,
} from "../controls.ts";
import { SCALE_GLYPHS, SCALE_LABELS, WIDTH_GLYPHS, WIDTH_LABELS } from "../../presets.ts";
import { optionsForMode } from "../../display.ts";
import { pageThemesFor } from "../../page-theme.ts";
import { SCALE_PRESETS, WIDTH_PRESETS } from "../../view-presets.ts";
import { reasonPhrase } from "@mdv/core/protocol";

import type { DiagnosticsView } from "../../diagnostics.ts";
import { glyph, widthGlyph } from "./icons.ts";
import { LayerWatch, MenuTrigger } from "./layers.ts";

/** The panel's own ids: stable, and named after what they label. */
export const PANEL_ID = "preview-panel";
export const PANEL_TITLE_ID = "preview-panel-title";
export const APPEARANCE_GROUP_ID = "preview-panel-appearance";
export const READING_GROUP_ID = "preview-panel-reading";

/** The issues card's own ids, and the trigger that dismisses back to it. */
export const ISSUES_ID = "preview-issues";
export const ISSUES_TITLE_ID = "preview-issues-title";
export const ISSUES_TOGGLE = "[data-issues-toggle]";

/** The trigger a dismissed settings panel returns focus to. */
export const INSPECTOR_TOGGLE = "[data-inspector-toggle]";

/** The two lists' stable ids: the list, each row and the trigger read from one. */
export const PAGE_THEME_MENU_ID = "preview-page-theme";
export const CODE_THEME_MENU_ID = "preview-code-theme";

/** The trigger one list returns focus to, by the menu's own name. */
export const menuTriggerSelector = (menu: "pageTheme" | "codeTheme"): string =>
  `#${menu === "pageTheme" ? PAGE_THEME_MENU_ID : CODE_THEME_MENU_ID}-trigger`;

/**
 * The Appearance group: two dropdowns, the page pair and the code pair, over
 * the mode the page paints. Each list opens under its trigger and closes back
 * to it, as today's control does; the mount owns the page's own rules.
 */
export const appearanceGroup = (h: Html.H<FrameMessage>, model: Model) => {
  const mode = model.view.colorMode;
  const pageOptions = pageThemesFor(mode).map((theme) => ({
    value: theme.name,
    label: theme.label,
  }));
  const codeOptions = optionsForMode(mode).map((option) => ({
    value: option.id,
    label: option.label,
  }));
  const open = model.menu.open;
  return groupView(h, {
    id: APPEARANCE_GROUP_ID,
    title: "Appearance",
    children: [
      dropdownView(h, {
        label: "Page theme",
        id: PAGE_THEME_MENU_ID,
        value: model.view.pageTheme,
        options: pageOptions,
        data: { "data-page-theme-select": mode },
        open: open === "pageTheme",
        active: model.menu.active,
        placement: open === "pageTheme" ? model.menu.placement : null,
        onOpen: (active) => FrameMessage.MenuOpened({ menu: "pageTheme", active }),
        onClose: (returnFocus) => FrameMessage.MenuClosed({ returnFocus }),
        onMove: (index) => FrameMessage.MenuMoved({ index }),
        onChoose: (value) => FrameMessage.MenuChosen({ value }),
        triggerMount: MenuTrigger({ menu: "pageTheme", open: open === "pageTheme" }),
        layerMount: LayerWatch({
          kind: "menu",
          menu: "pageTheme",
          open: open === "pageTheme",
          active: model.menu.active,
          count: pageOptions.length,
          values: pageOptions.map((option) => option.value),
          trigger: menuTriggerSelector("pageTheme"),
        }),
      }),
      dropdownView(h, {
        label: "Code theme",
        id: CODE_THEME_MENU_ID,
        value: model.code[mode],
        options: codeOptions,
        data: { "data-theme-select": mode },
        open: open === "codeTheme",
        active: model.menu.active,
        placement: open === "codeTheme" ? model.menu.placement : null,
        onOpen: (active) => FrameMessage.MenuOpened({ menu: "codeTheme", active }),
        onClose: (returnFocus) => FrameMessage.MenuClosed({ returnFocus }),
        onMove: (index) => FrameMessage.MenuMoved({ index }),
        onChoose: (value) => FrameMessage.MenuChosen({ value }),
        triggerMount: MenuTrigger({ menu: "codeTheme", open: open === "codeTheme" }),
        layerMount: LayerWatch({
          kind: "menu",
          menu: "codeTheme",
          open: open === "codeTheme",
          active: model.menu.active,
          count: codeOptions.length,
          values: codeOptions.map((option) => option.value),
          trigger: menuTriggerSelector("codeTheme"),
        }),
      }),
    ],
  });
};

const scaleGlyph = (preset: "small" | "normal" | "large") =>
  `preview-scale-glyph preview-scale-glyph--${preset}`;

/** The Reading group: the two preset axes, each one pressed segment. */
export const readingGroup = (h: Html.H<FrameMessage>, model: Model) =>
  groupView(h, {
    id: READING_GROUP_ID,
    title: "Reading",
    children: [
      segmentedView(h, {
        label: "Reading width",
        value: model.view.width,
        data: { "data-preset-axis": "width" },
        options: WIDTH_PRESETS.map((preset) => ({
          value: preset,
          label: WIDTH_LABELS[preset],
          content: widthGlyph(h, WIDTH_GLYPHS[preset]),
        })),
        on: (value) => FrameMessage.PresetChanged({ axis: "width", value }),
      }),
      segmentedView(h, {
        label: "Font scale",
        value: model.view.scale,
        data: { "data-preset-axis": "scale" },
        options: SCALE_PRESETS.map((preset) => ({
          value: preset,
          label: SCALE_LABELS[preset],
          content: h.span.attr("class", scaleGlyph(preset)).children(SCALE_GLYPHS[preset]),
        })),
        on: (value) => FrameMessage.PresetChanged({ axis: "scale", value }),
      }),
    ],
  });

/**
 * The panel. The head's close control is an icon button by recipe, so a reader
 * hears "Close" and the panel stays open until a message says otherwise.
 */
export const panelView = (h: Html.H<FrameMessage>, input: { readonly model: Model }) =>
  panelShell(h, {
    open: panelOpen(input.model),
    children: [appearanceGroup(h, input.model), readingGroup(h, input.model)],
  });

/** The issues card's lines, in today's order and words, from one derivation. */
const issueLines = (h: Html.H<FrameMessage>, view: DiagnosticsView) => [
  ...view.documentLines.map((line) =>
    h.p.attr("class", "mdv-issues__line").children(`${reasonPhrase(line.reason, line.known)}.`),
  ),
  ...view.lines.map((line) =>
    h.p
      .attr("class", "mdv-issues__line")
      .children(`${reasonPhrase(line.reason)} (${String(line.count)})`),
  ),
  ...view.identityLines.map((line) =>
    h.p
      .attr("class", "mdv-issues__line")
      .children(`${line.raw} (${line.kind}): ${reasonPhrase(line.reason)}.`),
  ),
];

/** The issues card: the same panel recipe under its own heading and trigger. */
export const issuesCardView = (
  h: Html.H<FrameMessage>,
  input: { readonly model: Model; readonly view: DiagnosticsView },
) =>
  panelShell(h, {
    open: issuesOpen(input.model),
    kind: "issues",
    id: ISSUES_ID,
    title: "Issues",
    titleId: ISSUES_TITLE_ID,
    trigger: ISSUES_TOGGLE,
    children: issueLines(h, input.view),
  });

/**
 * The panel's frame alone: the dialog, its head and its close control. Split
 * from the groups so a test can compare the frame against React's own with no
 * children in either arm.
 */
export const panelShell = (
  h: Html.H<FrameMessage>,
  input: {
    readonly open: boolean;
    readonly children: readonly (View.Content<FrameMessage> | null)[];
    readonly kind?: "panel" | "issues";
    readonly id?: string;
    readonly title?: string;
    readonly titleId?: string;
    readonly trigger?: string;
  },
) => {
  const { open } = input;
  const id = input.id ?? PANEL_ID;
  const title = input.title ?? "Settings";
  const titleId = input.titleId ?? PANEL_TITLE_ID;
  const trigger = input.trigger ?? INSPECTOR_TOGGLE;
  // The layer's own watch: focus in, Escape, a press outside and focus leaving
  // are the same installation as a list's, so the two never disagree.
  const mounted = h.div
    .attrs({
      id,
      role: "dialog",
      "aria-labelledby": titleId,
      "data-state": open ? "open" : "closed",
      hidden: open ? undefined : "",
    })
    .attr("class", "mdv-inspector")
    .onMount(
      LayerWatch({
        kind: input.kind ?? "panel",
        menu: null,
        open,
        active: 0,
        count: 0,
        values: [],
        trigger,
      }),
    );
  return mounted.children(
    h.div.attr("class", "mdv-inspector__head").children(
      h.h2.attr("class", "mdv-inspector__title").attr("id", titleId).children(title),
      iconButton(h, {
        label: "Close",
        // The head's own class joins the recipe, as today's control does.
        class: `${ICON_BUTTON_CLASS} mdv-inspector__close`,
        data: { "data-inspector-close": "true" },
        children: [glyph(h, "close")],
        on: FrameMessage.ChromeClosed(),
      }),
    ),
    ...input.children,
  );
};

/** What the panel reads, so the frame paints it in today's order: last child. */
export const panelOpen = (model: Model): boolean =>
  model.states.chrome === "settings" && !model.states.exporting;

/** The issues card is open under the same one-slot rule as the panel. */
export const issuesOpen = (model: Model): boolean =>
  model.states.chrome === "issues" && !model.states.exporting;
