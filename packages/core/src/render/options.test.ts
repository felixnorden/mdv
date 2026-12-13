// @effect-diagnostics unstableApiUsage:off strictEffectProvide:off
import { Array as Arr, Effect, Order, Record as Rec, Result, Schema } from "effect";
import { Digest } from "effect/crypto";
import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import {
  defaultRenderOptions,
  optionsHash,
  RenderOptionsSchema,
  type RenderOptions,
} from "./options.ts";

const decode = (input: unknown) => Schema.decodeUnknownResult(RenderOptionsSchema)(input);

/** The salt with the WebCrypto digest, so a test reads one string per record. */
const saltOf = (options: RenderOptions) =>
  optionsHash(options).pipe(Effect.provide(Digest.layerWebCrypto));

/**
 * The generator cannot satisfy the four-unit `quotes` filter, so generation
 * widens that one field. The hash only reads the string, filter or not.
 */
const ArbitraryOptions = Schema.Struct({ ...RenderOptionsSchema.fields, quotes: Schema.String });

describe("RenderOptionsSchema", () => {
  it("decodes a record with all ten fields and the shipped defaults", () => {
    const result = decode({
      html: true,
      linkify: true,
      breaks: false,
      typographer: false,
      quotes: "all",
      langPrefix: "language-",
      xhtmlOut: false,
      tocListType: "ol",
      imageRoot: null,
      allowRemote: true,
    });

    expect(Result.isSuccess(result)).toBe(true);
    expect(Arr.sort(Rec.keys(defaultRenderOptions), Order.String)).toEqual([
      "allowRemote",
      "breaks",
      "html",
      "imageRoot",
      "langPrefix",
      "linkify",
      "quotes",
      "tocListType",
      "typographer",
      "xhtmlOut",
    ]);
  });

  it("fails decoding for a quotes value that is neither all nor four UTF-16 units", () => {
    const values = ["xy", "«»„", "a😀bc"];

    for (const quotes of values) {
      const result = decode({ ...defaultRenderOptions, quotes });
      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(String(result.failure)).toContain("quotes");
      }
    }
  });

  it("accepts all and a four-unit value and keeps the value it was given", () => {
    const all = decode({ ...defaultRenderOptions, quotes: "all" });
    const custom = decode({ ...defaultRenderOptions, quotes: "«»„‚" });

    expect(Result.isSuccess(all)).toBe(true);
    expect(Result.isSuccess(custom)).toBe(true);
    if (Result.isSuccess(custom)) expect(custom.success.quotes).toBe("«»„‚");
  });

  it("rejects a non-boolean html", () => {
    const input = { ...defaultRenderOptions, html: "no" };

    expect(Result.isFailure(Schema.decodeUnknownResult(RenderOptionsSchema)(input))).toBe(true);
    expect(defaultRenderOptions.html).toBe(true);
  });

  it("rejects an unknown list type", () => {
    const input = { ...defaultRenderOptions, tocListType: "table" };

    expect(Result.isFailure(Schema.decodeUnknownResult(RenderOptionsSchema)(input))).toBe(true);
  });
});

