// @effect-diagnostics schemaNumber:off
// @effect-diagnostics unstableApiUsage:off
import { Clock, Context, Effect, Layer, Path, Schema } from "effect";
import { Digest } from "effect/crypto";
import type { ElementContent, Properties } from "hast";

import { collectDocument, createMarkdownIt, parseBody, type Token } from "./blocks.ts";
import type { Block, DocumentModel } from "./document.ts";
import { resolveImageSources } from "./assets.ts";
import { fallbackBody, reservationBody } from "./diagram-body.ts";
import { readFrontMatter } from "./front-matter.ts";
import { hashBlock } from "./hash.ts";
import { CodeHighlighting } from "./highlight.ts";
import { optionsHash, type RenderOptions } from "./options.ts";
import { sanitizeFragment } from "./raw-html.ts";
import { reservationPx } from "../diagram/reservation.ts";
import { collectMentions } from "../mention/collect.ts";
import { buildMentionDiagnostics, isMentionDiagnosticsEmpty } from "../mention/diagnostics.ts";
import { readMentionProfile } from "../mention/profile.ts";
import type { MentionProfileProblem } from "../mention/profile.ts";
import { MENTION_ATTR_KNOWN, MENTION_ATTR_REASON } from "../mention/reasons.ts";
import {
  MentionResolver,
  deferredOutcome,
  isOfflineKind,
  mentionKeySignature,
  unresolved,
  type MentionOutcome,
} from "../mention/resolver.ts";

export const RenderStageSchema = Schema.Literals([
  "frontMatter",
  "parse",
  "inline",
  "highlight",
  "assemble",
  "assets",
  "hash",
]);

export class RenderError extends Schema.TaggedError<
  RenderError,
  { readonly brand: unique symbol }
>()("RenderError", {
  stage: RenderStageSchema,
  line: Schema.Number,
  message: Schema.String,
}) {}

const describeCause = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

/**
 * The fixed stage order: front matter → parse → inline/raw HTML → highlight →
 * assemble → hash. Later stages depend on it, so tests assert the stage and the
 * line.
 */
export class Renderer extends Context.Service<
  Renderer,
  {
    readonly render: (
      source: string,
      options: RenderOptions,
      mentionMode?: "await" | "defer",
    ) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
  }
