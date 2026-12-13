// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";
import type { HtmlTagDescriptor } from "vite";

import { APPEARANCE_SEED_TOKEN } from "../appearance-seed.ts";
import { prepaint } from "../../vite-plugin-prepaint.ts";
import { PAGE_THEMES } from "./page-theme.ts";
import { PlatformTestLayer } from "../test-platform.ts";

type Handler = (html: string) => readonly HtmlTagDescriptor[];

/** The index the injector reads, as the page ships it. */
const indexHtmlOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${import.meta.dirname}/index.html`).pipe(Effect.orDie);
});

const injectedTags = (html: string): readonly HtmlTagDescriptor[] => {
  const hook = prepaint().transformIndexHtml as unknown as Handler;
  return hook(html);
};

/** The index a comparison needs, or `-1` when the search text is absent. */
const indexOrMinusOne = Option.getOrElse((): number => -1);

describe("prepaint", () => {
  it.effect("injects the snippet after the seed line, before the module script", () =>
    Effect.gen(function* () {
      const indexHtml = yield* indexHtmlOf();
      const script = Option.getOrUndefined(
        Arr.findFirst(injectedTags(indexHtml), (tag) => tag.tag === "script"),
      );
      const children = script?.children;
      const snippet = typeof children === "string" ? children : "";

      // The seed must exist first: the snippet reads it on the same parse pass.
      expect(script?.injectTo).toBe("head");
      expect(indexHtml).toContain(APPEARANCE_SEED_TOKEN);
      expect(snippet).toContain("sessionStorage");
      expect(snippet).toContain("__mdvAppearance");
      for (const theme of PAGE_THEMES) expect(snippet).toContain(`"${theme.name}"`);

      const rendered = Str.replace(indexHtml, "</head>", `<script>${snippet}</script></head>`);
      const seed = indexOrMinusOne(Str.indexOf(rendered, APPEARANCE_SEED_TOKEN));
      const injected = indexOrMinusOne(Str.indexOf(rendered, snippet));
      const head = indexOrMinusOne(Str.indexOf(rendered, "<head>"));
      const headEnd = indexOrMinusOne(Str.indexOf(rendered, "</head>"));
      const moduleScript = indexOrMinusOne(Str.indexOf(rendered, '<script type="module"'));

      expect(seed).toBeGreaterThan(head);
      expect(injected).toBeGreaterThan(seed);
      expect(injected).toBeLessThan(headEnd);
      expect(injected).toBeLessThan(moduleScript);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
