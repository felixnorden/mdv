// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the panel region reads the atom graph.
/**
 * The settings panel region: the Appearance and Reading groups, their two
 * lists, and the one card slot the panel reflects. Its own Model is the menu
 * it has open — the only state that belongs to this region alone.
 *
 * The page's own writes are Commands: the axes, the code sheets and the stored
 * slots go through `WriteAxes`, `WriteSheets` and the theme choosers, and the
 * card closes through `ChromeSettled`.
 */
import { Array as Arr, Match, Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Model } from "../model.ts";
import { PlacementSchema } from "../model.ts";
import { SCALE_PRESETS, WIDTH_PRESETS } from "../view-presets.ts";
import {
  ChromeSettled,
  FocusTrigger,
  WriteAxes,
  WriteSheets,
  chooseCodeTheme,
  choosePageTheme,
  placeMenu,
} from "../commands.ts";
import { INSPECTOR_TOGGLE, menuTriggerSelector, panelView } from "../view/panel.ts";
import type { PanelEvent } from "../view/events.ts";
import { layerWatchFor, menuTriggerFor } from "../view/layers.ts";
import {
  ChromeKey,
  CodeKey,
  ExportSheetKey,
  SessionKey,
  SlotsKey,
  ViewKey,
} from "../shared-keys.ts";

/** The panel's own state: one list at a time, its row and its placement. */
const MenuStateSchema = Schema.Struct({
  open: Schema.NullOr(Schema.Literals(["pageTheme", "codeTheme"])),
  active: Schema.Finite,
  placement: Schema.NullOr(PlacementSchema),
});

const PanelModel = Schema.Struct({ menu: MenuStateSchema });
type PanelModel = typeof PanelModel.Type;

export const PanelMessage = UiSchema.TaggedEnum({
  MenuOpened: {
    menu: Schema.Literals(["pageTheme", "codeTheme"]),
    active: Schema.Finite,
    slot: Schema.String.pipe(Schema.optionalKey),
  },
  MenuClosed: { returnFocus: Schema.Boolean },
  MenuMoved: { index: Schema.Finite },
  MenuPlaced: { top: Schema.Finite, left: Schema.Finite, width: Schema.Finite },
  MenuChosen: { value: Schema.String },
  PresetChanged: { axis: Schema.Literals(["width", "scale"]), value: Schema.String },
  ChromeClosed: {},
  ChromeDismissed: { returnFocus: Schema.Boolean },
  PageThemeSet: { slots: Schema.Struct({ light: Schema.String, dark: Schema.String }) },
  CodeThemeSet: { light: Schema.String, dark: Schema.String },
});

export type PanelMessage = typeof PanelMessage.Type;

/** The view's events as this region's messages: one tag each. */
const on = (event: PanelEvent): PanelMessage =>
  Match.value(event).pipe(
    Match.tag("MenuOpened", (current) =>
      PanelMessage.MenuOpened({
        menu: current.menu,
        active: current.active,
        ...(current.slot === undefined ? {} : { slot: current.slot }),
      }),
    ),
    Match.tag("MenuClosed", (current) =>
      PanelMessage.MenuClosed({ returnFocus: current.returnFocus }),
    ),
    Match.tag("MenuMoved", (current) => PanelMessage.MenuMoved({ index: current.index })),
    Match.tag("MenuPlaced", (current) =>
      PanelMessage.MenuPlaced({ top: current.top, left: current.left, width: current.width }),
    ),
    Match.tag("MenuChosen", (current) => PanelMessage.MenuChosen({ value: current.value })),
    Match.tag("PresetChanged", (current) =>
      PanelMessage.PresetChanged({ axis: current.axis, value: current.value }),
    ),
    Match.tag("ChromeClosed", () => PanelMessage.ChromeClosed()),
    Match.tag("ChromeDismissed", (current) =>
      PanelMessage.ChromeDismissed({ returnFocus: current.returnFocus }),
    ),
    Match.exhaustive,
  );

const PlaceMenu = placeMenu(PanelMessage.MenuPlaced);
const ChoosePageTheme = choosePageTheme((slots) => PanelMessage.PageThemeSet({ slots }));
const ChooseCodeTheme = chooseCodeTheme((next) => PanelMessage.CodeThemeSet(next));

const menuTrigger = menuTriggerFor(on);
const layerWatch = layerWatchFor(on);

/** The panel's own card closes and, when the event asked, returns its focus. */
const closedCard = (returnFocus: boolean) =>
  ChromeSettled.make({ chrome: "none", selector: returnFocus ? INSPECTOR_TOGGLE : null });

/** One offered value per axis; `null` is a value the control never offers. */
const offered = <Preset extends string>(presets: readonly Preset[], value: string): Preset | null =>
  Option.getOrElse(
    Arr.findFirst(presets, (preset) => preset === value),
    () => null,
  );

