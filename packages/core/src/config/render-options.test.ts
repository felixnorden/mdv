// @effect-diagnostics unstableApiUsage:off strictEffectProvide:off
import { Array as Arr, Effect, Record as Rec } from "effect";
import { Digest } from "effect/crypto";
import { it } from "@effect/vitest";
import { describe, expect } from "vitest";

import { defaultRenderOptions, optionsHash } from "../render/options.ts";

import { Result } from "effect";

import { projectRenderOptions } from "./render-options.ts";
import { validateConfiguration, type NormalizedConfiguration } from "./validate.ts";

const configOf = (
  values: readonly { readonly key: string; readonly value: unknown; readonly source: string }[],
): NormalizedConfiguration => {
  const result = validateConfiguration(values);
  if (Result.isFailure(result)) throw new Error(result.failure.expected);
  return result.success;
};

/** Bypasses validation to exercise the projection's own type guards. */
const normalizedOf = (values: Readonly<Record<string, unknown>>): NormalizedConfiguration => ({
  values: Rec.fromEntries(
    Arr.map(Rec.toEntries(values), ([key, value]) => [key, { value, source: "test" }] as const),
  ),
});

describe("render option projection", () => {
  it("projects the render class onto the renderer's option record", () => {
    const options = projectRenderOptions(
      configOf([
        { key: "render.markdown_it", value: { breaks: true }, source: "setup:render.markdown_it" },
        { key: "assets.allow_remote", value: false, source: "setup:assets.allow_remote" },
      ]),
    );

    expect(options.breaks).toBe(true);
    expect(options.allowRemote).toBe(false);
    expect(options).toEqual({ ...defaultRenderOptions, breaks: true, allowRemote: false });
  });

  it("never projects a page-display key", () => {
    const options = projectRenderOptions(
      configOf([{ key: "preview.width", value: "1200px", source: "setup:preview.width" }]),
    );

    expect(options).toEqual(defaultRenderOptions);
  });

  it("an opaque render object and an allowlist project nothing", () => {
    const options = projectRenderOptions(
      configOf([
        { key: "render.toc", value: { listType: "ul" }, source: "setup:render.toc" },
        { key: "render.katex", value: { throwOnError: true }, source: "setup:render.katex" },
        { key: "assets.allowlist", value: ["/a"], source: "setup:assets.allowlist" },
      ]),
    );

    expect(options).toEqual(defaultRenderOptions);
  });

  it.effect("a changed render value changes the options hash and an unchanged one does not", () =>
    Effect.gen(function* () {
      const first = projectRenderOptions(
        configOf([
          {
            key: "render.markdown_it",
            value: { breaks: true },
            source: "setup:render.markdown_it",
          },
        ]),
      );
      const second = projectRenderOptions(
        configOf([
          {
            key: "render.markdown_it",
            value: { breaks: false },
            source: "setup:render.markdown_it",
          },
        ]),
      );
      const same = projectRenderOptions(
        configOf([
          { key: "render.markdown_it", value: { breaks: true }, source: "g:markdown_viewer_mkit" },
        ]),
      );

      const saltOf = (options: Parameters<typeof optionsHash>[0]) =>
        optionsHash(options).pipe(Effect.provide(Digest.layerWebCrypto));

      const firstSalt = yield* saltOf(first);
      const secondSalt = yield* saltOf(second);
      const sameSalt = yield* saltOf(same);

      expect(firstSalt).not.toBe(secondSalt);
      expect(firstSalt).toBe(sameSalt);
    }),
  );

  it("ignores a markdown_it value that is not an object", () => {
    for (const value of [null, "text", 42]) {
      expect(projectRenderOptions(normalizedOf({ "render.markdown_it": value }))).toEqual(
        defaultRenderOptions,
      );
    }
  });

  it("keeps the default for every field of the wrong type", () => {
    const options = projectRenderOptions(
      normalizedOf({
        "render.markdown_it": {
          html: "yes",
          linkify: false,
          breaks: true,
          quotes: "xy",
          langPrefix: 42,
          xhtmlOut: true,
        },
        "security.allow_html": "no",
        "assets.allow_remote": 1,
        "assets.image_root": 42,
      }),
    );

    expect(options).toEqual({
      ...defaultRenderOptions,
      linkify: false,
      breaks: true,
      xhtmlOut: true,
    });
  });

  it("accepts a four-unit quotes value and an empty image root", () => {
    const options = projectRenderOptions(
      normalizedOf({
        "render.markdown_it": { quotes: "«»„‚" },
        "assets.image_root": "",
      }),
    );

    expect(options.quotes).toBe("«»„‚");
    expect(options.imageRoot).toBe("");
  });

  it("accepts the all alias and ignores a non-string quotes value", () => {
    const all = projectRenderOptions(normalizedOf({ "render.markdown_it": { quotes: "all" } }));
    const notString = projectRenderOptions(normalizedOf({ "render.markdown_it": { quotes: 42 } }));

    expect(all.quotes).toBe("all");
    expect(notString.quotes).toBe(defaultRenderOptions.quotes);
  });

  it("projects the defaults from an empty configuration", () => {
    expect(projectRenderOptions(normalizedOf({}))).toEqual(defaultRenderOptions);
  });

  it("projects a boolean allow_html and allow_remote", () => {
    const options = projectRenderOptions(
      normalizedOf({ "security.allow_html": false, "assets.allow_remote": true }),
    );

    expect(options.html).toBe(false);
    expect(options.allowRemote).toBe(true);
  });
});
