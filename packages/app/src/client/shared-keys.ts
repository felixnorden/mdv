// @effect-diagnostics unstableApiUsage:off experimentalApiUsage:off
// effect/ui's atom sharing is @stability unstable API: a region reads the registry it declares.
/**
 * The shared keys a region lists in `reads`. One key per atom a region reads,
 * named in the region's own vocabulary.
 *
 * A key is the only way a region reaches an atom: a reader gets the value from
 * its own `AtomRegistry`, and `set` writes that registry through the atom
 * module's one mutation function. No region holds a registry of its own.
 */
import { UiAtom } from "effect/ui";

import {
  appearanceAtom,
  chromeAtom,
  codeAtom,
  announcementAtom,
  exportIntentAtom,
  exportJobAtom,
  exportOutcomeAtom,
  exportSheetAtom,
  frameAtom,
  identityAtom,
  issuesAtom,
  lineNumbersAtom,
  outlineAtom,
  railAtom,
  reconnectAtom,
  readingAtom,
  sessionAtom,
  slotsAtom,
  viewAtom,
} from "./atoms.ts";

/**
 * The reading surface's value: the blocks, the banner, and the one session fact
 * a block needs — never the session the toolbar and the panel paint.
 */
export const DocumentKey = UiAtom.share(readingAtom, { name: "document" });

/** The newest session, read from the document that holds it. */
export const SessionKey = UiAtom.share(sessionAtom, { name: "session" });

/** The issue card's derivation. */
export const IssuesKey = UiAtom.share(issuesAtom, { name: "issues" });

/** The rail's rows, from one derivation. */
export const OutlineKey = UiAtom.share(outlineAtom, { name: "outline" });

/** The toolbar's heading. */
export const IdentityKey = UiAtom.share(identityAtom, { name: "identity" });

/** The one open card. */
export const ChromeKey = UiAtom.share(chromeAtom, { name: "chrome" });

/** The rail's two identities. */
export const RailKey = UiAtom.share(railAtom, { name: "rail" });

/** The session's four resolved axes. */
export const AppearanceKey = UiAtom.share(appearanceAtom, { name: "appearance" });

/** The page's four axes. */
export const ViewKey = UiAtom.share(viewAtom, { name: "view" });

/** The remembered page pair. */
export const SlotsKey = UiAtom.share(slotsAtom, { name: "slots" });

/** The code pair. */
export const CodeKey = UiAtom.share(codeAtom, { name: "code" });

/** The display's line-number choice. */
export const LineNumbersKey = UiAtom.share(lineNumbersAtom, { name: "lineNumbers" });

/** The sheet's open state. */
export const ExportSheetKey = UiAtom.share(exportSheetAtom, { name: "exportSheet" });

/** The sheet's chosen format. */
export const ExportIntentKey = UiAtom.share(exportIntentAtom, { name: "exportIntent" });

/** The export request's three facts. */
export const ExportJobKey = UiAtom.share(exportJobAtom, { name: "exportJob" });

/** The reconnect notice's attempt count. */
export const ReconnectKey = UiAtom.share(reconnectAtom, { name: "reconnect" });

/** The newest wire frame, for the reading surface's settlements. */
export const FrameKey = UiAtom.share(frameAtom, { name: "frame" });

/** The page's one polite sentence. */
export const AnnouncementKey = UiAtom.share(announcementAtom, { name: "announcement" });

/** The last written export's file name. */
export const ExportOutcomeKey = UiAtom.share(exportOutcomeAtom, { name: "exportOutcome" });
