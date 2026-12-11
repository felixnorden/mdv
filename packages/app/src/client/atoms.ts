// @effect-diagnostics unstableApiUsage:off
// effect/reactivity is @stability unstable API: the atom graph is the page's state.
/**
 * The page's state as one atom graph: the wire's document, the facts derived
 * from it, and the chrome's own values. Every atom is `keepAlive`, because its
 * value outlives the region that paints it, and every writable atom has exactly
 * one mutation function — no view sets the registry.
 *
 * A derived atom carries an equality function, so a patch that changes no
 * heading and no issue keeps the previous value object: a region reading it is
 * not re-rendered for a change it cannot paint.
 */
import { Array as Arr } from "effect";
import type { AtomRegistry } from "effect/reactivity";
import { Atom } from "effect/reactivity";

import { diagnosticsView, type DiagnosticsView } from "./diagnostics.ts";
import type { DiagnosticsLevel } from "@mdv/core/protocol";
import { levelOf } from "./diagnostics-level.ts";
import { outlineOf, type OutlineEntry } from "./outline-derive.ts";
import {
  emptyPreviewState,
  type ExportFormat,
  type ExportSlice,
  type PreviewState,
} from "./store.ts";
import type { InspectorCard, ChromeState } from "./inspector-state.ts";
import { Schema } from "effect";
import { DiagramRegionSchema, identityOf, type DocumentSummary, type Model } from "./model.ts";
import type { SessionAppearance } from "./session-appearance.ts";

/** The one export slice field the page paints while a request runs. */
export type ExportJob = Pick<ExportSlice, "pending" | "cancelling" | "progress"> & {
  /**
   * The drop that ended a request in flight. The sheet stays open with Done
   * enabled, so the failure is a value beside the job, not the job itself.
   */
  readonly failure: { readonly kind: "transport" } | null;
};

/** The rail's two identities: the section at the reading line, the focused row. */
export type Rail = { readonly active: string | null; readonly focused: string | null };

/** The reconnect notice's one fact: the attempt a reader is looking at. */
export type Reconnect = { readonly attempts: number | null };

/**
 * A page before its first frame. Fresh collections, because `emptyPreviewState`
 * is a module singleton and a shared Map would leak a write across pages.
 */
const emptyDocument = (): PreviewState => ({ ...emptyPreviewState, order: [], blocks: new Map() });

/** The wire's document, folded once at the ingest edge. */
export const documentAtom = Atom.make<PreviewState>(emptyDocument()).pipe(Atom.keepAlive);

/**
 * What the reading surface paints: the blocks, the banner, and the one session
 * fact a block needs. A session frame re-derives this, and every value that did
 * not move keeps its identity, so the blocks are not repainted for a theme.
 */
export const readingAtom = Atom.make((get) => {
  const document = get(documentAtom);
  return {
    order: document.order,
    blocks: document.blocks,
    banner: document.banner,
    diagnostics: levelOf(document.session),
  };
}).pipe(
  Atom.withEquality(
    (
      left: {
        readonly order: PreviewState["order"];
        readonly blocks: PreviewState["blocks"];
        readonly banner: PreviewState["banner"];
        readonly diagnostics: DiagnosticsLevel;
      },
      right: {
        readonly order: PreviewState["order"];
        readonly blocks: PreviewState["blocks"];
        readonly banner: PreviewState["banner"];
        readonly diagnostics: DiagnosticsLevel;
      },
    ) =>
      left.order === right.order &&
      left.blocks === right.blocks &&
      left.banner === right.banner &&
      left.diagnostics === right.diagnostics,
  ),
  Atom.keepAlive,
);

/** The reading surface's own value, as one type. */
export type Reading = typeof readingAtom extends Atom.Atom<infer A> ? A : never;

/** The newest session, read from the document that holds it. */
export const sessionAtom = Atom.make((get) => get(documentAtom).session).pipe(Atom.keepAlive);

const sameLines = (left: DiagnosticsView["lines"], right: DiagnosticsView["lines"]): boolean =>
  left.length === right.length &&
  Arr.every(
    left,
    (line, index) => line.reason === right[index]?.reason && line.count === right[index]?.count,
  );

const sameIdentityLines = (
  left: DiagnosticsView["identityLines"],
  right: DiagnosticsView["identityLines"],
): boolean =>
  left.length === right.length &&
  Arr.every(
    left,
    (line, index) =>
      line.raw === right[index]?.raw &&
      line.kind === right[index]?.kind &&
      line.reason === right[index]?.reason,
  );

