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
    .attr("class", ICON_BUTTON_CLASS)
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
