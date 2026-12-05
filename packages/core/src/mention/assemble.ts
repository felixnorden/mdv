import type { Element, ElementContent, Text } from "hast";
import { Match } from "effect";

import type { MentionKind, MentionTokenShape } from "./adapters.ts";
import { MENTION_ATTR_KIND, MENTION_ATTR_REASON, MENTION_ATTR_SOURCE } from "./reasons.ts";
import type { MentionOutcome } from "./resolver.ts";

/** A resolved identity chip is tinted text carrying the raw token as its title. */
export const MENTION_CHIP_CLASS = "mdv-mention-chip";

/** A resolved custom emoji is a generated-origin span holding `:name:`. */
export const MENTION_EMOJI_CLASS = "mdv-mention-emoji";

const textNode = (value: string): Text => ({ type: "text", value });

/** The sigil a resolved identity chip shows before its handle. */
const sigilFor = (kind: MentionKind): string =>
  Match.value(kind).pipe(
    Match.when("channel", () => "#"),
    Match.whenOr("user", "role", () => "@"),
    Match.orElse(() => ""),
  );

const elementNode = (
  tagName: string,
  properties: Element["properties"],
  children: ElementContent[],
): Element => ({ type: "element", tagName, properties, children });

/**
 * One occurrence's nodes. A resolved occurrence becomes its chip; an unresolved
 * one keeps the author's exact characters, and a missing outcome never shows a
 * chip the resolver did not answer.
 */
export const mentionLeaf = (
  token: MentionTokenShape,
  outcome: MentionOutcome | undefined,
): ElementContent[] =>
  Match.value(outcome).pipe(
    Match.when(undefined, () => [textNode(token.raw)]),
    Match.tag("pending", () => [textNode(token.raw)]),
    Match.tag("unresolved", (unresolved) => [
      elementNode(
        "span",
        {
          [MENTION_ATTR_REASON]: unresolved.reason,
          [MENTION_ATTR_KIND]: token.kind,
          [MENTION_ATTR_SOURCE]: token.raw,
        },
        [textNode(token.raw)],
      ),
    ]),
    Match.tag("resolved", (resolved) =>
      Match.value(resolved.chip).pipe(
        Match.tag("emoji", (chip) => [
          elementNode("span", { className: [MENTION_EMOJI_CLASS] }, [textNode(`:${chip.name}:`)]),
        ]),
        Match.tag("handle", (chip) => [
          elementNode("span", { className: [MENTION_CHIP_CLASS], title: token.raw }, [
            textNode(`${sigilFor(token.kind)}${chip.handle}`),
          ]),
        ]),
        Match.tag("text", (chip) => [textNode(chip.text)]),
        Match.exhaustive,
      ),
    ),
    Match.exhaustive,
  );
