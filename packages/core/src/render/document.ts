import type { ElementContent } from "hast";

import type { BlockKind, LineRange } from "../model.ts";
import type { MentionDiagnostics } from "../mention/diagnostics.ts";
import type { DiagramPayload } from "../protocol.ts";
import type { HeadingEntry } from "./toc.ts";

/** One top-level block, sanitized, highlighted, and hashed. It carries no id. */
export type Block = {
  readonly range: LineRange;
  readonly kind: BlockKind;
  readonly hash: string;
  readonly hast: readonly ElementContent[];
  /** Present only for `kind: "diagram"`; the body is what the page displays. */
  readonly diagram?: DiagramPayload;
};

export type DocumentModel = {
  readonly title: string | null;
  readonly optionsHash: string;
  readonly blocks: readonly Block[];
  /** The renderer's heading entries, in document order, with the rendered ids. */
  readonly headings: readonly HeadingEntry[];
  /** Level-neutral: counts, identity entries, document-level causes. Never on the wire. */
  readonly mentions?: MentionDiagnostics;
  /** True while the first pass left lookup-backed mentions unresolved. */
  readonly mentionsPending?: boolean;
};
