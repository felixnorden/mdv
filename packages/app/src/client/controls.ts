// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui/kit is @stability unstable API: this module is the port's only door to it.
/**
 * The control vocabulary, one function per control the core needs. The kit
 * covers what it covers; the page-level gaps are built from the view primitives
 * with the recipes the browser assertions already pin, because a kit equivalent
 * would change the DOM for no reader-visible reason.
 *
 * Nothing from `effect/ui/kit` leaves this module: callers pass `h` and a
 * message, and get an element builder back.
 */
import { Array as Arr, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type * as Mount from "effect/ui/Mount";
import { Button } from "effect/ui/kit";

import type { BannerTone } from "./banner-tone.ts";
import type { Placement } from "./model.ts";
import { glyph } from "./view/icons.ts";

/** The class tokens each control carries, as the React chrome spells them. */
export const SKIP_LINK_CLASS = "mdv-skip-link";
export const STATUS_CLASS = "preview-status";
export const BADGE_CLASS = "mdv-badge";
export const BANNER_CLASS = "mdv-banner";
/** The icon-button recipe, as the page's controls write it. */
export const ICON_BUTTON_CLASS = "mdv-button mdv-button--plain mdv-button--icon";

/** Where the skip link lands: the reading surface's own id. */
export const READING_SURFACE = "#preview-document";

export type IconButtonOptions<Msg> = {
  /** The accessible name: an icon-only button has no text name. */
  readonly label: string;
  /** The visible nodes, icons the caller owns: the adapter never draws one. */
  readonly children: readonly (View.Content<Msg> | null)[];
  /** Absent for a plain action; a toggle states its state. */
  readonly pressed?: boolean | undefined;
  /** The native tooltip pointer users see. */
  readonly title?: string | undefined;
  /** The button's class, when today's control adds one to the recipe. */
  readonly class?: string | undefined;
  /** The panel this trigger opens, so the relation survives a closed panel. */
  readonly controls?: string | undefined;
  /** A disclosure states whether its panel is open. */
  readonly expanded?: boolean | undefined;
  /** The `data-*` hooks the browser assertions read. */
  readonly data?: Readonly<Record<string, string>> | undefined;
  readonly on: Msg;
};

export type ButtonOptions<Msg> = {
  /** The recipe's four roles: one prominent button per view, style over size. */
  readonly variant: "primary" | "secondary" | "plain" | "destructive";
  /** The visible words, which are also the accessible name. */
  readonly children: string;
  /** A disclosure states which dialog it opens and whether that one is open. */
  readonly controls?: string | undefined;
  readonly expanded?: boolean | undefined;
  /** The relation a sheet's trigger carries beside its expanded state. */
  readonly hasPopup?: "dialog" | undefined;
  /** The rule's own disabled state: a request between a cancel and its frame. */
  readonly disabled?: boolean | undefined;
  /**
   * One extra class joined to the recipe, as today's `Button` takes a
   * `className`: the specimen's forced states are the only caller.
   */
  readonly class?: string | undefined;
  /** The `data-*` hooks the browser assertions read. */
  readonly data?: Readonly<Record<string, string>> | undefined;
  readonly on: Msg;
};

/**
 * One text button with today's recipe. The kit's button owns the type and the
 * press; the classes are today's own spelling, so the two arms compare.
 */
export const buttonView = <Msg>(h: Html.H<Msg>, options: ButtonOptions<Msg>) =>
  Button(h, {
    onPress: options.on,
    props: { disabled: options.disabled === true },
  })
    .attr(
      "class",
      Arr.join(
        Arr.filter(
          ["mdv-button", `mdv-button--${options.variant}`, options.class],
          (token): token is string => token !== undefined && token !== "",
        ),
        " ",
      ),
    )
    .attrs({
      ...(options.controls === undefined ? {} : { "aria-controls": options.controls }),
      ...(options.expanded === undefined
        ? {}
        : { "aria-expanded": options.expanded ? "true" : "false" }),
      ...(options.hasPopup === undefined ? {} : { "aria-haspopup": options.hasPopup }),
      ...options.data,
    })
    .children(options.children);

/**
 * A kit button with today's recipe and an accessible name. The caller's icon is
 * the child, so the DOM matches the React control's, and no inline style is
 * produced: the sheet owns the look.
 */
export const iconButton = <Msg>(h: Html.H<Msg>, options: IconButtonOptions<Msg>) =>
  Button(h, { onPress: options.on })
    .attr("class", options.class ?? ICON_BUTTON_CLASS)
    .attr("aria-label", options.label)
    .attrs({
      ...(options.title === undefined ? {} : { title: options.title }),
      ...(options.pressed === undefined
        ? {}
        : { "aria-pressed": options.pressed ? "true" : "false" }),
      ...(options.controls === undefined ? {} : { "aria-controls": options.controls }),
      ...(options.expanded === undefined
        ? {}
        : { "aria-expanded": options.expanded ? "true" : "false" }),
      ...options.data,
    })
    .children(...options.children);

/**
 * The first tab stop: a keyboard reader leaves the chrome without tabbing it.
 * It points at the reading surface, so the target's `tabindex="-1"` is what
 * makes the jump land with focus.
 */
export const skipLink = <Msg>(h: Html.H<Msg>) =>
  h.a.attr("class", SKIP_LINK_CLASS).attrs({ href: READING_SURFACE }).children("Skip to document");

/**
 * The polite live region: the page's one announced status line, inside the
 * banner landmark and empty at mount. Announcing a patch is a later slice's
 * Command, not this module's write.
 */
export const statusRegion = <Msg>(h: Html.H<Msg>, sentence: string | null = null) =>
  h.p
    .attr("class", STATUS_CLASS)
    .attr("aria-live", "polite")
    .children(sentence ?? "");

export const GROUP_CLASS = "mdv-inspector__group";
export const GROUP_TITLE_CLASS = "mdv-inspector__group-title";
export const SEGMENTED_CLASS = "mdv-segmented";
export const SEGMENT_CLASS = "mdv-segment";
export const SEGMENT_GLYPH_CLASS = "preview-preset-glyph";

/**
 * One titled area of effect. The section names itself by its heading, so a
 * reader hears "Reading, group" once and every control inside keeps its own
 * name; `id` is the caller's, because a generated one would differ per render.
 */
export const groupView = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly id: string;
    readonly title: string;
    readonly children: readonly (View.Content<Msg> | null)[];
  },
) =>
  h.section
    .attr("class", GROUP_CLASS)
    .attr("aria-labelledby", options.id)
    .children(
      h.h3.attr("class", GROUP_TITLE_CLASS).attr("id", options.id).children(options.title),
      ...options.children,
    );

