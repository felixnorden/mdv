import { Array as Arr, String as Str } from "effect";

import { knownProviderIds, MENTION_ADAPTERS } from "./adapters.ts";

/** One declared provider and, when it names one, the scope its role requests read. */
export type MentionProfile = { readonly provider: string; readonly scope?: string };

/** At most one cause; the reader never throws and never names a second reason. */
export type MentionProfileProblem = {
  readonly reason: "unknown_provider" | "invalid_profile";
  /** The providers that do exist, so the phrase can name them. */
  readonly known: readonly string[];
};

export type MentionProfileRead = {
  readonly profile: MentionProfile | null;
  readonly problem: MentionProfileProblem | null;
};

type MentionEntry = { readonly provider?: unknown; readonly scope?: unknown };

const silent: MentionProfileRead = { profile: null, problem: null };

const invalid = (): MentionProfileRead => ({
  profile: null,
  problem: { reason: "invalid_profile", known: [] },
});

const isEntry = (value: unknown): value is MentionEntry =>
  value !== null && typeof value === "object" && !Arr.isArray(value);

/**
 * The `mention` value, or `undefined` when the key is absent or explicitly
 * `null`: a document with no profile is silent and is not a reason a surface may
 * render.
 */
const mentionValueOf = (root: unknown): unknown => {
  if (root === null || typeof root !== "object" || Arr.isArray(root)) return undefined;
  if (!("mention" in root)) return undefined;
  return root.mention ?? undefined;
};

/**
 * One object or a one-element list normalises to one profile. Every malformed
 * shape becomes one problem, and the provider is checked before the scope so an
 * unknown provider is named as such.
 */
export const readMentionProfile = (root: unknown): MentionProfileRead => {
  const mention = mentionValueOf(root);
  if (mention === undefined) return silent;

  const entries: readonly unknown[] = Arr.isArray(mention) ? mention : [mention];
  if (entries.length !== 1) return invalid();

  const entry = entries[0];
  if (!isEntry(entry)) return invalid();

  const { provider, scope } = entry;
  if (typeof provider !== "string") return invalid();
  // Provider names are lowercase only.
  if (provider !== Str.toLowerCase(provider)) return invalid();

  const adapter = MENTION_ADAPTERS[provider];
  if (adapter === undefined) {
    return { profile: null, problem: { reason: "unknown_provider", known: knownProviderIds() } };
  }

  // A scope is optional: user and channel lookups never read it. A present one
  // must match the adapter grammar, and role lookups report `scope_missing`.
  if (scope === undefined || scope === null) return { profile: { provider }, problem: null };
  if (typeof scope !== "string" || !adapter.isValidScope(scope)) return invalid();

  return { profile: { provider, scope }, problem: null };
};
