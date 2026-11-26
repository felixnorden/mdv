import { Result } from "effect";

import { configDefaults, validateConfigValue } from "../config/declaration.ts";
import type { ConfigurationRejection } from "../config/validate.ts";

/**
 * The keys an export reads. Six `export.*` keys, the print theme, and the two
 * code themes are class `process`, so the configuration frame never carries
 * them; the adapter fills this envelope from its own cell and the server
 * re-validates it here.
 */
export const EXPORT_OPTION_KEYS = [
  "export.footer",
  "export.format",
  "export.header",
  "export.margins",
  "export.page_size",
  "export.toc",
  "theme.print",
  "theme.code_light",
  "theme.code_dark",
] as const;

export type ExportOptionKey = (typeof EXPORT_OPTION_KEYS)[number];

const READ = new Set<string>(EXPORT_OPTION_KEYS);

export const PAGE_SIZES = ["A4", "Letter", "Legal", "A3", "A5"] as const;
export const PAGE_ORIENTATIONS = ["portrait", "landscape"] as const;
export const PRINT_THEMES = ["light", "dark"] as const;

export type PageSizeName = (typeof PAGE_SIZES)[number];
export type PageOrientation = (typeof PAGE_ORIENTATIONS)[number];
export type PrintTheme = (typeof PRINT_THEMES)[number];

export type PageSize = {
  readonly name: PageSizeName;
  /** `null` when the configured value named no orientation word. */
  readonly orientation: PageOrientation | null;
};

export type ExportOptions = {
  readonly pageSize: PageSize;
  readonly margins: string;
  readonly header: boolean;
  readonly footer: boolean;
  readonly toc: boolean;
  readonly printTheme: PrintTheme;
  readonly codeSheets: {
    readonly light: string | null;
    readonly dark: string | null;
  };
};

type Entry = {
  readonly key: string;
  readonly value: unknown;
  readonly source: string;
};

const defaultOf = <A>(key: string): A => configDefaults[key] as A;

const entriesOf = (values: unknown): readonly Entry[] | null => {
  if (!Array.isArray(values)) return null;
  const entries: Entry[] = [];

  for (const candidate of values) {
    if (candidate === null || typeof candidate !== "object") return null;
    const record = candidate as Record<string, unknown>;
    if (typeof record.key !== "string" || typeof record.source !== "string") return null;
    entries.push({ key: record.key, value: record.value, source: record.source });
  }

  return entries;
};

const rejection = (
  reason: ConfigurationRejection["reason"],
  key: string,
  expected: string,
  received: unknown,
  source: string,
): ConfigurationRejection => ({
  reason,
  key,
  expected,
  received: typeof received === "string" ? received : (JSON.stringify(received) ?? "nil"),
  source,
});

const pageSizeRejection = (value: unknown, source: string): ConfigurationRejection =>
  rejection("type", "export.page_size", "A4|Letter|Legal|A3|A5", value, source);

const orientationRejection = (value: unknown, source: string): ConfigurationRejection =>
  rejection(
    "type",
    "export.page_size",
    "A4|Letter|Legal|A3|A5 [portrait|landscape]",
    value,
    source,
  );

/** `A4 landscape` splits on whitespace; the first word is the size keyword. */
const pageSizeOf = (
  value: unknown,
  source: string,
): Result.Result<PageSize, ConfigurationRejection> => {
  if (typeof value !== "string") return Result.fail(pageSizeRejection(value, source));

  const words = value
    .trim()
    .split(/\s+/u)
    .filter((word) => word !== "");
  const [name, orientation, ...rest] = words;

  if (rest.length > 0 || name === undefined) {
    return Result.fail(orientationRejection(value, source));
  }
  if (!(PAGE_SIZES as readonly string[]).includes(name)) {
    return Result.fail(pageSizeRejection(value, source));
  }
  if (
    orientation !== undefined &&
    !(PAGE_ORIENTATIONS as readonly string[]).includes(orientation)
  ) {
    return Result.fail(orientationRejection(value, source));
  }

  return Result.succeed({
    name: name as PageSizeName,
    orientation: (orientation as PageOrientation | undefined) ?? null,
  });
};

const printThemeOf = (
  value: unknown,
  source: string,
): Result.Result<PrintTheme, ConfigurationRejection> => {
  if (typeof value === "string" && (PRINT_THEMES as readonly string[]).includes(value)) {
    return Result.succeed(value as PrintTheme);
  }
  return Result.fail(rejection("type", "theme.print", "light|dark", value, source));
};

const stringOrNull = (value: unknown, fallback: string | null): string | null =>
  typeof value === "string" ? value : fallback;

/**
 * Declaration order in, one immutable record out, or the config four-field
 * rejection. `export.format` is accepted and validated but projects nothing:
 * the adapter resolves the target before it sends.
 */
export const exportOptionsOf = (
  values: unknown,
): Result.Result<ExportOptions, ConfigurationRejection> => {
  const entries = entriesOf(values);
  if (entries === null) {
    return Result.fail(rejection("shape", "options", "an array of keyed values", "other", "frame"));
  }

  const options: {
    pageSize: PageSize;
    margins: string;
    header: boolean;
    footer: boolean;
    toc: boolean;
    printTheme: PrintTheme;
    codeSheets: { light: string | null; dark: string | null };
  } = {
    pageSize: { name: "A4", orientation: null },
    margins: defaultOf<string>("export.margins"),
    header: defaultOf<boolean>("export.header"),
    footer: defaultOf<boolean>("export.footer"),
    toc: defaultOf<boolean>("export.toc"),
    printTheme: defaultOf<PrintTheme>("theme.print"),
    codeSheets: {
      light: defaultOf<string | null>("theme.code_light"),
      dark: defaultOf<string | null>("theme.code_dark"),
    },
  };

  for (const entry of entries) {
    if (!READ.has(entry.key)) {
      return Result.fail(
        rejection("not-sendable", entry.key, "an export option key", entry.value, entry.source),
      );
    }

    const failure = validateConfigValue(entry.key, entry.value, entry.source);
    if (failure !== null) {
      return Result.fail({ reason: "type", ...failure });
    }

    // The unset sentinel keeps the declaration's default.
    if (entry.value === null) continue;

    switch (entry.key) {
      case "export.page_size": {
        const parsed = pageSizeOf(entry.value, entry.source);
        if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
        options.pageSize = parsed.success;
        break;
      }
      case "export.margins":
        options.margins = entry.value as string;
        break;
      case "export.header":
        options.header = entry.value as boolean;
        break;
      case "export.footer":
        options.footer = entry.value as boolean;
        break;
      case "export.toc":
        options.toc = entry.value as boolean;
        break;
      case "theme.print": {
        const parsed = printThemeOf(entry.value, entry.source);
        if (Result.isFailure(parsed)) return Result.fail(parsed.failure);
        options.printTheme = parsed.success;
        break;
      }
      case "theme.code_light":
        options.codeSheets.light = stringOrNull(entry.value, null);
        break;
      case "theme.code_dark":
        options.codeSheets.dark = stringOrNull(entry.value, null);
        break;
      default:
        break;
    }
  }

  return Result.succeed(options);
};
