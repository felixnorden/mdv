// @effect-diagnostics unstableApiUsage:off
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
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button } from "effect/ui/kit";

import type { BannerTone } from "../banner-tone.ts";

/** The class tokens each control carries, as the React chrome spells them. */
export const SKIP_LINK_CLASS = "mdv-skip-link";
export const STATUS_CLASS = "preview-status";
export const BADGE_CLASS = "mdv-badge";
export const BANNER_CLASS = "mdv-banner";
/** Today's icon-button recipe, as `system/controls.tsx` writes it. */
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
export const statusRegion = <Msg>(h: Html.H<Msg>) =>
  h.p.attr("class", STATUS_CLASS).attr("aria-live", "polite");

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
  readonly content: View.Content<Msg>;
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
  },
) =>
  h.fieldset.attr("class", "mdv-field").children(
    h.legend.attr("class", "mdv-field__label").children(options.label),
    h.div
      .attr("class", SEGMENTED_CLASS)
      .attrs(options.data)
      .children(
        ...options.options.map((option) =>
          Button(h, { onPress: options.on(option.value) })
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
