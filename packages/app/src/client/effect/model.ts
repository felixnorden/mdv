/**
 * The ported page's Model, and the one derivation that makes it. `initModel`
 * reads the two values the entry hands it — the appearance seed the served page
 * carried and the session — and nothing else: no clock, no storage, no DOM, so
 * the same inputs give the same Model on every load.
 *
 * No view types escape this module. `mount.ts` composes these Schemas with the
 * frame's view, and `view/frame.ts` reads the Model defined here.
 */
import {
  EXPORT_FORMATS,
  EXPORT_STAGES,
  DiagramPayloadSchema,
  type SessionMessage,
} from "@mdv/core/protocol";
import { Schema } from "effect";

import type { AppearanceSeed } from "../../appearance-seed.ts";
import type { PageThemeScheme, PageThemeSlots } from "../page-theme.ts";
import { fileNameLineOf, headingOf } from "../session.ts";
import { SCALE_PRESETS, WIDTH_PRESETS, type Presets } from "../view-presets.ts";

/** `system` follows the reader's OS; it is never a painted theme. */
const MODES = ["system", "light", "dark"] as const;

/** One painted scheme. The entry resolves `system` before the model sees it. */
const SCHEMES = ["light", "dark"] as const;

/** One panel at a time: today's page keeps a single `chrome` slot. */
const PANELS = ["none", "settings", "issues"] as const;

/** The two lists the Appearance group can open; one at a time, as today. */
const MENUS = ["pageTheme", "codeTheme"] as const;

/**
 * The export sheet's region: the format on the pair, the format the session
 * prefers, whether a destination can be derived at all, and the request's own
 * three facts as the shared reducer keeps them — a request in flight, a cancel
 * between its press and its frame, and the bar's last position.
 */
const ExportSchema = Schema.Struct({
  /** The sheet's chosen format; a close keeps it, an open resets it. */
  format: Schema.Literals(EXPORT_FORMATS),
  /** What the session prefers, so opening the sheet needs no prop. */
  preferred: Schema.Literals(EXPORT_FORMATS),
  /** True while the session reports that a destination can be derived. */
  canExport: Schema.Boolean,
  /** True from the Done press until the frame that answers it. */
  running: Schema.Boolean,
  /** Between a cancel press and the frame that answers it: the sheet waits. */
  cancelling: Schema.Boolean,
  /** The exporter's stage, typed by the wire's own union. */
  progress: Schema.NullOr(
    Schema.Struct({ stage: Schema.Literals(EXPORT_STAGES), fraction: Schema.Finite }),
  ),
});

/**
 * The reconnect notice's state: today's page counts the closes since the last
 * frame and clears the count on the next one, so `null` means the page is not
 * waiting and a number is the attempt a reader is looking at.
 */
const ReconnectSchema = Schema.Struct({ attempts: Schema.NullOr(Schema.Finite) });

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
 * The four facts the page paints from, in `axes.ts`'s own spelling: the one
 * write site (`applyView`) takes exactly this. The entry resolves them with the
 * page's boot rule, so the Model starts equal to the document.
 */
export const ViewSchema = Schema.Struct({
  pageTheme: Schema.String,
  colorMode: Schema.Literals(SCHEMES),
  width: Schema.Literals(WIDTH_PRESETS),
  scale: Schema.Literals(SCALE_PRESETS),
});

/** One remembered theme id per scheme: the page pair, and the code pair. */
export const SlotsSchema = Schema.Struct({ light: Schema.String, dark: Schema.String });

/**
 * The four facts a session frame re-resolves: the page pair, the code pair, the
 * mode axis and the theme it names. The entry resolves them (it owns storage and
 * the media query) and hands them over with the frame, so the fold stays pure.
 */
export const SessionAppearanceSchema = Schema.Struct({
  slots: SlotsSchema,
  code: SlotsSchema,
  colorMode: Schema.Literals(SCHEMES),
  pageTheme: Schema.String,
});

export type SessionAppearance = typeof SessionAppearanceSchema.Type;

/** One diagram region the page may settle, as the frame reads it from the document. */
export const DiagramRegionSchema = Schema.Struct({
  id: Schema.String,
  hash: Schema.String,
  diagram: DiagramPayloadSchema,
});

export type DiagramRegion = typeof DiagramRegionSchema.Type;

/** Where an open list sits, measured from its trigger's rect. */
export const PlacementSchema = Schema.Struct({
  top: Schema.Finite,
  left: Schema.Finite,
  width: Schema.Finite,
});

/**
 * The one open list, its active option and where it was placed. A closed list
 * keeps no placement: today's control clears the position when it closes.
 */
const MenuSchema = Schema.Struct({
  open: Schema.NullOr(Schema.Literals(MENUS)),
  active: Schema.Finite,
  placement: Schema.NullOr(PlacementSchema),
});

/**
 * The rail's two identities: the section at the reading line and the row the
 * roving tab stop sits on. Both are ids from the shared outline derivation; the
 * rows themselves are never stored, so a stored copy cannot disagree with the
 * document the frame paints.
 */
