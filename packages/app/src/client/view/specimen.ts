// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui/html is @stability unstable API: the specimen is the port's review surface.
/**
 * The design system, shown rather than described, painted from the port's own
 * recipes. What a reader sees here is what the ported page paints, class for
 * class, so a mismatch is a design-system regression rather than a second
 * implementation's opinion.
 *
 * Three things on the page are live because today's page makes them live: the
 * rail's rows scroll to their section, and the three lists open, move, place,
 * choose and close. Everything else is a still frame, as the page it replaces
 * is: a button's press, a switch's toggle and a copy result are states a reader
 * reviews, not actions this surface performs.
 *
 * The type scale is the measured part: eleven rows, each sample carrying its
 * token's size and leading, so `e2e-a11y/design-system.spec.ts` can compare the
 * ported page with the one it replaces.
 */
import { Array as Arr, Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { OutlineEntry } from "../outline-derive.ts";
import { failureSentence } from "../export-copy.ts";
import { pageThemesFor } from "../page-theme.ts";
import { SCALE_GLYPHS, SCALE_LABELS, WIDTH_GLYPHS, WIDTH_LABELS } from "../presets.ts";
import { SCALE_PRESETS, WIDTH_PRESETS, type Presets } from "../view-presets.ts";
import {
  ICON_BUTTON_CLASS,
  bannerLandmark,
  buttonView,
  dropdownView,
  groupView,
  iconButton,
  segmentedView,
  skipLink,
  statusRegion,
  switchView,
  type DropdownOption,
} from "../controls.ts";
import { ViewEventSchema, type ViewEvent } from "./events.ts";

/** The specimen paints the views' own events, so its union is theirs. */
const FrameMessage = ViewEventSchema;
type FrameMessage = ViewEvent;
import { PlacementSchema, type MenuName } from "../model.ts";
import { exportView } from "./export.ts";
import { glyph, widthGlyph } from "./icons.ts";
import {
  layerWatchFor,
  menuTriggerFor,
  railWatchFor,
  sheetWatchFor,
  type LayerEvent,
} from "./layers.ts";
import type { RailEvent } from "./events.ts";
import type { SheetEvent } from "./events.ts";

/** One mount per view, each handing back the event it raised. */
const menuTrigger = menuTriggerFor((event: LayerEvent) => event);
const layerWatch = layerWatchFor((event: LayerEvent) => event);
const railWatch = railWatchFor((event: RailEvent): ViewEvent => event);
const sheetWatch = sheetWatchFor((event: SheetEvent): ViewEvent => event);
import { railView } from "./outline.ts";

/**
 * The specimen's whole state. It is the three lists, the values they show and
 * the rail's tab stop, and nothing else: the page has no document, no session
 * and no server, so a Model that named any of them would promise what the
 * surface cannot do.
 */
export const SpecimenModelSchema = Schema.Struct({
  /** The one open list, by the frame's own slot name. */
  menu: Schema.NullOr(Schema.Literals(["pageTheme", "codeTheme"])),
  /** Which list element is open: two lists share the page-theme slot name. */
  slot: Schema.NullOr(Schema.String),
  active: Schema.Finite,
  placement: Schema.NullOr(PlacementSchema),
  /** What the inspector's page-theme list shows. */
  inspectorTheme: Schema.String,
  /** What the specification's Theme mode list shows; a different axis. */
  pageTheme: Schema.String,
  /** What the code-theme list shows. */
  codeTheme: Schema.String,
  /** The rail row the roving tab stop sits on. */
  focused: Schema.NullOr(Schema.String),
});

export type SpecimenModel = typeof SpecimenModelSchema.Type;

/** The page before a reader touches it: every list closed, every value shown. */
export const initialSpecimen: SpecimenModel = {
  menu: null,
  slot: null,
  active: 0,
  placement: null,
  inspectorTheme: "mdv-light",
  pageTheme: "system",
  codeTheme: "github-light",
  focused: null,
};

/** The page's own outline: one row per section of this document. */
export const SPECIMEN_OUTLINE: readonly OutlineEntry[] = [
  { id: "specimen-type", text: "Type", level: 2 },
  { id: "specimen-colour", text: "Colour", level: 2 },
  { id: "specimen-buttons", text: "Buttons", level: 2 },
  { id: "specimen-fields", text: "Fields", level: 2 },
  { id: "specimen-chrome", text: "Chrome", level: 2 },
  { id: "specimen-outline", text: "Outline", level: 2 },
  { id: "specimen-document", text: "Document", level: 2 },
  { id: "specimen-config", text: "Configuration", level: 2 },
  { id: "specimen-export", text: "Export", level: 2 },
];

/** The eleven text styles, in today's order, as token pairs. */
const TYPE_STYLES: ReadonlyArray<readonly [string, string, string]> = [
  ["Large title", "--text-large-title", "--leading-large-title"],
  ["Title 1", "--text-title1", "--leading-title1"],
  ["Title 2", "--text-title2", "--leading-title2"],
  ["Title 3", "--text-title3", "--leading-title3"],
  ["Headline", "--text-headline", "--leading-headline"],
  ["Body", "--text-body", "--leading-body"],
  ["Callout", "--text-callout", "--leading-callout"],
  ["Subhead", "--text-subhead", "--leading-subhead"],
  ["Footnote", "--text-footnote", "--leading-footnote"],
  ["Caption 1", "--text-caption1", "--leading-caption1"],
  ["Caption 2", "--text-caption2", "--leading-caption2"],
];

/** The ten colour roles, as token names. */
const SWATCHES: ReadonlyArray<readonly [string, string]> = [
  ["Background", "--color-bg"],
  ["Surface", "--color-surface"],
  ["Border", "--color-border"],
  ["Foreground", "--color-fg"],
  ["Muted", "--color-muted"],
  ["Accent", "--color-accent"],
  ["Primary", "--color-primary"],
  ["Warning", "--color-warning"],
  ["Error", "--color-error"],
  ["Success", "--color-success"],
];

/** The inspector's page themes: the shipped light group, as the panel lists it. */
const PAGE_THEMES: readonly DropdownOption[] = Arr.map(pageThemesFor("light"), (theme) => ({
  value: theme.name,
  label: theme.label,
}));

/** The code list's options, in today's order. */
const CODE_THEMES: readonly DropdownOption[] = [
  { value: "github-light", label: "Light" },
  { value: "github-dark-default", label: "Dark" },
];

/** The Theme mode list's options, in today's order. */
const MODES: readonly DropdownOption[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * The trigger one list opens from. The frame's own placement Command takes the
 * selector, so the list's id and its trigger's id are named once: a surface
 * that paints two page-theme lists owns two slots, not one shared trigger.
 */
export const specimenTriggerOf = (slot: string): string => `#${slot}-trigger`;

/** One section: the heading the rail points at and its rule. */
const section = (
  h: Html.H<FrameMessage>,
  id: string,
  title: string,
  children: readonly (View.Content<FrameMessage> | null)[],
  note?: string,
) =>
  h.section
    .attr("class", "specimen__section")
    .attr("aria-labelledby", id)
    .children(
      h.h2.attr("class", "specimen__title").attr("id", id).children(title),
      note === undefined ? null : h.p.attr("class", "specimen__note").children(note),
      ...children,
    );

/** One list, with the frame's own trigger and layer rules, as the panel paints them. */
const listView = (
  h: Html.H<FrameMessage>,
  model: SpecimenModel,
  input: {
    readonly id: string;
    readonly label: string;
    readonly menu: MenuName;
    readonly value: string;
    readonly options: readonly DropdownOption[];
  },
) => {
  const open = model.menu === input.menu && model.slot === input.id;
  return dropdownView(h, {
    label: input.label,
    id: input.id,
    value: input.value,
    options: input.options,
    data: {},
    open,
    active: model.active,
    placement: open ? model.placement : null,
    onOpen: (active) => FrameMessage.MenuOpened({ menu: input.menu, active, slot: input.id }),
    onClose: (returnFocus) => FrameMessage.MenuClosed({ returnFocus }),
    onMove: (index) => FrameMessage.MenuMoved({ index }),
    onChoose: (value) => FrameMessage.MenuChosen({ value }),
    triggerMount: menuTrigger({ menu: input.menu, open, slot: input.id }),
    layerMount: layerWatch({
      kind: "menu",
      menu: input.menu,
      open,
      active: model.active,
      count: input.options.length,
      values: Arr.map(input.options, (option) => option.value),
      trigger: specimenTriggerOf(input.menu),
    }),
  });
};

/** The type scale: each row names its tokens and paints its own sample. */
const typeSection = (h: Html.H<FrameMessage>) =>
  section(
    h,
    "specimen-type",
    "Type",
    [
      h.div.children(
        ...Arr.map(TYPE_STYLES, ([label, size, leading]) =>
          h.div
            .attr("class", "specimen__type-row")
            .children(
              h.span.attr("class", "specimen__type-label").children(`${label} · var(${size})`),
              h.span
                .attr("style", `font-size:var(${size});line-height:var(${leading})`)
                .children("Read the document, not the chrome"),
            ),
        ),
      ),
    ],
    "The HIG text styles at the iOS Large sizes. Body is 17px. Nothing below 11px.",
  );

/** The colour roles: one chip per token, painted from the token itself. */
const colourSection = (h: Html.H<FrameMessage>) =>
  section(
    h,
    "specimen-colour",
    "Colour roles",
    [
      h.div
        .attr("class", "specimen__grid")
        .children(
          ...Arr.map(SWATCHES, ([label, token]) =>
            h.div
              .attr("class", "specimen__swatch")
              .children(
                h.span.attr("class", "specimen__chip").attr("style", `background:var(${token})`),
                h.span.children(label),
                h.span.attr("class", "specimen__caption").children(`var(${token})`),
              ),
          ),
        ),
    ],
    "Ten roles, two schemes. Text passes 4.5:1; the focus ring passes 3:1.",
  );

/** The four button roles, then the states a static page can force. */
const buttonsSection = (h: Html.H<FrameMessage>) =>
  section(
    h,
    "specimen-buttons",
    "Buttons",
    [
      h.div.attr("class", "specimen__row").children(
        buttonView(h, {
          variant: "primary",
          children: "Export",
          on: FrameMessage.ExportOpened(),
        }),
        buttonView(h, {
          variant: "secondary",
          children: "Save presets",
          on: FrameMessage.PresetChanged({ axis: "width", value: "normal" }),
        }),
        buttonView(h, {
          variant: "plain",
          children: "Cancel",
          on: FrameMessage.ExportDismissed(),
        }),
        buttonView(h, {
          variant: "destructive",
          children: "Delete",
          on: FrameMessage.ExportDismissed(),
        }),
      ),
      h.div.attr("class", "specimen__row").children(
        // The forced states are classes today's specimen forces by hand, so a
        // rule that only paints on `:hover` still has a picture here.
        buttonView(h, {
          variant: "secondary",
          class: "is-hover",
          children: "Hover",
          on: FrameMessage.ExportDismissed(),
        }),
        buttonView(h, {
          variant: "secondary",
          class: "is-focus",
          children: "Focus",
          on: FrameMessage.ExportDismissed(),
        }),
        buttonView(h, {
          variant: "secondary",
          class: "is-active",
          children: "Pressed",
          on: FrameMessage.ExportDismissed(),
        }),
        buttonView(h, {
          variant: "secondary",
          children: "Disabled",
          disabled: true,
          on: FrameMessage.ExportDismissed(),
        }),
        h.button
          .attrs({ type: "button", "aria-busy": "true" })
          .attr("class", "mdv-button mdv-button--secondary")
          .on("click", FrameMessage.ExportConfirmed())
          .children("Exporting…"),
      ),
      h.div.attr("class", "specimen__row specimen__row--icons").children(
        iconButton(h, {
          label: "Dark mode",
          title: "Dark mode",
          pressed: true,
          children: [glyph(h, "moon")],
          on: FrameMessage.ModeToggled(),
        }),
        iconButton(h, {
          label: "Line numbers",
          title: "Line numbers",
          pressed: false,
          children: [glyph(h, "hash")],
          on: FrameMessage.LineNumbersToggled(),
        }),
        iconButton(h, {
          label: "Settings",
          title: "Settings",
          children: [glyph(h, "panel")],
          on: FrameMessage.InspectorToggled(),
        }),
        h.span
          .attr("class", "specimen__caption")
          .children("Icon buttons paint 32px and carry a 44px hit region."),
      ),
    ],
    "One prominent button per view. States: default, hover, focus, pressed, disabled, busy.",
  );

/** The continuous controls: the same fields the panel paints. */
const fieldsSection = (h: Html.H<FrameMessage>, model: SpecimenModel) =>
  section(h, "specimen-fields", "Fields", [
    h.div.attr("class", "specimen__grid").children(
      h.div.attr("class", "specimen__frame").children(
        segmentedView(h, {
          label: "Reading width",
          value: "normal" satisfies Presets["width"],
          data: {},
          options: Arr.map(WIDTH_PRESETS, (preset) => ({
            value: preset,
            label: WIDTH_LABELS[preset],
            content: widthGlyph(h, WIDTH_GLYPHS[preset]),
          })),
          on: (value) =>
            FrameMessage.PresetChanged({
              axis: "width",
              value: value === "narrow" || value === "wide" ? value : "normal",
            }),
        }),
      ),
      h.div.attr("class", "specimen__frame").children(
        listView(h, model, {
          id: "specimen-code-theme",
          label: "Code theme",
          menu: "codeTheme",
          value: model.codeTheme,
          options: CODE_THEMES,
        }),
      ),
      h.div.attr("class", "specimen__frame").children(
        switchView(h, {
          id: "specimen-line-numbers",
          label: "Line numbers",
          description: "Number every line in a fence",
          checked: true,
          on: FrameMessage.LineNumbersToggled(),
        }),
      ),
      h.div.attr("class", "specimen__frame").children(
        switchView(h, {
          id: "specimen-smooth-scroll",
          label: "Smooth scroll",
          checked: false,
          on: FrameMessage.LineNumbersToggled(),
        }),
      ),
    ),
  ]);

/**
 * The chrome's two frames and its banners. The toolbar is a still picture; the
 * card's Page theme list is live, because today's card opens it. Nothing here
 * owns focus or scroll beyond that list.
 */
const chromeSection = (h: Html.H<FrameMessage>, model: SpecimenModel) =>
  section(
    h,
    "specimen-chrome",
    "Chrome",
    [
      h.div.attr("class", "specimen__frame").children(
        h.header
          .attr("class", "mdv-toolbar")
          .attrs({ role: "banner" })
          .children(
            skipLink(h),
            h.div
              .attr("class", "mdv-toolbar__group mdv-toolbar__identity")
              .children(
                h.h1.attr("class", "preview-title").children("Kitchen Sink"),
                h.span.attr("class", "preview-file-name").children("fixtures/kitchen-sink.md"),
              ),
            h.div.attr("class", "mdv-toolbar__group mdv-toolbar__actions").children(
              iconButton(h, {
                label: "Dark mode",
                title: "Dark mode",
                pressed: true,
                children: [glyph(h, "moon")],
                on: FrameMessage.ModeToggled(),
              }),
              iconButton(h, {
                label: "Line numbers",
                title: "Line numbers",
                pressed: false,
                children: [glyph(h, "hash")],
                on: FrameMessage.LineNumbersToggled(),
              }),
              iconButton(h, {
                label: "Settings",
                title: "Settings",
                children: [glyph(h, "panel")],
                on: FrameMessage.InspectorToggled(),
              }),
              buttonView(h, {
                variant: "primary",
                children: "Export",
                hasPopup: "dialog",
                controls: "preview-export",
                expanded: false,
                data: { "data-export-toggle": "true" },
                on: FrameMessage.ExportOpened(),
              }),
            ),
            statusRegion(h),
          ),
      ),
      h.div.attr("class", "specimen__frame specimen__frame--inspector").children(
        // The panel's own frame, head and groups, drawn with its watch: the
        // Page theme list opens here as it does in the panel.
        h.div
          .attrs({
            id: "specimen-chrome-panel",
            role: "dialog",
            "aria-labelledby": "specimen-chrome-panel-title",
            "data-state": "open",
          })
          .attr("class", "mdv-inspector")
          .children(
            h.div.attr("class", "mdv-inspector__head").children(
              h.h2
                .attr("class", "mdv-inspector__title")
                .attr("id", "specimen-chrome-panel-title")
                .children("Settings"),
              iconButton(h, {
                label: "Close",
                class: `${ICON_BUTTON_CLASS} mdv-inspector__close`,
                data: { "data-inspector-close": "true" },
                children: [glyph(h, "close")],
                on: FrameMessage.ChromeClosed(),
              }),
            ),
            groupView(h, {
              id: "specimen-panel-appearance",
              title: "Appearance",
              children: [
                listView(h, model, {
                  id: "specimen-chrome-theme",
                  label: "Page theme",
                  menu: "pageTheme",
                  value: model.inspectorTheme,
                  options: PAGE_THEMES,
                }),
              ],
            }),
            groupView(h, {
              id: "specimen-panel-reading",
              title: "Reading",
              children: [
                segmentedView(h, {
                  label: "Font scale",
                  value: "normal" satisfies Presets["scale"],
                  data: {},
                  options: Arr.map(SCALE_PRESETS, (preset) => ({
                    value: preset,
                    label: SCALE_LABELS[preset],
                    content: h.span
                      .attr("class", `preview-scale-glyph preview-scale-glyph--${preset}`)
                      .children(SCALE_GLYPHS[preset]),
                  })),
                  on: (value) =>
                    FrameMessage.PresetChanged({
                      axis: "scale",
                      value: value === "small" || value === "large" ? value : "normal",
                    }),
                }),
              ],
            }),
          ),
      ),
      h.div
        .attr("class", "specimen__row")
        .children(
          bannerLandmark(h, { tone: "warning", children: "Reconnecting to the preview…" }),
          bannerLandmark(h, { tone: "error", children: "render: boom" }),
          bannerLandmark(h, { tone: "success", children: "Exported to notes.pdf" }),
        ),
    ],
    "Toolbar: identity leading, actions trailing. Inspector: two groups, a floating card under the trailing corner at every width, so it never moves the document.",
  );

/** The rail, painted from the page's own derivation of this document. */
const outlineSection = (h: Html.H<FrameMessage>, model: SpecimenModel) =>
  section(
    h,
    "specimen-outline",
    "Outline",
    [
      h.div.attr("class", "specimen__stage").children(
        railView(h, {
          entries: SPECIMEN_OUTLINE,
          activeId: "specimen-chrome",
          focusedId: model.focused,
          on: (event: RailEvent) => event,
          railWatch,
        }),
      ),
    ],
    "The rail owns the leading gutter with its labels always visible; a click jumps to the section with the toolbar's clearance.",
  );

/** A reading surface in the page's own scale, with the block wrappers it paints. */
const documentSection = (h: Html.H<FrameMessage>) =>
  section(h, "specimen-document", "Document", [
    h.article
      .attr("class", "preview-body specimen__frame")
      .children(
        h.div
          .attr("data-block-id", "specimen-h2")
          .children(h.h2.children("A heading in the reading scale")),
        h.div
          .attr("data-block-id", "specimen-p")
          .children(
            h.p.children(
              "Body copy uses the session size and the font-scale preset. The measure stays 40rem, so a wide frame gives fences and tables more room than prose.",
            ),
          ),
        h.div
          .attr("data-block-id", "specimen-list")
          .children(
            h.ul.children(
              h.li.children("List item with ", h.code.children("inline code")),
              h.li.children(
                h.input
                  .attrs({ type: "checkbox", checked: "checked", readonly: "readonly" })
                  .attr("aria-label", "A finished task"),
                " A finished task",
              ),
            ),
          ),
        h.div
          .attr("data-block-id", "specimen-quote")
          .children(h.blockquote.children("A quote keeps its rule and its muted colour.")),
        h.div
          .attr("data-block-id", "specimen-table")
          .children(
            h.table.children(
              h.thead.children(h.tr.children(h.th.children("Option"), h.th.children("Default"))),
              h.tbody.children(h.tr.children(h.td.children("Width"), h.td.children("900px"))),
            ),
          ),
        h.div
          .attr("data-block-id", "specimen-code")
          .children(h.pre.children(h.code.children('const measure = "40rem";'))),
      ),
  ]);

/**
 * Today's Configuration section: marked as a specification, because none of it
 * is wired. The Theme mode list is the page's second live list, so a reader can
 * see a list open here as well as in Fields.
 */
const configurationSection = (h: Html.H<FrameMessage>, model: SpecimenModel) =>
  section(
    h,
    "specimen-config",
    "Configuration · specification",
    [
      h.div.attr("class", "specimen__frame").children(
        groupView(h, {
          id: "specimen-config-document",
          title: "Document",
          children: [
            switchView(h, {
              id: "specimen-show-file-name",
              label: "Show file name",
              description: "Applies immediately",
              checked: true,
              on: FrameMessage.LineNumbersToggled(),
            }),
            listView(h, model, {
              id: "specimen-config-theme",
              label: "Theme mode",
              menu: "pageTheme",
              value: model.pageTheme,
              options: MODES,
            }),
          ],
        }),
        groupView(h, {
          id: "specimen-config-rendering",
          title: "Rendering",
          children: [
            switchView(h, {
              id: "specimen-remote-images",
              label: "Allow remote images",
              description: "Re-renders the document",
              checked: true,
              on: FrameMessage.LineNumbersToggled(),
            }),
          ],
        }),
      ),
    ],
    "Not wired. The rules: related settings share a group; options that affect the document belong where the document is; a change that needs a restart says so where the control is.",
  );

/**
 * The export sheet's two faces. No page sits behind either frame, so neither
 * carries a scrim and neither installs the modal's own rules.
 */
const exportSection = (h: Html.H<FrameMessage>) =>
  section(
    h,
    "specimen-export",
    "Export",
    [
      h.div.attr("class", "specimen__frame").children(
        ...exportView(h, {
          open: true,
          id: "specimen-export-idle",
          scrim: false,
          format: "pdf",
          fileName: "notes.md",
          on: (event: SheetEvent) => event,
          sheetWatch,
          running: false,
          cancelling: false,
          progress: null,
        }),
        ...exportView(h, {
          open: true,
          id: "specimen-export-running",
          scrim: false,
          format: "pdf",
          fileName: "notes.md",
          on: (event: SheetEvent) => event,
          sheetWatch,
          running: true,
          cancelling: false,
          progress: { stage: "print", fraction: 3 / 7 },
        }),
        h.div
          .attr("class", "specimen__row")
          .children(
            bannerLandmark(h, { tone: "error", children: failureSentence("discover") }),
            bannerLandmark(h, { tone: "success", children: "Exported to notes.pdf" }),
          ),
      ),
    ],
    "One scoped task: the format pair and the derived destination, then one determinate bar with the stage and Cancel. The sheet is mounted while closed and returns focus to the toolbar's Export button.",
  );

/** The whole page, in the order a reader reviews it. */
export const specimenView = (h: Html.H<FrameMessage>, model: SpecimenModel) =>
  h.div
    .attr("class", "specimen")
    .children(
      h.header
        .attr("class", "specimen__section")
        .children(
          h.h1.attr("class", "specimen__title").children("mdv design system"),
          h.p
            .attr("class", "specimen__note")
            .children(
              "The real primitives, every state that can be forced on a static page, and the surfaces the roadmap adds. Reading sizes are in em; chrome sizes are in rem. Every colour comes from a token; the palette and its contrast proofs live in daisyui.css and palette.test.ts.",
            ),
        ),
      typeSection(h),
      colourSection(h),
      buttonsSection(h),
      fieldsSection(h, model),
      chromeSection(h, model),
      outlineSection(h, model),
      documentSection(h),
      configurationSection(h, model),
      exportSection(h),
    );
