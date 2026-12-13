// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off strictEffectProvide:off
// effect/ui* is @stability unstable API: the controls are the port's own markup.
/**
 * The control vocabulary's evidence, on the framework's own test host: each
 * control arrives with its existing recipe token, its accessible name, and no
 * inline style. The host renders the real `h`, so this proves what the browser
 * will show rather than what a double recorded.
 */
import { Array as Arr, Effect, Record as Rec, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Locator, TestHost } from "effect/ui/testing";
import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import {
  BADGE_CLASS,
  BANNER_CLASS,
  ICON_BUTTON_CLASS,
  READING_SURFACE,
  SKIP_LINK_CLASS,
  STATUS_CLASS,
  bannerLandmark,
  countBadge,
  iconButton,
  skipLink,
  statusRegion,
} from "./controls.ts";

const Pressed = UiSchema.TaggedEnum({ Settings: {} });

/** One header with every control, mounted on the test host. */
const Probe = Html.component({
  name: "ControlsProbe",
  props: Schema.Struct({ count: Schema.Finite }),
  model: Schema.Finite,
  message: Pressed,
}).make({
  init: ($) => $.props.count,
  update: ($) => $,
  view: (h, count) =>
    h.header.attr("role", "banner").children(
      skipLink(h),
      statusRegion(h),
      bannerLandmark(h, { tone: "error", children: "The export failed." }),
      countBadge(h, count),
      iconButton(h, {
        label: "Settings",
        title: "Settings",
        children: [h.span.attr("data-icon", "settings").children("⚙")],
        on: Pressed.Settings(),
      }),
      // A toggle states its state; a plain action has no attribute at all.
      iconButton(h, {
        label: "Line numbers",
        pressed: true,
        children: [h.span.attr("data-icon", "numbers").children("#")],
        on: Pressed.Settings(),
      }),
    ),
});

type Facts = {
  readonly skip: { readonly tag: string | undefined; readonly attrs: Record<string, string> };
  readonly status: Record<string, string>;
  readonly banner: Record<string, string>;
  readonly badge: Record<string, string> | undefined;
  readonly button: { readonly attrs: Record<string, string>; readonly text: string };
  readonly toggle: Record<string, string>;
};

/** A node's attributes, with the framework's optionality flattened for a test. */
const attrsOf = (node: TestHost.TestNode): Record<string, string> =>
  node._tag === "Element"
    ? Rec.fromEntries(Arr.filter(Rec.toEntries(node.attrs), ([, value]) => value !== undefined))
    : {};

const factsOf: (count: number) => Effect.Effect<Facts> = Effect.fnUntraced(
  function* (count: number) {
    const root = yield* TestHost.mount(Probe, { count });
    const skip = root.get(Locator.className(SKIP_LINK_CLASS));
    const status = root.get(Locator.className(STATUS_CLASS));
    const banner = root.get(Locator.className(BANNER_CLASS));
    const badge = root.query(Locator.className(BADGE_CLASS));
    const buttons = root.all(Locator.attr("class", /mdv-button--icon/u));
    const button = buttons[0];
    if (button === undefined) throw new Error("the icon button did not render");
    return {
      skip: { tag: skip.tag, attrs: attrsOf(skip) },
      status: attrsOf(status),
      banner: attrsOf(banner),
      badge: badge?._tag === "Element" ? attrsOf(badge) : undefined,
      button: { attrs: attrsOf(button), text: Locator.textOf(button) },
      toggle: attrsOf(buttons[1] ?? button),
    };
  },
  Effect.scoped,
  Effect.provide(TestHost.layer()),
);

describe("the gap controls", () => {
  it.effect("keeps the skip link first, pointing at the reading surface", () =>
    Effect.gen(function* () {
      const facts = yield* factsOf(3);

      expect(facts.skip.tag).toBe("a");
      expect(facts.skip.attrs["class"]).toBe(SKIP_LINK_CLASS);
      expect(facts.skip.attrs["href"]).toBe(READING_SURFACE);
      // No inline style anywhere: the recipe's sheet owns the look.
      expect(facts.skip.attrs["style"]).toBeUndefined();
    }),
  );

  it.effect("keeps the status region polite, off-screen chrome with no text of its own", () =>
    Effect.gen(function* () {
      const facts = yield* factsOf(3);

      expect(facts.status["class"]).toBe(STATUS_CLASS);
      expect(facts.status["aria-live"]).toBe("polite");
      expect(facts.status["style"]).toBeUndefined();
    }),
  );

  it.effect("keeps the alert recipe and its error tone", () =>
    Effect.gen(function* () {
      const facts = yield* factsOf(3);

      expect(facts.banner["role"]).toBe("alert");
      expect(facts.banner["class"]).toBe(`${BANNER_CLASS} ${BANNER_CLASS}--error`);
      expect(facts.banner["style"]).toBeUndefined();
    }),
  );

  it.effect("hides the count from assistive tech, and renders nothing at zero", () =>
    Effect.gen(function* () {
      const shown = yield* factsOf(3);
      const hidden = yield* factsOf(0);

      expect(shown.badge?.["aria-hidden"]).toBe("true");
      expect(shown.badge?.["class"]).toBe(BADGE_CLASS);
      // Zero is no badge at all, not an empty one.
      expect(hidden.badge).toBeUndefined();
    }),
  );

  it.effect("gives the kit button its recipe, its accessible name and no inline style", () =>
    Effect.gen(function* () {
      const facts = yield* factsOf(3);

      // The recipe is today's trio, character for character.
      expect(facts.button.attrs["class"]).toBe(ICON_BUTTON_CLASS);
      expect(facts.button.attrs["aria-label"]).toBe("Settings");
      expect(facts.button.attrs["title"]).toBe("Settings");
      expect(facts.button.attrs["type"]).toBe("button");
      expect(facts.button.attrs["style"]).toBeUndefined();
      // The caller's icon is the child; the name is the label, not the glyph.
      expect(facts.button.text).toBe("⚙");
      // A plain action carries no pressed state; a toggle states it.
      expect(facts.button.attrs["aria-pressed"]).toBeUndefined();
      expect(facts.toggle["aria-pressed"]).toBe("true");
      expect(facts.toggle["title"]).toBeUndefined();
    }),
  );
});
