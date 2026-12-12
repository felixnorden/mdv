// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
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
 *
 * The markup is generic over the message: a region passes its own message type
 * and one `on` function, so this module names no page-wide union.
 */
import { Array as Arr } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Model, MenuName } from "../model.ts";
import {
  ICON_BUTTON_CLASS,
  type DropdownOption,
  dropdownView,
  groupView,
  iconButton,
  segmentedView,
} from "../controls.ts";
import { SCALE_GLYPHS, SCALE_LABELS, WIDTH_GLYPHS, WIDTH_LABELS } from "../presets.ts";
import { optionsForMode } from "../display.ts";
import { pageThemesFor } from "../page-theme.ts";
import { SCALE_PRESETS, WIDTH_PRESETS } from "../view-presets.ts";
import { reasonPhrase } from "@mdv/core/protocol";

import type { DiagnosticsView } from "../diagnostics.ts";
import { glyph, widthGlyph } from "./icons.ts";
import type { IssuesEvent, PanelEvent, ViewEvent } from "./events.ts";
import { ViewEventSchema } from "./events.ts";
import type { LayerWatchMount, MenuTriggerMount } from "./layers.ts";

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

/** What the panel paints, from its region's atoms. */
export type PanelState = {
  readonly view: Pick<Model["view"], "colorMode" | "pageTheme" | "width" | "scale">;
  readonly menu: Model["menu"];
  readonly code: Model["code"];
  readonly states: Pick<Model["states"], "chrome" | "exporting">;
};

/** The two mounts the panel's lists install, made for the region's messages. */
export type PanelMounts<Msg> = {
  readonly menuTrigger: MenuTriggerMount<Msg>;
  readonly layer: LayerWatchMount<Msg>;
};

/** One card installs the layer watch only: it paints no list. */
export type CardMounts<Msg> = {
  readonly layer: LayerWatchMount<Msg>;
};

/**
 * The Appearance group: two dropdowns, the page pair and the code pair, over
 * the mode the page paints. Each list opens under its trigger and closes back
 * to it, as today's control does; the mount owns the page's own rules.
 */
export const appearanceGroup = <Msg>(
  h: Html.H<Msg>,
  model: PanelState,
  on: (event: PanelEvent) => Msg,
  mounts: PanelMounts<Msg>,
) => {
  const mode = model.view.colorMode;
  const pageOptions = Arr.map(pageThemesFor(mode), (theme) => ({
    value: theme.name,
    label: theme.label,
  }));
  const codeOptions = Arr.map(optionsForMode(mode), (option) => ({
    value: option.id,
    label: option.label,
  }));
  const open = model.menu.open;
  const menu = (name: MenuName, options: readonly DropdownOption[]) =>
    dropdownView(h, {
      label: name === "pageTheme" ? "Page theme" : "Code theme",
      id: name === "pageTheme" ? PAGE_THEME_MENU_ID : CODE_THEME_MENU_ID,
      value: name === "pageTheme" ? model.view.pageTheme : model.code[mode],
      options,
      data:
        name === "pageTheme" ? { "data-page-theme-select": mode } : { "data-theme-select": mode },
      open: open === name,
      active: model.menu.active,
      placement: open === name ? model.menu.placement : null,
      onOpen: (active) => on(ViewEventSchema.MenuOpened({ menu: name, active })),
      onClose: (returnFocus) => on(ViewEventSchema.MenuClosed({ returnFocus })),
      onMove: (index) => on(ViewEventSchema.MenuMoved({ index })),
      onChoose: (value) => on(ViewEventSchema.MenuChosen({ value })),
      triggerMount: mounts.menuTrigger({ menu: name, open: open === name }),
      layerMount: mounts.layer({
        kind: "menu",
        menu: name,
        open: open === name,
        active: model.menu.active,
        count: options.length,
        values: Arr.map(options, (option) => option.value),
        trigger: menuTriggerSelector(name),
      }),
    });
  return groupView(h, {
    id: APPEARANCE_GROUP_ID,
    title: "Appearance",
    children: [menu("pageTheme", pageOptions), menu("codeTheme", codeOptions)],
  });
};

const scaleGlyph = (preset: "small" | "normal" | "large") =>
  `preview-scale-glyph preview-scale-glyph--${preset}`;