export type SegmentOption<Msg> = {
  readonly value: string;
  /** The segment's accessible name; the glyph is what it shows. */
  readonly label: string;
  /** The glyph the segment shows; a plain string is text, as today draws it. */
  readonly content: View.Content<Msg> | string;
};

/**
 * One choice among closely related values, all visible. The fieldset names the
 * group and each segment is a pressed button, exactly as today's control: no
 * radio group, so no keyboard model is invented for it.
 */
export const segmentedView = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly label: string;
    readonly value: string;
    readonly options: readonly SegmentOption<Msg>[];
    readonly data: Readonly<Record<string, string>>;
    /** One message per press: the control does not name it, the caller does. */
    readonly on: (value: string) => Msg;
    /** The whole pair waits while a request is between its cancel and its frame. */
    readonly disabled?: boolean | undefined;
  },
) =>
  h.fieldset.attr("class", "mdv-field").children(
    h.legend.attr("class", "mdv-field__label").children(options.label),
    h.div
      .attr("class", SEGMENTED_CLASS)
      .attrs(options.data)
      .children(
        ...Arr.map(options.options, (option) =>
          Button(h, {
            onPress: options.on(option.value),
            props: { disabled: options.disabled === true },
          })
            .attr("class", SEGMENT_CLASS)
            .attr("aria-label", option.label)
            .attr("aria-pressed", options.value === option.value ? "true" : "false")
            .children(
              h.span
                .attr("class", SEGMENT_GLYPH_CLASS)
                .attr("aria-hidden", "true")
                .children(option.content),
            ),
        ),
      ),
  );

export type SwitchOptions<Msg> = {
  /** The control's own id, so the label's `for` and the switch's name agree. */
  readonly id: string;
  readonly label: string;
  readonly checked: boolean;
  readonly description?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly on: Msg;
};

/**
 * One on/off setting in a list row, as the page's controls paint it: the
 * label and its description beside a switch role on a real button. The id is
 * the caller's, because a frame on the specimen keeps it across a render.
 */
export const switchView = <Msg>(h: Html.H<Msg>, options: SwitchOptions<Msg>) => {
  const labelId = `${options.id}-label`;
  const descriptionId = `${options.id}-description`;
  return h.div.attr("class", "mdv-field mdv-inspector__row").children(
    h.span
      .attr("class", "mdv-field")
      .children(
        h.label
          .attr("for", options.id)
          .attr("id", labelId)
          .attr("class", "mdv-inspector__title")
          .children(options.label),
        options.description === undefined
          ? null
          : h.span
              .attr("class", "mdv-inspector__description")
              .attr("id", descriptionId)
              .children(options.description),
      ),
    Button(h, { onPress: options.on, props: { disabled: options.disabled === true } })
      .attrs({
        id: options.id,
        role: "switch",
        "aria-checked": options.checked ? "true" : "false",
        "aria-labelledby": labelId,
        ...(options.description === undefined ? {} : { "aria-describedby": descriptionId }),
      })
      .attr("class", "mdv-switch"),
  );
};

export type DropdownOption = {
  readonly value: string;
  readonly label: string;
};

