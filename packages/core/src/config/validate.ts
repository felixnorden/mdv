import {
  configClassOf,
  configDefaults,
  configKeys,
  configurationErrorMessage,
  validateConfigValue,
  type ConfigRejection,
  type ConfigValueClass,
} from "./declaration.ts";

import { Array as Arr, Record as Rec, Result } from "effect";

import { jsonTextOf } from "../json-text.ts";

/** One resolved key: its value and the carrier spelling that produced it. */
export type NormalizedValue = {
  readonly value: unknown;
  readonly source: string;
};

export type NormalizedConfiguration = {
  readonly values: Readonly<Record<string, NormalizedValue>>;
};

export type ConfigurationRejection = ConfigRejection & {
  readonly reason: "shape" | "unknown" | "not-sendable" | "type";
};

export type ConfigurationValidation = Result.Result<
  NormalizedConfiguration,
  ConfigurationRejection
>;

const declaredBy = new Map(Arr.map(configKeys(), (key) => [key.name, key]));

const defaults = (): NormalizedConfiguration => ({
  values: Rec.fromEntries(
    Arr.map(
      Arr.filter(configKeys(), (key) => !key.container),
      (key) => [key.name, { value: configDefaults[key.name], source: "default" }],
    ),
  ),
});

const rejectionOf = (
  reason: ConfigurationRejection["reason"],
  key: string,
  expected: string,
  received: string,
  source: string,
): ConfigurationRejection => ({ reason, key, expected, received, source });

const receivedText = (value: unknown): string =>
  typeof value === "string" ? value : (jsonTextOf(value) ?? "nil");

/** The server-owned classes a configuration frame may change. */
const sendable = (valueClass: ConfigValueClass | null): boolean =>
  valueClass === "render" || valueClass === "page-display";

type Entry = {
  readonly key: string;
  readonly value: unknown;
  readonly source: string;
};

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

/**
 * Re-validate one configuration frame's values against the declaration.
 *
 * A frame replaces the cell: an omitted key is the declaration's default. Only
 * `render` and `page-display` may change live; `endpoint` values are handled by
 * the session as "next start"; `editor`, `process` and the container row are
 * not sendable.
 */
export const validateConfiguration = (values: unknown): ConfigurationValidation => {
  const entries = entriesOf(values);
  if (entries === null) {
    return Result.fail(
      rejectionOf("shape", "values", "an array of keyed values", "other", "frame"),
    );
  }

  const config = defaults();

  for (const entry of entries) {
    const declared = declaredBy.get(entry.key);
    if (declared === undefined) {
      return Result.fail(
        rejectionOf(
          "unknown",
          entry.key,
          "a declared key",
          receivedText(entry.value),
          entry.source,
        ),
      );
    }

    if (declared.container) {
      return Result.fail(
        rejectionOf(
          "not-sendable",
          entry.key,
          "a server-owned key",
          receivedText(entry.value),
          entry.source,
        ),
      );
    }

    if (!sendable(configClassOf(entry.key))) {
      return Result.fail(
        rejectionOf(
          "not-sendable",
          entry.key,
          "a server-owned key",
          receivedText(entry.value),
          entry.source,
        ),
      );
    }

    const failure = validateConfigValue(entry.key, entry.value, entry.source);
    if (failure !== null) {
      return Result.fail({ ...failure, reason: "type" });
    }

    (config.values as Record<string, NormalizedValue>)[entry.key] = {
      value: entry.value,
      source: entry.source,
    };
  }

  return Result.succeed(config);
};

/** The one message for a rejected frame. */
export const rejectionMessage = (rejection: ConfigurationRejection): string =>
  configurationErrorMessage(rejection);
