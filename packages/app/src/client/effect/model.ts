/**
 * The ported page's Model, and the one derivation that makes it. `initModel`
 * reads the two values the entry hands it — the appearance seed the served page
 * carried and the session — and nothing else: no clock, no storage, no DOM, so
 * the same inputs give the same Model on every load.
 *
 * No view types escape this module. `mount.ts` composes these Schemas with the
 * frame's view, and `view/frame.ts` reads the Model defined here.
 */
import type { SessionMessage } from "@mdv/core/protocol";
import { Schema } from "effect";

import type { AppearanceSeed } from "../../appearance-seed.ts";
import { fileNameLineOf, headingOf } from "../session.ts";

/** `system` follows the reader's OS; it is never a painted theme. */
const MODES = ["system", "light", "dark"] as const;

/** One scheme's two configured theme names, as a session or a seed carries them. */
const ThemePairSchema = Schema.Struct({
  light: Schema.NullOr(Schema.String),
  dark: Schema.NullOr(Schema.String),
});

/**
 * The seed's shape, so the entry's prop needs no second reader: `normalizeSeed`
 * already returns exactly this from the served page.
 */
export const SeedSchema = Schema.Struct({
  mode: Schema.NullOr(Schema.Literals(MODES)),
  page: ThemePairSchema,
  code: ThemePairSchema,
});

/**
 * What the entry mounts and re-drives with: the seed the page was served with,
 * and the newest session, or `null` before the first one arrives.
 */
export const FramePropsSchema = Schema.Struct({
  seed: Schema.NullOr(SeedSchema),
  // The wire's own decoder owns the session's shape, so this arm never declares
  // a second one; the TypeScript contract below still names the real message.
  session: Schema.Any,
});

export type FrameProps = {
  readonly seed: AppearanceSeed | null;
  readonly session: SessionMessage | null;
};

/** Everything the page paints from before a message changes it. */
const AppearanceSchema = Schema.Struct({
  mode: Schema.Literals(MODES),
  page: ThemePairSchema,
  code: ThemePairSchema,
});

export const ModelSchema = Schema.Struct({
  appearance: AppearanceSchema,
  identity: Schema.Struct({
    /** The tab's name: the session's heading, or the page's own name. */
    title: Schema.String,
    /** The page's only h1, absent until a session names the document. */
    heading: Schema.NullOr(Schema.String),
    /** The file line, present only while the session asks for it. */
    fileName: Schema.NullOr(Schema.String),
  }),
  states: Schema.Struct({
    /** The shell's inspector: `closed` until the chrome slice moves it. */
    inspector: Schema.Literals(["closed", "open"]),
    /** The rail's gutter: off while the frame renders no rail. */
    outline: Schema.Boolean,
  }),
});

export type Model = typeof ModelSchema.Type;

/**
 * The seed wins the appearance it carries, because it is the value the served
 * page already painted. The session fills only the slots a page served before
 * its first session frame cannot know.
 */
export const appearanceOf = (props: FrameProps): Model["appearance"] => ({
  mode: props.seed?.mode ?? props.session?.themeMode ?? "system",
  page: props.seed?.page ?? {
    light: props.session?.pageThemeLight ?? null,
    dark: props.session?.pageThemeDark ?? null,
  },
  code: props.seed?.code ?? {
    light: props.session?.codeThemeLight ?? null,
    dark: props.session?.codeThemeDark ?? null,
  },
});

/**
 * The heading falls back through the session's title, a document title, and the
 * file name, in the order `headingOf` already states; before the first session
 * frame there is none of the three, so the toolbar holds no h1 yet.
 */
export const identityOf = (props: FrameProps): Model["identity"] => {
  const heading = headingOf(props.session, null, null);
  return {
    title: heading ?? "Preview",
    heading,
    fileName: fileNameLineOf(props.session, null, null),
  };
};

/**
 * The whole init: the two derivations above, and the frame's own starting
 * states. A session change re-derives the first two through `update`; the states
 * belong to the chrome the frame does not render yet.
 */
export const initModel = (props: FrameProps): Model => ({
  appearance: appearanceOf(props),
  identity: identityOf(props),
  states: { inspector: "closed", outline: false },
});

/**
 * The one transition's fields: immutable props plus the session a message
 * carries. Pure, so `update` is a read and a merge, and a test can prove it
 * without a host.
 */
export const sessionFields = (
  props: FrameProps,
  session: SessionMessage | null,
): Pick<Model, "appearance" | "identity"> => ({
  appearance: appearanceOf({ seed: props.seed, session }),
  identity: identityOf({ seed: null, session }),
});
