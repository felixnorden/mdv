import { Array as Arr, Match, Record as Rec, String as Str } from "effect";

import type { MentionKey, MentionOutcome } from "./resolver.ts";
import type { MentionLookupRequest, MentionLookupResponse } from "./transport.ts";

/**
 * All provider knowledge lives in one pure table: the token grammar, the scope
 * grammar, the credential convention, and the request and response halves.
 * No `Effect`, no environment read at module load, and no I/O.
 */
export type MentionKind = "user" | "channel" | "role" | "emoji" | "timestamp";

const unresolved = (
  reason: Extract<MentionOutcome, { readonly _tag: "unresolved" }>["reason"],
): MentionOutcome => ({ _tag: "unresolved", reason });

const resolved = (handle: string): MentionOutcome => ({
  _tag: "resolved",
  chip: { _tag: "handle", handle },
});

/** The Discord timestamp styles; an omitted style is `f`. */
export const INSTANT_STYLES = ["t", "T", "d", "D", "f", "F", "R"] as const;
export type InstantStyle = (typeof INSTANT_STYLES)[number];

/** One recognised token, exactly as the author wrote it. */
export type MentionTokenShape = {
  readonly provider: string;
  readonly kind: MentionKind;
  readonly id: string;
  /** The custom emoji's name; absent for every other kind. */
  readonly name?: string;
  /** The custom emoji's animated flag; absent for every other kind. */
  readonly animated?: boolean;
  /** The timestamp instant in seconds; absent for every other kind. */
  readonly instant?: number;
  /** The timestamp style; absent for every other kind. */
  readonly style?: InstantStyle;
  /** The exact source characters the token replaced. */
  readonly raw: string;
};

export type MentionAdapter = {
  readonly id: "discord";
  /** Recognises a token at an offset, or null. Pure. */
  readonly tokenAt: (source: string, offset: number) => MentionTokenShape | null;
  /** The scope grammar a present profile scope must match. Pure. */
  readonly isValidScope: (value: string) => boolean;
  /** Declares its credential convention; reads it only at lookup time. */
  readonly credential: { readonly variables: readonly ["DISCORD_TOKEN"] };
  /** Builds the one lookup request for a key. Pure. */
  readonly request: (key: MentionKey, credential: string) => MentionLookupRequest;
  /** Builds the one guild-map request for a scope. Pure. */
  readonly rolesRequest: (scope: string, credential: string) => MentionLookupRequest;
  /** Maps a provider response to an outcome; a nameless answer has failed. */
  readonly mapResponse: (key: MentionKey, response: MentionLookupResponse) => MentionOutcome;
};

/** A snowflake is 17–20 digits; a name is 1–32 word characters. */
const TOKEN_PATTERN =
  /<@(?<userId>\d{17,20})>|<@!(?<legacyId>\d{17,20})>|<#(?<channelId>\d{17,20})>|<@&(?<roleId>\d{17,20})>|<(?<animated>a)?:(?<emojiName>[A-Za-z0-9_]{1,32}):(?<emojiId>\d{17,20})>|<t:(?<instant>\d{1,11})(?::(?<style>[tTdDfFR]))?>/y;

const SNOWFLAKE = /^\d{17,20}$/u;

const API = "https://discord.com/api/v10";
const HOST = "discord.com";
const USER_AGENT = "mdv";

const headersOf = (credential: string): Readonly<Record<string, string>> => ({
  Authorization: `Bot ${credential}`,
  "User-Agent": USER_AGENT,
});

const requestOf = (path: string, credential: string): MentionLookupRequest => ({
  provider: "discord",
  url: `${API}/${path}`,
  headers: headersOf(credential),
  host: HOST,
  count: 1,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Arr.isArray(value);

const nonEmpty = (value: unknown): string | null =>
  typeof value === "string" && Str.trim(value) !== "" ? Str.trim(value) : null;

/** A user's handle is `global_name ?? username`; a channel's is its name. */
const nameOf = (key: MentionKey, payload: unknown): string | null => {
  if (!isRecord(payload)) return null;
  if (key.kind === "channel") return nonEmpty(payload.name);
  return nonEmpty(payload.global_name) ?? nonEmpty(payload.username);
};

/** A role is read from the guild map the roles request returned. */
const roleNameOf = (key: MentionKey, payload: unknown): string | null => {
  if (!(payload instanceof Map)) return null;
  const name = payload.get(key.id);
  return typeof name === "string" && Str.trim(name) !== "" ? Str.trim(name) : null;
};

/** JSON `[{ id, name }]` becomes the map every role key reads. */
export const rolesMapOf = (payload: unknown): Map<string, string> => {
  const map = new Map<string, string>();
  if (!Arr.isArray(payload)) return map;
  for (const entry of payload) {
    if (!isRecord(entry)) continue;
    const id = entry.id;
    const name = nonEmpty(entry.name);
    if (typeof id === "string" && name !== null) map.set(id, name);
  }
  return map;
};

/** An omitted or unrecognised style means `f`; the token grammar already narrows it. */
const styleOf = (value: string | undefined): InstantStyle => {
  for (const style of INSTANT_STYLES) {
    if (style === value) return style;
  }
  return "f";
};

const discordAdapter: MentionAdapter = {
  id: "discord",
  tokenAt: (source, offset) => {
    TOKEN_PATTERN.lastIndex = offset;
    const match = TOKEN_PATTERN.exec(source);
    if (match === null) return null;

    const groups = match.groups ?? {};
    const base = { provider: "discord", raw: match[0] };
    if (groups.emojiName !== undefined) {
      return {
        ...base,
        kind: "emoji",
        id: groups.emojiId ?? "",
        name: groups.emojiName,
        animated: groups.animated === "a",
      };
    }
    if (groups.instant !== undefined) {
      return {
        ...base,
        kind: "timestamp",
        id: groups.instant,
        instant: Number(groups.instant),
        // The formatter never sees `undefined`: an omitted style means `f`.
        style: styleOf(groups.style),
      };
    }

    const id = groups.userId ?? groups.legacyId ?? groups.channelId ?? groups.roleId;
    if (id === undefined) return null;
    if (groups.channelId !== undefined) return { ...base, kind: "channel", id };
    if (groups.roleId !== undefined) return { ...base, kind: "role", id };
    return { ...base, kind: "user", id };
  },
  isValidScope: (value) => SNOWFLAKE.test(value),
  credential: { variables: ["DISCORD_TOKEN"] },
  request: (key, credential) =>
    requestOf(key.kind === "channel" ? `channels/${key.id}` : `users/${key.id}`, credential),
  rolesRequest: (scope, credential) => requestOf(`guilds/${scope}/roles`, credential),
  mapResponse: (key, response) =>
    Match.value(response).pipe(
      Match.tag("rateLimited", () => unresolved("rate_limited")),
      Match.tag("rejected", () => unresolved("credentials_rejected")),
      Match.tag("failed", () => unresolved("lookup_failed")),
      Match.tag("answer", (answer) => {
        const name =
          key.kind === "role" ? roleNameOf(key, answer.payload) : nameOf(key, answer.payload);
        // No surface shows an id as a name: a nameless answer is a failed lookup.
        return name === null ? unresolved("lookup_failed") : resolved(name);
      }),
      Match.exhaustive,
    ),
};

export const MENTION_ADAPTERS: Readonly<Record<string, MentionAdapter>> = {
  discord: discordAdapter,
};

/** The providers that do exist, for the phrase that names them. */
export const knownProviderIds = (): readonly string[] => Rec.keys(MENTION_ADAPTERS);