const sameDocumentLines = (
  left: DiagnosticsView["documentLines"],
  right: DiagnosticsView["documentLines"],
): boolean =>
  left.length === right.length &&
  Arr.every(
    left,
    (line, index) =>
      line.reason === right[index]?.reason &&
      line.known.length === (right[index]?.known.length ?? -1) &&
      Arr.every(line.known, (name, at) => name === right[index]?.known[at]),
  );

/** One issue view moves only when a count, a line or a known name moves. */
const sameIssues = (left: DiagnosticsView, right: DiagnosticsView): boolean =>
  left === right ||
  (left.total === right.total &&
    sameLines(left.lines, right.lines) &&
    sameIdentityLines(left.identityLines, right.identityLines) &&
    sameDocumentLines(left.documentLines, right.documentLines));

/** The issue card's derivation, re-derived only when the session's level or a block moves it. */
export const issuesAtom = Atom.make((get) => {
  const document = get(documentAtom);
  return diagnosticsView({
    order: document.order,
    blocks: document.blocks,
    level: levelOf(document.session),
  });
}).pipe(Atom.withEquality(sameIssues), Atom.keepAlive);

const sameOutline = (left: readonly OutlineEntry[], right: readonly OutlineEntry[]): boolean =>
  left === right ||
  (left.length === right.length &&
    Arr.every(
      left,
      (entry, index) =>
        entry.id === right[index]?.id &&
        entry.text === right[index]?.text &&
        entry.level === right[index]?.level,
    ));

/** The rail's rows: a paragraph patch keeps the previous row objects. */
export const outlineAtom = Atom.make((get) => {
  const document = get(documentAtom);
  return outlineOf(document.order, document.blocks);
}).pipe(Atom.withEquality(sameOutline), Atom.keepAlive);

/** The document facts the identity reads. */
export const summaryOf = (document: PreviewState): DocumentSummary => ({
  title: document.title,
  fileName: document.fileName,
});

const sameIdentity = (left: Model["identity"], right: Model["identity"]): boolean =>
  left === right ||
  (left.title === right.title &&
    left.heading === right.heading &&
    left.fileName === right.fileName);

/** The toolbar's heading: a session and the document's title both feed it. */
export const identityAtom = Atom.make((get) =>
  identityOf(get(sessionAtom), summaryOf(get(documentAtom))),
).pipe(Atom.withEquality(sameIdentity), Atom.keepAlive);

/** The one open card; the toolbar writes it through the shared key. */
export const chromeAtom = Atom.make<ChromeState>("nothing").pipe(Atom.keepAlive);

/** The rail's two identities. */
export const railAtom = Atom.make<Rail>({ active: null, focused: null }).pipe(Atom.keepAlive);

/** The session's four resolved axes, resolved by the environment service. */
export const appearanceAtom = Atom.make<SessionAppearance | null>(null).pipe(Atom.keepAlive);

/** The sheet's chosen format, kept across a close. */
export const exportIntentAtom = Atom.make<ExportFormat>("pdf").pipe(Atom.keepAlive);

/** The export request the sheet paints: pending, cancelling, progress. */
export const exportJobAtom = Atom.make<ExportJob>({
  pending: null,
  cancelling: false,
  progress: null,
  failure: null,
}).pipe(Atom.keepAlive);

/** The sheet is open: the shell yields the page and the reading surface leaves the tab order. */
export const exportSheetAtom = Atom.make(false).pipe(Atom.keepAlive);

/** The four axes the page paints: the seed and every later chooser write them. */
export const viewAtom = Atom.make<Model["view"]>({
  pageTheme: "",
  colorMode: "light",
  width: "normal",
  scale: "normal",
}).pipe(Atom.keepAlive);

/** The remembered page theme per scheme. */
export const slotsAtom = Atom.make<Model["slots"]>({ light: "", dark: "" }).pipe(Atom.keepAlive);

/** The two code-sheet ids the display paints. */
export const codeAtom = Atom.make<Model["code"]>({ light: "", dark: "" }).pipe(Atom.keepAlive);

/** The display's line-number choice, remembered by the session. */
export const lineNumbersAtom = Atom.make(false).pipe(Atom.keepAlive);

