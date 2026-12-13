import { describe, expect, it } from "vitest";

import {
  APPEARANCE_SEED_TOKEN,
  appearanceSeedOf,
  normalizeSeed,
  seedHtml,
} from "./appearance-seed.ts";

import { jsonTextOf, jsonValueOf } from "@mdv/core/json-text";
import type { SessionMessage } from "@mdv/core/protocol";

const session = (extra: Partial<SessionMessage> = {}): SessionMessage => ({
  _tag: "session",
  fileName: "notes.md",
  title: null,
  showFileName: true,
  width: "900px",
  fontSize: "16px",
  markdownCss: null,
  codeCss: null,
  scrollMode: "middle",
  smoothScroll: false,
  themeMode: "dark",
  ...extra,
});

describe("the appearance seed", () => {
  it("is absent before the first session frame", () => {
    expect(appearanceSeedOf(null)).toBeNull();
  });

  it("names the configured mode and the four configured themes", () => {
    expect(
      appearanceSeedOf(
        session({
          pageThemeLight: "catppuccin-latte",
          pageThemeDark: "catppuccin-mocha",
          codeThemeLight: "light-plus",
          codeThemeDark: "dark-plus",
        }),
      ),
    ).toEqual({
      mode: "dark",
      page: { light: "catppuccin-latte", dark: "catppuccin-mocha" },
      code: { light: "light-plus", dark: "dark-plus" },
    });
  });

  it("spells an unconfigured pair as null on both slots", () => {
    const seed = appearanceSeedOf(session({ themeMode: "system" }));

    expect(seed).toEqual({
      mode: "system",
      page: { light: null, dark: null },
      code: { light: null, dark: null },
    });
  });

  it("normalizes whatever a page holds, and nothing else", () => {
    expect(normalizeSeed(undefined)).toBeNull();
    expect(normalizeSeed("dracula")).toBeNull();
    expect(normalizeSeed({ mode: "sepia", page: 7, code: { dark: 4 } })).toEqual({
      mode: null,
      page: { light: null, dark: null },
      code: { light: null, dark: null },
    });
    const seed = appearanceSeedOf(session());

    expect(normalizeSeed(jsonValueOf(jsonTextOf(seed) ?? "null"))).toEqual(seed);
  });

  it("replaces the token only when a seed exists, and reads no pattern", () => {
    const html = `<script>window.__mdvAppearance = ${APPEARANCE_SEED_TOKEN};</script>`;

    expect(seedHtml(html, null)).toBe(html);
    expect(
      seedHtml(html, {
        mode: "dark",
        page: { light: null, dark: "catppuccin-mocha" },
        code: { light: null, dark: null },
      }),
    ).toBe(
      '<script>window.__mdvAppearance = {"mode":"dark","page":{"light":null,"dark":"catppuccin-mocha"},"code":{"light":null,"dark":null}};</script>',
    );
    expect(
      seedHtml(html, {
        mode: null,
        page: { light: null, dark: "$& $' price" },
        code: { light: null, dark: null },
      }),
    ).toContain('"dark":"$& $\' price"');
  });
});
