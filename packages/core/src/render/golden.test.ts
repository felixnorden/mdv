// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, ConfigProvider, Effect, Layer, Record as Rec, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import type { DocumentModel } from "./document.ts";
import { CodeHighlightingBundledLayer } from "./highlight.ts";
import { MentionResolverLayer } from "../mention/resolver.ts";
import type { MentionTransport } from "../mention/transport.ts";
import { defaultRenderOptions } from "./options.ts";
import { Renderer, RendererLayer } from "./renderer.ts";
import { PlatformTestLayer } from "../test-platform.ts";
import { RendererTestLayer } from "./test-layer.ts";
import { documentToHtml } from "./to-html.ts";

const FIXTURE_NAMES = [
  "math",
  "toc",
  "extras",
  "heading-structure",
  "images-root",
  "images-remote",
  "images-data",
  "images-raw-img",
  "images-missing",
  "images-blocked",
  "images-unresolvable",
  "nested/images-relative",
  "themes",
  "diagrams-declared-language",
  "diagrams-first-line",
  "diagrams-translations",
  "diagrams-uncovered",
  "mentions-unprofiled",
  "mentions-claimed",
  "mentions-offline",
  "mentions-malformed",
  "mentions-invalid-profile",
  "mentions-scope-optional",
  "mentions-lookup",
  "mentions-unresolved-credentials",
  "mentions-unresolved-failed",
  "mentions-unresolved-rate",
  "mentions-unresolved-rejected",
] as const;

/** One committed render fixture, four directories above this file. */
const fixtureOf = Effect.fnUntraced(function* (
  name: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(`${import.meta.dirname}/../../../../fixtures/render-fidelity/${name}.md`)
    .pipe(Effect.orDie);
});

const GUILD_ROLES = [{ id: "111222333444555666", name: "mods" }];

/** The golden table: known ids answer, the three unresolved ids refuse by kind. */
const mentionTransport: MentionTransport = {
  lookup: (request) =>
    Effect.succeed(
      Str.endsWith(request.url, "/users/123456789012345678")
        ? { _tag: "answer", payload: { global_name: "Ada", username: "ada_old" } }
        : Str.endsWith(request.url, "/channels/987654321098765432")
          ? { _tag: "answer", payload: { name: "general" } }
          : Str.endsWith(request.url, "/users/323456789012345678")
            ? { _tag: "failed" }
            : Str.endsWith(request.url, "/users/423456789012345678")
              ? { _tag: "rateLimited" }
              : Str.endsWith(request.url, "/users/523456789012345678")
                ? { _tag: "rejected" }
                : { _tag: "failed" },
    ),
  roles: () => Effect.succeed({ _tag: "answer", payload: GUILD_ROLES }),
};

const DiscordTokenConfigLayer = ConfigProvider.layer(
  ConfigProvider.fromUnknown({ DISCORD_TOKEN: "token" }),
);
const NoDiscordTokenConfigLayer = ConfigProvider.layer(ConfigProvider.fromUnknown({}));

/**
 * The fixtures that prove the missing-credential outcome, and the offline-tier
 * fixture whose identity tokens must stay literal on that surface.
 */
const NO_CREDENTIAL = new Set<string>(["mentions-offline", "mentions-unresolved-credentials"]);

const GoldenRenderLayer = Layer.mergeAll(
  RendererLayer.pipe(
    Layer.provide(
      Layer.mergeAll(
        CodeHighlightingBundledLayer,
        // A fixed clock makes every relative phrase deterministic; the stub
        // transport keeps every fixture off the network.
        MentionResolverLayer({
          transport: mentionTransport,
          now: () => 1_712_345_678_000 + 7_200_000,
          budgetMillis: 5,
        }),
        RendererTestLayer,
      ),
    ),
  ),
  RendererTestLayer,
);

const GoldenCredentialLayer = (credential: boolean) =>
  Layer.merge(GoldenRenderLayer, credential ? DiscordTokenConfigLayer : NoDiscordTokenConfigLayer);

const renderIn = Effect.fnUntraced(function* (source: string) {
  const renderer = yield* Renderer;
  return yield* renderer.render(source, defaultRenderOptions);
});

/** One fixture render: the credential decides whether the token is supplied. */
const render = (source: string, credential: boolean) =>
  renderIn(source).pipe(Effect.provide(GoldenCredentialLayer(credential)));

/**
 * The first value a JSON wire cannot carry, or null. A block's tree crosses to
 * the page as an opaque envelope field, and the page's serializer refuses
 * anything JSON cannot hold — an own `undefined` member, a non-finite number, a
 * function — so the renderer must not produce one.
 */
const jsonUnsafe = (value: unknown): string | null => {
  if (value === undefined) return "undefined";
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (typeof value === "function" || typeof value === "bigint" || typeof value === "symbol") {
    return typeof value;
  }
  if (value === null || typeof value !== "object") return null;
  for (const child of Rec.values(value)) {
    const problem = jsonUnsafe(child);
    if (problem !== null) return problem;
  }
  return null;
};

/** Kinds, ranges, and hashes together, without duplicating the HAST goldens. */
const modelOf = (document: DocumentModel) => ({
  title: document.title,
  optionsHash: document.optionsHash,
  blocks: Arr.map(document.blocks, (block) => ({
    kind: block.kind,
    range: block.range,
    hash: block.hash,
  })),
});

describe("renderer fidelity goldens", () => {
  for (const name of FIXTURE_NAMES) {
    it.effect(`pins the ${name} fixture`, () =>
      Effect.gen(function* () {
        const source = yield* fixtureOf(name);
        const document = yield* render(source, !NO_CREDENTIAL.has(name));

        yield* Effect.promise(() =>
          expect(documentToHtml(document)).toMatchFileSnapshot(
            `__snapshots__/render-fidelity-${Str.replaceAll(name, "/", "-")}.html`,
          ),
        );
      }).pipe(Effect.provide(PlatformTestLayer)),
    );

    it.effect(`keeps the ${name} fixture's blocks JSON`, () =>
      Effect.gen(function* () {
        const source = yield* fixtureOf(name);
        const document = yield* render(source, !NO_CREDENTIAL.has(name));

        for (const [index, block] of document.blocks.entries()) {
          expect(jsonUnsafe(block.hast), `blocks[${String(index)}]`).toBeNull();
          if (block.diagram !== undefined) {
            expect(jsonUnsafe(block.diagram), `blocks[${String(index)}].diagram`).toBeNull();
          }
        }
      }).pipe(Effect.provide(PlatformTestLayer)),
    );
  }

  it.effect("pins the block models together", () =>
    Effect.gen(function* () {
      const documents = yield* Effect.forEach(
        FIXTURE_NAMES,
        (name) =>
          Effect.flatMap(fixtureOf(name), (source) => render(source, !NO_CREDENTIAL.has(name))),
        { concurrency: "unbounded" },
      );

      expect(Arr.map(documents, modelOf)).toMatchSnapshot();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