/** The newest frame's settle facts, computed at the ingest edge, not settled there. */
export const SettleSchema = Schema.Struct({
  /** A patch moved blocks above the reader: the anchor is corrected after paint. */
  anchor: Schema.Boolean,
  /** A cursor, as the page's own placement rule reads it. */
  cursor: Schema.NullOr(
    Schema.Struct({
      blockId: Schema.String,
      fraction: Schema.Finite,
      seq: Schema.Finite,
      appliedSeq: Schema.Finite,
      mode: Schema.Literals(["middle", "top", "relative"]),
      smooth: Schema.Boolean,
    }),
  ),
  /** The covered diagram regions a frame asks for. */
  diagrams: Schema.Array(DiagramRegionSchema),
});

export type Settle = typeof SettleSchema.Type;

/** The newest frame's settle facts; the reading surface runs them as Commands. */
export const frameAtom = Atom.make<Settle | null>(null).pipe(Atom.keepAlive);

/** The last written export, so one announcement follows one written file. */
export const exportOutcomeAtom = Atom.make<{ readonly fileName: string } | null>(null).pipe(
  Atom.withEquality(
    (left: { readonly fileName: string } | null, right: { readonly fileName: string } | null) =>
      left === right || (left !== null && right !== null && left.fileName === right.fileName),
  ),
  Atom.keepAlive,
);

/** The page's one polite sentence: the export announcement writes it once. */
export const announcementAtom = Atom.make<string | null>(null).pipe(Atom.keepAlive);

/** The reconnect notice's attempt count. */
export const reconnectAtom = Atom.make<Reconnect>({ attempts: null }).pipe(Atom.keepAlive);

/** The document's one writer: the ingest edge. */
export const writeDocument = (registry: AtomRegistry.AtomRegistry, value: PreviewState): void => {
  registry.set(documentAtom, value);
};

/** The appearance's one writer: the ingest edge, on a session. */
export const writeAppearance = (
  registry: AtomRegistry.AtomRegistry,
  value: SessionAppearance | null,
): void => {
  registry.set(appearanceAtom, value);
};

/** The card's one writer: the toolbar, through the shared key. */
export const writeChrome = (registry: AtomRegistry.AtomRegistry, value: ChromeState): void => {
  registry.set(chromeAtom, value);
};

/** The one card a press leaves open: the same card closes, any other opens. */
export const toggledChrome = (current: ChromeState, card: InspectorCard): ChromeState =>
  current === card ? "nothing" : card;

/** The four axes' one writer: the seed and the panel's choices. */
export const writeView = (registry: AtomRegistry.AtomRegistry, value: Model["view"]): void => {
  registry.set(viewAtom, value);
};

/** The remembered page pair's one writer. */
export const writeSlots = (registry: AtomRegistry.AtomRegistry, value: Model["slots"]): void => {
  registry.set(slotsAtom, value);
};

/** The code pair's one writer. */
export const writeCode = (registry: AtomRegistry.AtomRegistry, value: Model["code"]): void => {
  registry.set(codeAtom, value);
};

/** The display's choice's one writer. */
export const writeLineNumbers = (registry: AtomRegistry.AtomRegistry, value: boolean): void => {
  registry.set(lineNumbersAtom, value);
};

/** The sheet's open state's one writer: the trigger and the two ways out. */
export const writeExportSheet = (registry: AtomRegistry.AtomRegistry, value: boolean): void => {
  registry.set(exportSheetAtom, value);
};

/** The export job's one writer: the sheet and the transport. */
export const writeExportJob = (registry: AtomRegistry.AtomRegistry, value: ExportJob): void => {
  registry.set(exportJobAtom, value);
};

/** The reconnect count's one writer: the transport's two edges. */
export const writeReconnect = (registry: AtomRegistry.AtomRegistry, value: Reconnect): void => {
  registry.set(reconnectAtom, value);
};

/** The newest frame's one writer: the ingest edge, in the same batch. */
export const writeFrame = (registry: AtomRegistry.AtomRegistry, value: Settle | null): void => {
  registry.set(frameAtom, value);
};

/** The written export's one writer: the ingest edge, from the result frame. */
export const writeExportOutcome = (
  registry: AtomRegistry.AtomRegistry,
  value: { readonly fileName: string } | null,
): void => {
  registry.set(exportOutcomeAtom, value);
};