const RailSchema = Schema.Struct({
  active: Schema.NullOr(Schema.String),
  focused: Schema.NullOr(Schema.String),
});

export type MenuName = (typeof MENUS)[number];
export type Placement = typeof PlacementSchema.Type;

/**
 * What the entry mounts and re-drives with: the seed the page was served with,
 * the view the boot rule resolved, and the newest session, or `null` before the
 * first one arrives.
 */
export const FramePropsSchema = Schema.Struct({
  seed: Schema.NullOr(SeedSchema),
  // The wire's own decoder owns the session's shape, so this arm never declares
  // a second one; the TypeScript contract below still names the real message.
  session: Schema.Any,
  // The prepaint script painted these four attributes and the entry resolves
  // the same values, so the model never reads the environment itself.
  view: ViewSchema,
  slots: SlotsSchema,
  // The code sheets' two ids, resolved by the same boot rule: the display the
  // entry already read, so the code dropdown paints a name without a new read.
  code: SlotsSchema,
  // The display's own flag: a stored choice starts the page, not `false`.
  lineNumbers: Schema.Boolean,
  // The card a reader left open: today's page reopens the same one on a reload.
  chrome: Schema.Literals(PANELS),
});

export type FrameProps = {
  readonly seed: AppearanceSeed | null;
  readonly session: SessionMessage | null;
  readonly view: {
    readonly pageTheme: string;
    readonly colorMode: PageThemeScheme;
    readonly width: Presets["width"];
    readonly scale: Presets["scale"];
  };
  readonly slots: PageThemeSlots;
  readonly code: PageThemeSlots;
  readonly lineNumbers: boolean;
  readonly chrome: "none" | "settings" | "issues";
};

/** Everything the page paints from before a message changes it. */
const AppearanceSchema = Schema.Struct({
  mode: Schema.Literals(MODES),
  page: ThemePairSchema,
  code: ThemePairSchema,
});

export const ModelSchema = Schema.Struct({
  appearance: AppearanceSchema,
  /** The remembered page theme per scheme, and the one the page paints. */
  slots: SlotsSchema,
  /** The two code-sheet ids the display paints, as the entry resolved them. */
  code: SlotsSchema,
  view: ViewSchema,
  /** The one open list, if any: which it is, its active row and its placement. */
  menu: MenuSchema,
  /** The export sheet's four facts; the sheet itself paints from them. */
  export: ExportSchema,
  /** The reconnect notice: how many closes since the last frame, or none. */
  reconnect: ReconnectSchema,
  /** The rail's reading-line section and the row its roving tab stop sits on. */
  rail: RailSchema,
  identity: Schema.Struct({
    /** The tab's name: the session's heading, or the page's own name. */
    title: Schema.String,
    /** The page's only h1, absent until a session names the document. */
    heading: Schema.NullOr(Schema.String),
    /** The file line, present only while the session asks for it. */
    fileName: Schema.NullOr(Schema.String),
  }),
  states: Schema.Struct({
    /** The one open panel: today's page keeps `chrome` as a single slot. */
    chrome: Schema.Literals(PANELS),
    /** The modal sheet owns the page while it is open; the panels yield to it. */
    exporting: Schema.Boolean,
    lineNumbers: Schema.Boolean,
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
 * The export region from the newest session, as today's page reads it: the
 * preferred format is the session's own, or `pdf` before a session arrives, and
 * a destination exists only when the session says one can be derived. Nothing
 * is in flight before the first press.
 */
export const exportOf = (session: SessionMessage | null): Model["export"] => {
  const preferred = session?.exportFormat ?? "pdf";
  return {
    format: preferred,
    preferred,
    canExport: session?.canExport === true,
    running: false,
    cancelling: false,
    progress: null,
  };
};

/** The document facts the identity reads, or `null` before the first frame. */
export type DocumentSummary = {
  readonly title: string | null;
  readonly fileName: string | null;
};

/**
 * The heading falls back through the session's title, the document's title and
 * the file name, in the order `headingOf` already states; before any frame there
 * is none of the three, so the toolbar holds no h1 yet.
 */
export const identityOf = (
  session: SessionMessage | null,
  document: DocumentSummary | null,
): Model["identity"] => {
  const title = document?.title ?? null;
  const fileName = document?.fileName ?? null;
  const heading = headingOf(session, title, fileName);
  return {
    title: heading ?? "Preview",
    heading,
    fileName: fileNameLineOf(session, title, fileName),
  };
};

/**
 * The whole init: the two derivations above, and the frame's own starting
 * states. A session change re-derives the first two through `update`; the states
 * belong to the chrome the frame does not render yet.
 */
export const initModel = (props: FrameProps): Model => ({
  appearance: appearanceOf(props),
  slots: props.slots,
  code: props.code,
  view: props.view,
  menu: { open: null, active: 0, placement: null },
  export: exportOf(props.session),
  reconnect: { attempts: null },
  rail: { active: null, focused: null },
  identity: identityOf(props.session, null),
  states: {
    chrome: props.chrome,
    exporting: false,
    lineNumbers: props.lineNumbers,
  },
});