export type DropdownOptions<Msg> = {
  /** The visible field label; it names the trigger and the listbox. */
  readonly label: string;
  /** The caller's stable id: it names the list, its rows and its trigger. */
  readonly id: string;
  readonly value: string;
  readonly options: readonly DropdownOption[];
  /** The `data-*` hooks the browser assertions read; they sit on the trigger. */
  readonly data: Readonly<Record<string, string>>;
  readonly open: boolean;
  readonly active: number;
  /** Where the open list sits; absent while it is closed. */
  readonly placement: Placement | null;
  /** An arrow on the trigger opens the list at the row the message carries. */
  readonly onOpen: (active: number) => Msg;
  /** Escape, a choice or Tab close it; only Escape and a choice return focus. */
  readonly onClose: (returnFocus: boolean) => Msg;
  readonly onMove: (index: number) => Msg;
  readonly onChoose: (value: string) => Msg;
  /** The mount whose listeners the dropdown's own element runs. */
  readonly triggerMount?: Mount.Issued<Msg, never, HTMLElement, never> | undefined;
  readonly layerMount?: Mount.Issued<Msg, never, HTMLElement, never> | undefined;
};

/**
 * The open list's placement, spelled as the DOM spells `style.cssText` and as
 * React therefore writes it: one declaration per pair, a space after each
 * colon, and a trailing semicolon. The kit's style map writes the same
 * declarations without the spaces, so the string is React's, not the map's.
 */
export const placementStyle = (placement: Placement): string =>
  `top: ${String(placement.top)}px; left: ${String(placement.left)}px; width: ${String(placement.width)}px;`;

/**
 * One closed trigger and one listbox, always in the DOM, spelled as today's
 * The page spells it: the same ids, the same ARIA relations and the
 * same rows, so a comparison against React's own `Dropdown` is a comparison a
 * reader could make. The open list carries the trigger's measured rect and no
 * look of its own; every class goes through `attr("class", …)` so the design
 * scan reads the ported spelling.
 */
export const dropdownView = <Msg>(h: Html.H<Msg>, options: DropdownOptions<Msg>) => {
  const { id } = options;
  const labelId = `${id}-label`;
  const valueId = `${id}-value`;
  const selected = Math.max(
    0,
    Option.getOrElse(
      Arr.findFirstIndex(options.options, (option) => option.value === options.value),
      () => -1,
    ),
  );
  const current = options.options[selected];
  const trigger = h.button
    .attr("class", "mdv-dropdown__trigger")
    .attrs({
      type: "button",
      id: `${id}-trigger`,
      "aria-label": options.label,
      "aria-haspopup": "listbox",
      "aria-expanded": options.open ? "true" : "false",
      "aria-controls": id,
      "aria-describedby": valueId,
      "data-value": options.value,
      ...options.data,
    })
    .on("click", options.open ? options.onClose(true) : options.onOpen(selected))
    .children(
      h.span
        .attr("class", "mdv-dropdown__value")
        .attr("id", valueId)
        .children(current?.label ?? ""),
      glyph(h, "chevron"),
    );
  const popup = h.div
    .attrs({
      id,
      role: "listbox",
      "aria-labelledby": labelId,
      "aria-activedescendant": `${id}-${String(options.active)}`,
      tabindex: "-1",
      hidden: options.open ? undefined : "",
    })
    .attr("class", "mdv-dropdown__popup")
    .children(
      ...Arr.map(options.options, (option, index) =>
        h.div
          .attrs({
            id: `${id}-${String(index)}`,
            role: "option",
            "aria-selected": option.value === options.value ? "true" : "false",
            ...(index === options.active ? { "data-active": "true" } : {}),
            "data-option-value": option.value,
          })
          .attr("class", "mdv-dropdown__option")
          .on("pointerenter", options.onMove(index))
          .on("click", options.onChoose(option.value))
          .children(option.label),
      ),
    );
  const placed =
    options.placement === null ? popup : popup.attr("style", placementStyle(options.placement));
  // The layer's own watch runs on the container, so the trigger and the list
  // are both inside it and one press test covers the pair.
  const container = h.div
    .attr("class", "mdv-field mdv-dropdown")
    .attr("data-dropdown", options.label);
  return (
    options.layerMount === undefined ? container : container.onMount(options.layerMount)
  ).children(
    h.span.attr("class", "mdv-field__label").attr("id", labelId).children(options.label),
    options.triggerMount === undefined ? trigger : trigger.onMount(options.triggerMount),
    placed,
  );
};

/** A decorative count beside an accessible name, absent at zero. */
export const countBadge = <Msg>(h: Html.H<Msg>, count: number) =>
  count === 0
    ? null
    : h.span.attr("class", BADGE_CLASS).attr("aria-hidden", "true").children(String(count));

/** One alert recipe: the reader hears it, and the tone names its colour. */
export const bannerLandmark = <Msg>(
  h: Html.H<Msg>,
  options: { readonly tone: BannerTone; readonly children: string },
) =>
  h.div
    .attr("role", "alert")
    .attr(
      "class",
      options.tone === "warning"
        ? BANNER_CLASS
        : `${BANNER_CLASS} ${BANNER_CLASS}--${options.tone}`,
    )
    .children(options.children);
