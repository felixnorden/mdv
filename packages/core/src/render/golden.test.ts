// @effect-diagnostics asyncFunction:off
// @effect-diagnostics strictEffectProvide:off
import { Array as Arr, ConfigProvider, Effect, Layer, Record as Rec, String as Str } from "effect";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { DocumentModel } from "./document.ts";
import { CodeHighlighting } from "./highlight.ts";
import { MentionResolver } from "../mention/resolver.ts";
import type { MentionTransport } from "../mention/transport.ts";
import { defaultRenderOptions } from "./options.ts";
import { Renderer } from "./renderer.ts";
import { rendererTestLayer } from "./test-layer.ts";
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

const fixtureOf = (name: string): string =>
  readFileSync(new URL(`../../../../fixtures/render-fidelity/${name}.md`, import.meta.url), "utf8");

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

const TOKEN = ConfigProvider.layer(ConfigProvider.fromUnknown({ DISCORD_TOKEN: "token" }));
const NO_TOKEN = ConfigProvider.layer(ConfigProvider.fromUnknown({}));

/**
 * The fixtures that prove the missing-credential outcome, and the offline-tier
 * fixture whose identity tokens must stay literal on that surface.
 */
const NO_CREDENTIAL = new Set<string>(["mentions-offline", "mentions-unresolved-credentials"]);

const layer = Layer.mergeAll(
  Renderer.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        CodeHighlighting.layer,
        // A fixed clock makes every relative phrase deterministic; the stub
        // transport keeps every fixture off the network.
        MentionResolver.layerOf({
          transport: mentionTransport,
          now: () => 1_712_345_678_000 + 7_200_000,
          budgetMillis: 5,
        }),
        rendererTestLayer,
      ),
    ),
  ),
  rendererTestLayer,
);

const render = (source: string, credential: boolean) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const renderer = yield* Renderer;
      return yield* renderer.render(source, defaultRenderOptions);
    }).pipe(Effect.provide(Layer.merge(layer, credential ? TOKEN : NO_TOKEN))),
  );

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
    it(`pins the ${name} fixture`, async () => {
      const document = await render(fixtureOf(name), !NO_CREDENTIAL.has(name));

      await expect(documentToHtml(document)).toMatchFileSnapshot(
        `__snapshots__/render-fidelity-${Str.replaceAll(name, "/", "-")}.html`,
      );
    });

    it(`keeps the ${name} fixture's blocks JSON`, async () => {
      const document = await render(fixtureOf(name), !NO_CREDENTIAL.has(name));

      for (const [index, block] of document.blocks.entries()) {
        expect(jsonUnsafe(block.hast), `blocks[${String(index)}]`).toBeNull();
        if (block.diagram !== undefined) {
          expect(jsonUnsafe(block.diagram), `blocks[${String(index)}].diagram`).toBeNull();
        }
      }
    });
  }

  it("pins the block models together", async () => {
    const documents = await Promise.all(
      Arr.map(FIXTURE_NAMES, (name) => render(fixtureOf(name), !NO_CREDENTIAL.has(name))),
    );

    expect(Arr.map(documents, modelOf)).toMatchSnapshot();
  });
});
