// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui is @stability unstable API: the page's markup is the ported arm's.
/**
 * The reading surface and the shell, as markup over plain data. The regions
 * pass the values they read; no module here names a message or an atom.
 *
 * The shell's states are today's spelling: the settings panel is the inspector,
 * the sheet yields the page, and the rail's gutter is on exactly while the rail
 * renders. The reading surface keeps the reconnect notice, the store's banner,
 * the block list, and the line-number attribute the sheet reads.
 */
import { Array as Arr, Record as Rec, pipe } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { bannerSentence } from "../export-copy.ts";
import { reconnectSentence } from "../reconnect-copy.ts";
import { layoutStyleOf } from "../session.ts";
import type { PreviewState } from "../store.ts";
import type { Reading } from "../atoms.ts";
import { bannerLandmark } from "../controls.ts";
import { blocksView } from "./blocks.ts";

/** The shell's custom properties, spelled as React writes them. */
const styleOf = (session: PreviewState["session"]): string | undefined => {
  const style = layoutStyleOf(session);
  if (style === undefined) return undefined;
  return pipe(
    Rec.toEntries(style),
    Arr.map(([name, value]) => `${name}: ${value};`),
    Arr.join(" "),
  );
};

export type ShellInput<Msg, R> = {
  readonly chrome: "nothing" | "settings" | "issues";
  readonly sheet: boolean;
  readonly outline: boolean;
  readonly session: PreviewState["session"];
  readonly children: readonly (View.Content<Msg, R> | null)[];
};

/** The page's outer element: the states, the axes' style, and the regions in order. */
export const shellView = <Msg, R>(h: Html.H<Msg>, input: ShellInput<Msg, R>) =>
  h.div
    .attr("class", "preview-shell")
    .attrs({
      "data-inspector": input.chrome === "settings" && !input.sheet ? "open" : "closed",
      "data-export": input.sheet ? "open" : undefined,
      "data-outline": input.outline ? "on" : undefined,
      style: styleOf(input.session),
    })
    .children(...input.children);

export type ReadingInput = {
  /** The reading surface's own value; a session's chrome never reaches it. */
  readonly document: Reading;
  /** The shell yields the reading surface while the sheet is open. */
  readonly sheet: boolean;
  readonly lineNumbers: boolean;
  /** The closes since the last frame, or none while the page is settled. */
  readonly reconnect: number | null;
};

/**
 * The reading surface: the reconnect notice first, the store's banner second,
 * and the block list under the skip link's own target.
 */
export const readingView = <Msg>(h: Html.H<Msg>, input: ReadingInput) =>
  h.main
    .attrs({ id: "preview-main", inert: input.sheet ? "" : undefined })
    .attr("class", "preview-main")
    .children(
      h.div.attr("class", "preview-document").children(
        input.document.banner === null && input.reconnect !== null
          ? bannerLandmark(h, {
              tone: "warning",
              children: reconnectSentence(input.reconnect),
            })
          : null,
        input.document.banner === null
          ? null
          : bannerLandmark(h, {
              tone: input.document.banner.tone,
              children: bannerSentence(input.document.banner),
            }),
        h.article
          .attrs({
            id: "preview-document",
            tabindex: "-1",
            "data-line-numbers": input.lineNumbers ? "on" : undefined,
          })
          .attr("class", "preview-body")
          .children(...blocksView(h, input.document)),
      ),
    );
