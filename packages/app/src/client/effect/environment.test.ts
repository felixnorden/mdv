/**
 * The environment service's evidence: it resolves the boot values and a
 * session's axes from the storages and the media query it was given, and reads
 * no ambient global while it does.
 */
import { describe, expect, it } from "vitest";

import type { SessionMessage } from "@mdv/core/protocol";

import { defaultDisplay } from "../display.ts";
import { bootOf, environmentOf, sessionAppearanceOf } from "./environment.ts";
import { withoutAmbient } from "./test-ambient.ts";
import { environmentStub, memoryStorage } from "./test-environment.ts";

const session = (overrides: Partial<SessionMessage> = {}): SessionMessage => ({
  _tag: "session",
  fileName: "notes.md",
  title: "Doc",
  showFileName: false,
  width: "640px",
  fontSize: "16px",
  markdownCss: null,
  codeCss: null,
  scrollMode: "middle",
  smoothScroll: true,
  themeMode: "light",
  pageThemeLight: "mdv-light",
  pageThemeDark: "mdv-dark",
  codeThemeLight: "github-light",
  codeThemeDark: "dark-plus",
  ...overrides,
});

describe("the environment service", () => {
  it("resolves a session's four axes without reading an ambient global", () => {
    const environment = environmentStub();

    const appearance = withoutAmbient(() => sessionAppearanceOf(environment, session()));

    expect(appearance).toEqual({
      slots: { light: "mdv-light", dark: "mdv-dark" },
      code: { light: "github-light", dark: "dark-plus" },
      colorMode: "light",
      pageTheme: "mdv-light",
    });
  });

  it("takes the page's storages and query as fields, never as globals", () => {
    const environment = environmentOf({
      sessionStorage: memoryStorage(),
      localStorage: memoryStorage(),
      matchMedia: () => ({ matches: true }),
    });

    expect(withoutAmbient(() => bootOf(environment, null)).display.light.id).toBe(
      defaultDisplay().light.id,
    );
    expect(environment.persistent).toBeDefined();
  });

  it("keeps the seed's code pair as the boot display's configured default", () => {
    const environment = environmentOf({
      sessionStorage: memoryStorage(),
      localStorage: memoryStorage(),
      matchMedia: () => ({ matches: false }),
    });

    const booted = withoutAmbient(() =>
      bootOf(environment, {
        mode: null,
        page: { light: null, dark: null },
        code: { light: "github-light", dark: "dark-plus" },
      }),
    );

    expect(booted.display.light.id).toBe("github-light");
    expect(booted.chrome).toBe("nothing");
  });

  it("resolves a stored pair as the display without a seed", () => {
    const environment = environmentStub({
      session: {
        "preview-code-theme-light": "github-light",
        "preview-code-theme-dark": "dark-plus",
      },
    });

    const booted = withoutAmbient(() => bootOf(environment, null));

    expect(booted.display.light.id).toBe("github-light");
    expect(booted.display.dark.id).toBe("dark-plus");
  });
});