>()("@mdv/core/render/renderer") {
  static readonly layer: Layer.Layer<
    Renderer,
    never,
    CodeHighlighting | Digest.Digest | Path.Path | MentionResolver
  > = Layer.effect(
    Renderer,
    Effect.gen(function* () {
      const highlighting = yield* CodeHighlighting;
      const paths = yield* Path.Path;
      // Captured here, never required by `render`, so its environment stays `Digest`.
      const mentions = yield* MentionResolver;

      const render = Effect.fn("Renderer.render")(function* (
        source: string,
        options: RenderOptions,
        mentionMode: "await" | "defer" = "await",
      ) {
        const salt = yield* optionsHash(options);
        const frontMatter = readFrontMatter(source);
        const { profile, problem } = readMentionProfile(frontMatter?.root ?? null);
        const markdownIt = createMarkdownIt(options, profile);
        const body = frontMatter?.body ?? source;

        const tokens = parseBody(markdownIt, body);
        const { batch, byInlineToken } = collectMentions(tokens, profile);
        let outcomes: readonly MentionOutcome[] = [];
        if (batch.length > 0) {
          if (mentionMode === "defer") {
            const nowMillis = yield* Clock.currentTimeMillis;
            outcomes = batch.map((entry) => deferredOutcome(entry.key, nowMillis));
          } else {
            outcomes = yield* mentions.resolve(batch.map((entry) => entry.key));
          }
        }
        const mentionsPending =
          mentionMode === "defer" && batch.some((entry) => !isOfflineKind(entry.key.kind));
        const outcomeByKey = new Map<string, MentionOutcome>();
        for (const [index, entry] of batch.entries()) {
          outcomeByKey.set(
            mentionKeySignature(entry.key),
            outcomes[index] ?? unresolved("lookup_failed"),
          );
        }
        const outcomeOfToken = new Map<Token, MentionOutcome>();
        for (const [token, key] of byInlineToken) {
          const outcome = outcomeByKey.get(mentionKeySignature(key));
          if (outcome !== undefined) outcomeOfToken.set(token, outcome);
        }
        const mentionProblems = problem === null ? [] : [problem];
        const mentionRecord = buildMentionDiagnostics({
          batch,
          outcomes,
          problems: mentionProblems,
        });

        const collected = yield* Effect.try({
          try: () => collectDocument(markdownIt, body, options, tokens, outcomeOfToken),
          catch: (cause) =>
            RenderError.make({
              stage: "parse",
              line: 1,
              message: describeCause(cause),
            }),
        });
        const skeletons = collected.blocks;

        const blocks: Block[] = [];

        const languages = [
          ...new Set(
            skeletons.flatMap((skeleton) => (skeleton.kind === "code" ? [skeleton.lang] : [])),
          ),
        ];
        if (languages.length > 0) {
          // Best effort: a failed preload must not move the error line. The
          // per-block highlight retries and reports the exact line.
          yield* highlighting.preload(languages).pipe(Effect.ignore);
        }

        if (frontMatter !== null) {
          const frontMatterHast = yield* frontMatterBlock(frontMatter.range, salt, mentionProblems);
          blocks.push(frontMatterHast);
        }

        for (const skeleton of skeletons) {
          if (skeleton.kind === "diagram") {
            const floor = reservationPx(
              skeleton.classification.family,
              skeleton.range.endLine - skeleton.range.startLine + 1,
            );
            const diagramHast = yield* (
              skeleton.classification.coverage !== "covered"
                ? fallbackBody(highlighting, {
                    classification: skeleton.classification,
                    source: skeleton.source,
                    failure:
                      skeleton.classification.coverage === "undrawn" ? "undrawn" : "uncovered",
                  })
                : skeleton.translation !== null && !skeleton.translation.ok
                  ? fallbackBody(highlighting, {
                      classification: skeleton.classification,
                      source: skeleton.source,
                      failure: "untranslatable",
                      line: skeleton.translation.line,
                    })
                  : reservationBody(highlighting, {
                      classification: skeleton.classification,
                      floor,
                      source: skeleton.source,
                    })
            ).pipe(
              Effect.mapError((error) =>
                RenderError.make({
                  stage: "highlight",
                  line: skeleton.range.startLine,
                  message: error.message,
                }),
              ),
            );
            blocks.push({
              kind: "diagram",
              range: skeleton.range,
              hash: yield* hashBlock(diagramHast, salt),
              hast: diagramHast,
              diagram: {
                family: skeleton.classification.family,
                syntax: skeleton.classification.syntax,
                coverage: skeleton.classification.coverage,
                source: skeleton.source,
                translated:
                  skeleton.translation !== null && skeleton.translation.ok
                    ? skeleton.translation.text
                    : skeleton.source,
                ...(skeleton.translation !== null &&
                skeleton.translation.ok &&
                skeleton.translation.lines !== undefined
                  ? { lines: skeleton.translation.lines }
                  : {}),
              },
            });
            continue;
          }

          if (skeleton.kind === "code") {
            const pre = yield* highlighting
              .highlight({
                code: skeleton.code,
                lang: skeleton.lang,
              })
              .pipe(
                Effect.mapError((error) =>
                  RenderError.make({
                    stage: "highlight",
                    line: skeleton.range.startLine,
                    message: error.message,
                  }),
                ),
              );
            blocks.push({
              kind: "code",
              range: skeleton.range,
              hash: yield* hashBlock([pre], salt),
              hast: [pre],
            });
            continue;
          }

          if (skeleton.kind === "html") {
            const hast = yield* Effect.try({
              try: () => sanitizeFragment(skeleton.fragment),
              catch: (cause) =>
                RenderError.make({
                  stage: "assemble",
                  line: skeleton.range.startLine,
                  message: describeCause(cause),
                }),
            });
            const resolved = yield* resolveAssets(hast, skeleton.range.startLine, options, paths);
            blocks.push({
              kind: "html",
              range: skeleton.range,
              hash: yield* hashBlock(resolved, salt),
              hast: resolved,
            });
            continue;
          }

          const resolved = yield* resolveAssets(
            skeleton.hast,
            skeleton.range.startLine,
            options,
            paths,
          );
          blocks.push({
            kind: skeleton.kind,
            range: skeleton.range,
            hash: yield* hashBlock(resolved, salt),
            hast: resolved,
          });
        }

        return {
          title: frontMatter?.title ?? null,
          optionsHash: salt,
          blocks,
          headings: collected.headings,
          ...(isMentionDiagnosticsEmpty(mentionRecord) ? {} : { mentions: mentionRecord }),
          ...(mentionsPending ? { mentionsPending: true } : {}),
        };
      });

      return Renderer.of({ render });
    }),
  );
}

const elementNode = (
  tagName: string,
  properties: Properties,
  children: ElementContent[] = [],
): ElementContent => ({ type: "element", tagName, properties, children });

const frontMatterBlock = (
  range: Block["range"],
  salt: string,
  problems: readonly MentionProfileProblem[],
): Effect.Effect<Block, never, Digest.Digest> =>
  Effect.gen(function* () {
    // One empty element per document-level cause; a well-formed profile keeps
    // the block's hast empty and its hash unchanged.
    const hast: ElementContent[] = problems.map((problem) =>
      elementNode("span", {
        [MENTION_ATTR_REASON]: problem.reason,
        // Only the cause with a list carries it, so `invalid_profile` emits one.
        ...(problem.known.length === 0 ? {} : { [MENTION_ATTR_KNOWN]: problem.known.join(",") }),
      }),
    );
    return { kind: "frontMatter", range, hash: yield* hashBlock(hast, salt), hast };
  });

/** Resolve every image once, after assembly and before the block is hashed. */
const resolveAssets = (
  hast: ElementContent[],
  line: number,
  options: RenderOptions,
  path: Path.Path,
): Effect.Effect<ElementContent[], RenderError> =>
  Effect.try({
    try: () => resolveImageSources(hast, options, path),
    catch: (cause) => RenderError.make({ stage: "assets", line, message: describeCause(cause) }),
  });
