import type { Effect } from "effect";

/** One provider-neutral request, built by an adapter and sent by a transport. */
export type MentionLookupRequest = {
  readonly provider: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  /** The host a first-request trace line names. */
  readonly host: string;
  /** The distinct ids this request speaks for. */
  readonly count: number;
};

/** A refusal is a value, never a failure: the resolver's contract is total. */
export type MentionLookupResponse =
  | { readonly _tag: "answer"; readonly payload: unknown }
  | { readonly _tag: "rateLimited" }
  | { readonly _tag: "rejected" }
  | { readonly _tag: "failed" };

export type MentionTransport = {
  readonly lookup: (request: MentionLookupRequest) => Effect.Effect<MentionLookupResponse>;
  /** The guild role map. One call serves every role key in that scope. */
  readonly roles: (request: MentionLookupRequest) => Effect.Effect<MentionLookupResponse>;
};
