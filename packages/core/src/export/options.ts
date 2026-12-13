import { Array as Arr, Match, Result, String as Str, pipe } from "effect";

import { configDefaults, validateConfigValue } from "../config/declaration.ts";
import type { ConfigurationRejection, NormalizedConfiguration } from "../config/validate.ts";
import { jsonTextOf } from "../json-text.ts";
import { admitsTheme } from "../theme/registry.ts";

/**
 * The keys an export reads. Six `export.*` keys and the print theme are class
 * `process`, so the configuration frame never carries them; the two code themes
 * are class `page-display` and ride both the frame and this envelope. The
 * adapter fills this envelope from its own cell and the server re-validates it
 * here.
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

/**
 * The live configuration as the export envelope: the keys above, in declaration
 * order, each with the value and the carrier spelling that produced it. A key
 * the configuration never saw keeps its declared default, so the page's request
 * carries the same nine entries an adapter's envelope does.
 */
export const exportOptionEntries = (
  config: NormalizedConfiguration,
): readonly {
  readonly key: string;
  readonly value: unknown;
  readonly source: string;
}[] =>
  Arr.map(EXPORT_OPTION_KEYS, (key) => {
    const entry = config.values[key];
    return entry === undefined
      ? { key, value: configDefaults[key], source: "default" }
      : { key, value: entry.value, source: entry.source };
  });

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
  /** Always `light` today: `exportOptionsOf` forces it until dark ships. */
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

// The defaults table is a plain record; the key type is the caller's proof.
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters, typescript/no-unsafe-type-assertion
const defaultOf = <A>(key: string): A => configDefaults[key] as A;

const entriesOf = (values: unknown): readonly Entry[] | null => {
  if (!Arr.isArray(values)) return null;
  const entries: Entry[] = [];

  for (const candidate of values) {
    if (candidate === null || typeof candidate !== "object") return null;
    if (!("key" in candidate) || !("value" in candidate) || !("source" in candidate)) {
      return null;
    }
    if (typeof candidate.key !== "string" || typeof candidate.source !== "string") return null;
    entries.push({ key: candidate.key, value: candidate.value, source: candidate.source });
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
  received: typeof received === "string" ? received : (jsonTextOf(received) ?? "nil"),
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
const isPageSizeName = (value: unknown): value is PageSizeName =>
  typeof value === "string" && (PAGE_SIZES as readonly string[]).includes(value);

const isPageOrientation = (value: unknown): value is PageOrientation =>
  typeof value === "string" && (PAGE_ORIENTATIONS as readonly string[]).includes(value);

const isPrintTheme = (value: unknown): value is PrintTheme =>
  typeof value === "string" && (PRINT_THEMES as readonly string[]).includes(value);

const pageSizeOf = (
  value: unknown,
  source: string,
): Result.Result<PageSize, ConfigurationRejection> => {
  if (typeof value !== "string") return Result.fail(pageSizeRejection(value, source));

  const words = pipe(
    value,
    Str.trim,
    Str.split(/\s+/u),
    Arr.filter((word) => word !== ""),
  );
  const [name, orientation, ...rest] = words;

  if (rest.length > 0 || name === undefined) {
    return Result.fail(orientationRejection(value, source));
  }
  if (!isPageSizeName(name)) {
    return Result.fail(pageSizeRejection(value, source));
  }
  if (orientation !== undefined && !isPageOrientation(orientation)) {
    return Result.fail(orientationRejection(value, source));
  }

  return Result.succeed({
    name,
    orientation: orientation ?? null,
  });
};

const printThemeOf = (
  value: unknown,
  source: string,
): Result.Result<PrintTheme, ConfigurationRejection> => {
  if (isPrintTheme(value)) {
    return Result.succeed(value);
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

    const entryFailure = Match.value(entry.key).pipe(
      Match.when("export.page_size", () => {
        const parsed = pageSizeOf(entry.value, entry.source);
        if (Result.isFailure(parsed)) return parsed.failure;
        options.pageSize = parsed.success;
        return null;
      }),
      Match.when("export.margins", () => {
        if (typeof entry.value !== "string") {
          return rejection("type", entry.key, "string", entry.value, entry.source);
        }
        options.margins = entry.value;
        return null;
      }),
      Match.when("export.header", () => {
        if (typeof entry.value !== "boolean") {
          return rejection("type", entry.key, "boolean", entry.value, entry.source);
        }
        options.header = entry.value;
        return null;
      }),
      Match.when("export.footer", () => {
        if (typeof entry.value !== "boolean") {
          return rejection("type", entry.key, "boolean", entry.value, entry.source);
        }
        options.footer = entry.value;
        return null;
      }),
      Match.when("export.toc", () => {
        if (typeof entry.value !== "boolean") {
          return rejection("type", entry.key, "boolean", entry.value, entry.source);
        }
        options.toc = entry.value;
        return null;
      }),
      Match.when("theme.print", () => {
        const parsed = printThemeOf(entry.value, entry.source);
        if (Result.isFailure(parsed)) return parsed.failure;
        options.printTheme = parsed.success;
        return null;
      }),
      Match.when("theme.code_light", () => {
        options.codeSheets.light = stringOrNull(entry.value, null);
        return null;
      }),
      Match.when("theme.code_dark", () => {
        options.codeSheets.dark = stringOrNull(entry.value, null);
        return null;
      }),
      Match.orElse(() => null),
    );

    if (entryFailure !== null) return Result.fail(entryFailure);
  }

  // The configured print theme selects the sheet slot the document uses.
  return Result.succeed(options);
};

/** The page's resolved slot for the print mode, when the registry admits it.
 *  The envelope is untouched: this replaces one sheet id, not an entry. */
export const withPageCodeTheme = (
  options: ExportOptions,
  supplied: { readonly light: string | null; readonly dark: string | null } | undefined,
): ExportOptions => {
  if (supplied === undefined) return options;
  const id = supplied[options.printTheme];
  if (id === null || !admitsTheme(id, "code", options.printTheme)) return options;

  return {
    ...options,
    codeSheets: { ...options.codeSheets, [options.printTheme]: id },
  };
};