describe("optionsHash", () => {
  it.effect("is stable for the same record and changes when one option changes", () =>
    Effect.gen(function* () {
      const a = yield* saltOf(defaultRenderOptions);
      const a2 = yield* saltOf({ ...defaultRenderOptions });
      const b = yield* saltOf({ ...defaultRenderOptions, breaks: true });

      expect(a).toMatch(/^[0-9a-f]{16}$/);
      expect(a).toBe(a2);
      expect(a).not.toBe(b);
    }),
  );

  it.effect("hashes the canonical nine-member tuple, not the record's key order", () =>
    Effect.gen(function* () {
      const canonical = { ...defaultRenderOptions };
      const reordered = {
        allowRemote: defaultRenderOptions.allowRemote,
        imageRoot: defaultRenderOptions.imageRoot,
        tocListType: defaultRenderOptions.tocListType,
        xhtmlOut: defaultRenderOptions.xhtmlOut,
        langPrefix: defaultRenderOptions.langPrefix,
        quotes: defaultRenderOptions.quotes,
        typographer: defaultRenderOptions.typographer,
        breaks: defaultRenderOptions.breaks,
        linkify: defaultRenderOptions.linkify,
        html: defaultRenderOptions.html,
      };

      const reorderedSalt = yield* saltOf(reordered);
      const canonicalSalt = yield* saltOf(canonical);

      expect(reorderedSalt).toBe(canonicalSalt);
    }),
  );

  it.effect("changes the salt for each of the nine members", () =>
    Effect.gen(function* () {
      const variations = yield* Effect.forEach(
        [
          { html: false },
          { linkify: false },
          { breaks: true },
          { typographer: true },
          { quotes: "«»„‚" },
          { langPrefix: "lang-" },
          { tocListType: "ul" as const },
          { imageRoot: "/tmp/assets" },
          { allowRemote: false },
        ] as const,
        (variation) => saltOf({ ...defaultRenderOptions, ...variation }),
        { concurrency: 1 },
      );
      const base = yield* saltOf(defaultRenderOptions);
      const distinct = new Set([base, ...variations]);

      expect(distinct.size).toBe(10);
    }),
  );

  it.effect("keeps xhtmlOut out of the salt", () =>
    Effect.gen(function* () {
      const off = yield* saltOf(defaultRenderOptions);
      const on = yield* saltOf({ ...defaultRenderOptions, xhtmlOut: true });

      expect(on).toBe(off);
    }),
  );

  /** One valid alternate value per hashed member, derived from the generated record. */
  const SALT_MUTATIONS: ReadonlyArray<
    readonly [string, (options: RenderOptions) => RenderOptions]
  > = [
    ["html", (options) => ({ ...options, html: !options.html })],
    ["linkify", (options) => ({ ...options, linkify: !options.linkify })],
    ["breaks", (options) => ({ ...options, breaks: !options.breaks })],
    ["typographer", (options) => ({ ...options, typographer: !options.typographer })],
    [
      "quotes",
      (options) => ({
        ...options,
        quotes: options.quotes === "all" ? "\u00AB\u00BB\u2039\u203A" : "all",
      }),
    ],
    ["langPrefix", (options) => ({ ...options, langPrefix: `${options.langPrefix}-x` })],
    [
      "tocListType",
      (options) => ({ ...options, tocListType: options.tocListType === "ol" ? "ul" : "ol" }),
    ],
    [
      "imageRoot",
      (options) => ({ ...options, imageRoot: options.imageRoot === null ? "/salt" : null }),
    ],
    ["allowRemote", (options) => ({ ...options, allowRemote: !options.allowRemote })],
  ];

  it.effect.prop(
    "changes the salt when any of the nine members changes",
    [ArbitraryOptions],
    ([options]) =>
      Effect.gen(function* () {
        const base = yield* saltOf(options);

        for (const [name, mutate] of SALT_MUTATIONS) {
          const changed = yield* saltOf(mutate(options));
          expect(changed, name).not.toBe(base);
        }
      }),
  );

  it.effect.prop(
    "keeps xhtmlOut out of the salt for any options",
    [ArbitraryOptions],
    ([options]) =>
      Effect.gen(function* () {
        const flipped = { ...options, xhtmlOut: !options.xhtmlOut };
        const off = yield* saltOf(options);
        const on = yield* saltOf(flipped);

        expect(on).toBe(off);
      }),
  );

  it.effect("distinguishes an unset image root from an empty one", () =>
    Effect.gen(function* () {
      const unset = yield* saltOf({ ...defaultRenderOptions, imageRoot: null });
      const empty = yield* saltOf({ ...defaultRenderOptions, imageRoot: "" });

      expect(unset).not.toBe(empty);
    }),
  );

  it("defaults the TOC list type to ol", () => {
    expect(defaultRenderOptions.tocListType).toBe("ol");
  });
});
