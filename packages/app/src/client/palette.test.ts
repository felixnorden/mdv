// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect, it } from "vitest";

import { contrastRatio, mixOklab } from "../contrast.ts";
import { PlatformTestLayer } from "../test-platform.ts";

/** One sheet beside this test, read before the suites it generates exist. */
const sheetOf = (name: string): Promise<string> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      return yield* fileSystem.readFileString(`${import.meta.dirname}/${name}`).pipe(Effect.orDie);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

// The matrix is the file's own list, so both sheets are read first.
const palette = await sheetOf("daisyui.css");
const styles = await sheetOf("styles.css");

const THEME_BLOCK = /@plugin\s+"daisyui\/theme"\s*\{([\s\S]*?)\}/gu;
const DECLARATION = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gu;
const NAME = /name\s*:\s*"([^"]+)"/u;

/** The two alias ratios styles.css declares, read as numbers. */
const declaredPercent = (pattern: RegExp): number => {
  const found = pattern.exec(styles)?.[1];
  if (found === undefined) throw new Error(`no alias ratio for ${String(pattern)}`);
  return Number(found);
};

const MUTED_PERCENT = declaredPercent(
  /--color-muted:\s*color-mix\(in oklab, var\(--color-base-content\) (\d+)%/u,
);
const ACCENT_PERCENT = declaredPercent(
  /--color-accent:\s*color-mix\(in oklab, var\(--color-primary\) (\d+)%/u,
);
const SELECTED_PERCENT = declaredPercent(/--tint-selected:\s*(\d+)%/u);
const SELECTED_HOVER_PERCENT = declaredPercent(/--tint-selected-hover:\s*(\d+)%/u);

const MINIMUM_TEXT = 4.5;
const MINIMUM_NON_TEXT = 3;

type Palette = Readonly<Record<string, string>>;

const themes = (): ReadonlyMap<string, Palette> => {
  const found = new Map<string, Palette>();
  for (const block of Str.matchAll(palette, THEME_BLOCK)) {
    const source = block[1] ?? "";
    const name = NAME.exec(source)?.[1];
    if (name === undefined) throw new Error("a theme block has no name");
    const tokens = Rec.fromEntries(
      Arr.map(
        [...Str.matchAll(source, DECLARATION)],
        (match) => [match[1] ?? "", match[2] ?? ""] as const,
      ),
    );
    found.set(name, tokens);
  }
  return found;
};

const contrastText = (foreground: string, background: string, label: string): void => {
  const ratio = contrastRatio(foreground, background);
  expect(ratio, `${label} parses`).not.toBeNull();
  expect(ratio ?? 0, `${label} = ${ratio?.toFixed(2)}`).toBeGreaterThanOrEqual(MINIMUM_TEXT);
};

const contrastShape = (foreground: string, background: string, label: string): void => {
  const ratio = contrastRatio(foreground, background);
  expect(ratio, `${label} parses`).not.toBeNull();
  expect(ratio ?? 0, `${label} = ${ratio?.toFixed(2)}`).toBeGreaterThanOrEqual(MINIMUM_NON_TEXT);
};

/** Every block the file declares; the matrix is the file's own list, not a pair. */
const MATRIX_THEMES = [...themes().keys()];

describe("the project palette", () => {
  it("reads the same alias ratios styles.css declares", () => {
    expect(MUTED_PERCENT).toBe(75);
    expect(ACCENT_PERCENT).toBe(65);
  });

  it("measures every declared block, skipping none", () => {
    expect(MATRIX_THEMES).toEqual([...themes().keys()]);
    expect(MATRIX_THEMES.length).toBeGreaterThanOrEqual(6);
  });

  for (const name of MATRIX_THEMES) {
    const theme = themes().get(name);
    if (theme === undefined) throw new Error(`no theme ${name}`);

    describe(name, () => {
      it("renders primary text on both page surfaces", () => {
        contrastText(theme["--color-base-content"] ?? "", theme["--color-base-100"] ?? "", "fg/bg");
        contrastText(
          theme["--color-base-content"] ?? "",
          theme["--color-base-200"] ?? "",
          "fg/surface",
        );
      });

      it("renders each semantic content colour on its own fill", () => {
        for (const role of [
          "primary",
          "secondary",
          "accent",
          "info",
          "success",
          "warning",
          "error",
        ]) {
          contrastText(
            theme[`--color-${role}-content`] ?? "",
            theme[`--color-${role}`] ?? "",
            `${role} content`,
          );
        }
      });

      it("keeps the alias roles legible where the page uses them", () => {
        const muted = mixOklab(
          theme["--color-base-content"] ?? "",
          MUTED_PERCENT,
          theme["--color-base-100"] ?? "",
        );
        const accent = mixOklab(
          theme["--color-primary"] ?? "",
          ACCENT_PERCENT,
          theme["--color-base-content"] ?? "",
        );

        expect(muted, "muted resolves").not.toBeNull();
        expect(accent, "accent resolves").not.toBeNull();
        if (muted === null || accent === null) return;

        contrastText(muted, theme["--color-base-100"] ?? "", "muted/bg");
        contrastText(muted, theme["--color-base-200"] ?? "", "muted/surface");
        contrastText(accent, theme["--color-base-100"] ?? "", "accent/bg");
        contrastText(accent, theme["--color-base-200"] ?? "", "accent/surface");
        contrastText(accent, theme["--color-base-200"] ?? "", "accent/button");
      });

      it("keeps text legible on the selection tints", () => {
        const accent = mixOklab(
          theme["--color-primary"] ?? "",
          ACCENT_PERCENT,
          theme["--color-base-content"] ?? "",
        );
        expect(accent, "accent resolves").not.toBeNull();
        if (accent === null) return;

        for (const percent of [SELECTED_PERCENT, SELECTED_HOVER_PERCENT]) {
          const tint = mixOklab(accent, percent, theme["--color-base-200"] ?? "");
          expect(tint, `tint ${String(percent)}% resolves`).not.toBeNull();
          if (tint === null) continue;

          contrastText(theme["--color-base-content"] ?? "", tint, `fg on ${String(percent)}% tint`);
          contrastText(accent, tint, `accent on ${String(percent)}% tint`);
        }
      });

      it("draws a focus ring that clears the non-text minimum", () => {
        const accent = mixOklab(
          theme["--color-primary"] ?? "",
          ACCENT_PERCENT,
          theme["--color-base-content"] ?? "",
        );
        expect(accent, "accent resolves").not.toBeNull();
        if (accent === null) return;

        contrastShape(accent, theme["--color-base-100"] ?? "", "focus/bg");
        contrastShape(accent, theme["--color-base-200"] ?? "", "focus/surface");
      });
    });
  }
});