export const SettingsPanel = Html.component({
  name: "PreviewSettingsPanel",
  props: Schema.Struct({}),
  model: PanelModel,
  message: PanelMessage,
  reads: {
    chrome: ChromeKey,
    view: ViewKey,
    slots: SlotsKey,
    code: CodeKey,
    session: SessionKey,
    // The sheet owns the page while it is open, so the panel yields to it.
    sheet: ExportSheetKey,
  },
}).make({
  init: () => ({ menu: { open: null, active: 0, placement: null } }),
  update: {
    // A list opens at its own selected row, and the page places it from the
    // trigger's measured rect; the placement arrives as its own message.
    MenuOpened: ($, { menu, active }) =>
      $.set({ menu: { open: menu, active, placement: null } }).run(
        PlaceMenu.make({ trigger: menuTriggerSelector(menu) }),
      ),
    MenuPlaced: ($, { top, left, width }) =>
      $.set({ menu: { ...$.model.menu, placement: { top, left, width } } }),
    MenuMoved: ($, { index }) => $.set({ menu: { ...$.model.menu, active: index } }),
    // Escape, a press outside and a choice close the list and, when the event
    // asked, hand focus back to its trigger.
    MenuClosed: ($, { returnFocus }) => {
      const menu = $.model.menu.open;
      const next = $.set({
        menu: { open: null, active: $.model.menu.active, placement: null },
      });
      return menu === null || !returnFocus
        ? next
        : next.run(FocusTrigger.make({ selector: menuTriggerSelector(menu) }));
    },
    // A choice closes the list back onto its trigger and answers with the
    // page's own write, which the chooser's message paints.
    MenuChosen: ($, { value }) => {
      const open = $.model.menu.open;
      const view = $.reads.view;
      const closed = $.set({
        menu: { open: null, active: $.model.menu.active, placement: null },
      });
      if (open === null) return closed;
      const focus = FocusTrigger.make({ selector: menuTriggerSelector(open) });
      if (open === "pageTheme") {
        if (value === view.pageTheme) return closed.run(focus);
        return closed.run(
          focus,
          ChoosePageTheme.make({
            slots: $.reads.slots,
            mode: view.colorMode,
            name: value,
            configured:
              view.colorMode === "dark"
                ? ($.reads.session?.pageThemeDark ?? null)
                : ($.reads.session?.pageThemeLight ?? null),
          }),
        );
      }
      if (value === $.reads.code[view.colorMode]) {
        return closed.run(focus);
      }
      return closed.run(
        focus,
        ChooseCodeTheme.make({
          ids: $.reads.code,
          mode: view.colorMode,
          id: value,
          configured:
            view.colorMode === "dark"
              ? ($.reads.session?.codeThemeDark ?? null)
              : ($.reads.session?.codeThemeLight ?? null),
        }),
      );
    },
    // The page's answer: the remembered pair and the axes move together.
    PageThemeSet: ($, { slots }) => {
      const view = { ...$.reads.view, pageTheme: slots[$.reads.view.colorMode] };
      return $.set($.model).run(SlotsKey.set(slots), ViewKey.set(view), WriteAxes.make({ view }));
    },
    CodeThemeSet: ($, { light, dark }) =>
      $.set($.model).run(
        CodeKey.set({ light, dark }),
        WriteSheets.make({ ids: { light, dark }, session: $.reads.session }),
      ),
    // One preset axis, and only to a value the control offers.
    PresetChanged: ($, { axis, value }) => {
      const view = $.reads.view;
      if (axis === "width") {
        const width = offered(WIDTH_PRESETS, value);
        if (width === null || view.width === width) return $;
        const next = { ...view, width } satisfies Model["view"];
        return $.set($.model).run(ViewKey.set(next), WriteAxes.make({ view: next }));
      }
      const scale = offered(SCALE_PRESETS, value);
      if (scale === null || view.scale === scale) return $;
      const next = { ...view, scale } satisfies Model["view"];
      return $.set($.model).run(ViewKey.set(next), WriteAxes.make({ view: next }));
    },
    ChromeClosed: ($) => $.set($.model).run(ChromeKey.set("nothing"), closedCard(true)),
    ChromeDismissed: ($, { returnFocus }) =>
      $.set($.model).run(ChromeKey.set("nothing"), closedCard(returnFocus)),
  },
  view: (h, model) =>
    panelView(h, {
      model: {
        view: h.reads.view,
        menu: model.menu,
        code: h.reads.code,
        states: {
          chrome: h.reads.chrome === "nothing" ? "none" : h.reads.chrome,
          exporting: h.reads.sheet,
        },
      },
      on,
      mounts: { menuTrigger, layer: layerWatch },
    }),
});