/** The Reading group: the two preset axes, each one pressed segment. */
export const readingGroup = <Msg>(
  h: Html.H<Msg>,
  model: PanelState,
  on: (event: PanelEvent) => Msg,
) =>
  groupView(h, {
    id: READING_GROUP_ID,
    title: "Reading",
    children: [
      segmentedView(h, {
        label: "Reading width",
        value: model.view.width,
        data: { "data-preset-axis": "width" },
        options: Arr.map(WIDTH_PRESETS, (preset) => ({
          value: preset,
          label: WIDTH_LABELS[preset],
          content: widthGlyph(h, WIDTH_GLYPHS[preset]),
        })),
        on: (value) => on(ViewEventSchema.PresetChanged({ axis: "width", value })),
      }),
      segmentedView(h, {
        label: "Font scale",
        value: model.view.scale,
        data: { "data-preset-axis": "scale" },
        options: Arr.map(SCALE_PRESETS, (preset) => ({
          value: preset,
          label: SCALE_LABELS[preset],
          content: h.span.attr("class", scaleGlyph(preset)).children(SCALE_GLYPHS[preset]),
        })),
        on: (value) => on(ViewEventSchema.PresetChanged({ axis: "scale", value })),
      }),
    ],
  });

/**
 * The panel. The head's close control is an icon button by recipe, so a reader
 * hears "Close" and the panel stays open until a message says otherwise.
 */
export const panelView = <Msg>(
  h: Html.H<Msg>,
  input: {
    readonly model: PanelState;
    readonly on: (event: PanelEvent) => Msg;
    readonly mounts: PanelMounts<Msg>;
  },
) =>
  panelShell(h, {
    open: panelOpen(input.model),
    on: input.on,
    onChromeClosed: input.on(ViewEventSchema.ChromeClosed()),
    mounts: input.mounts,
    children: [
      appearanceGroup(h, input.model, input.on, input.mounts),
      readingGroup(h, input.model, input.on),
    ],
  });

/** The issues card's lines, in today's order and words, from one derivation. */
const issueLines = <Msg>(h: Html.H<Msg>, view: DiagnosticsView) => [
  ...Arr.map(view.documentLines, (line) =>
    h.p.attr("class", "mdv-issues__line").children(`${reasonPhrase(line.reason, line.known)}.`),
  ),
  ...Arr.map(view.lines, (line) =>
    h.p
      .attr("class", "mdv-issues__line")
      .children(`${reasonPhrase(line.reason)} (${String(line.count)})`),
  ),
  ...Arr.map(view.identityLines, (line) =>
    h.p
      .attr("class", "mdv-issues__line")
      .children(`${line.raw} (${line.kind}): ${reasonPhrase(line.reason)}.`),
  ),
];

export type CardState = {
  readonly chrome: Model["states"]["chrome"];
  readonly exporting: boolean;
};

/** The issues card: the same panel recipe under its own heading and trigger. */
export const issuesCardView = <Msg>(
  h: Html.H<Msg>,
  input: {
    readonly states: CardState;
    readonly view: DiagnosticsView;
    readonly on: (event: IssuesEvent) => Msg;
    readonly mounts: CardMounts<Msg>;
  },
) =>
  panelShell(h, {
    open: issuesOpen(input.states),
    kind: "issues",
    id: ISSUES_ID,
    title: "Issues",
    titleId: ISSUES_TITLE_ID,
    trigger: ISSUES_TOGGLE,
    on: input.on,
    onChromeClosed: input.on(ViewEventSchema.ChromeClosed()),
    mounts: input.mounts,
    children: issueLines(h, input.view),
  });

/**
 * The panel's frame alone: the dialog, its head and its close control. Split
 * from the groups so a test can compare the frame against React's own with no
 * children in either arm.
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- used once on purpose: it keeps the caller's own event type, so a panel can narrow the events it answers
export const panelShell = <Msg, Event extends ViewEvent>(
  h: Html.H<Msg>,
  input: {
    readonly open: boolean;
    readonly children: readonly (View.Content<Msg> | null)[];
    readonly on: (event: Event) => Msg;
    /** The head's close control, as the caller's own message. */
    readonly onChromeClosed: Msg;
    readonly mounts: CardMounts<Msg>;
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
      input.mounts.layer({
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
        on: input.onChromeClosed,
      }),
    ),
    ...input.children,
  );
};

/** What the panel reads, so the frame paints it in today's order: last child. */
export const panelOpen = (model: PanelState): boolean =>
  model.states.chrome === "settings" && !model.states.exporting;

/** The issues card is open under the same one-slot rule as the panel. */
export const issuesOpen = (state: CardState): boolean =>
  state.chrome === "issues" && !state.exporting;
