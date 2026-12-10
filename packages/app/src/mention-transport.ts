import type { MentionLookupRequest, MentionLookupResponse, MentionTransport } from "@mdv/core";
import { Config, Effect, Option, Result, Schema } from "effect";

/** One process-wide flag: a document's network event is visible once, never per frame. */
let noticed = false;

const notice = (request: MentionLookupRequest): void => {
  if (noticed) return;
  noticed = true;
  // The reader's only runtime signal that a document tapped the network.
  process.stderr.write(
    `mdv: sending ${String(request.count)} ${request.provider} mention ids to ${request.host}\n`,
  );
};

const DEBUG_ENV = "MDV_DEBUG_MENTIONS";
const DEBUG_BODY_LIMIT = 400;

/** One opt-in line per request and per response; the Authorization header never appears. */
const debugLine = (
  request: MentionLookupRequest,
  detail: string,
  debug: boolean,
  started?: number,
): void => {
  if (!debug) return;
  const elapsed = started === undefined ? "" : ` (${String(Date.now() - started)} ms)`;
  process.stderr.write(
    `mdv mentions: ${request.url} count=${String(request.count)} -> ${detail}${elapsed}\n`,
  );
};

const redact = (request: MentionLookupRequest, text: string): string => {
  const authorization = Object.entries(request.headers).find(
    ([key]) => key.toLowerCase() === "authorization",
  )?.[1];
  if (authorization === undefined || authorization === "") return text;
  const token = authorization.startsWith("Bot ") ? authorization.slice(4) : authorization;
  const secrets = token === "" ? [authorization] : [authorization, token];
  return secrets.reduce((redacted, secret) => redacted.replaceAll(secret, "[redacted]"), text);
};

const excerpt = (request: MentionLookupRequest, body: string): string => {
  const flattened = redact(request, body).replace(/\s+/gu, " ").trim();
  return flattened.length <= DEBUG_BODY_LIMIT
    ? flattened
    : `${flattened.slice(0, DEBUG_BODY_LIMIT)}…`;
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const statusResponse = (
  request: MentionLookupRequest,
  response: Response,
  body: string,
  debug: boolean,
  started: number,
): Option.Option<MentionLookupResponse> => {
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    const retry = retryAfter === null ? "" : ` retry-after=${retryAfter}`;
    const bodyNote = body === "" ? "" : ` ${excerpt(request, body)}`;
    debugLine(request, `429 rate limited${retry}${bodyNote}`, debug, started);
    return Option.some({ _tag: "rateLimited" });
  }
  if (response.status === 401 || response.status === 403) {
    debugLine(
      request,
      `${String(response.status)} rejected ${excerpt(request, body)}`,
      debug,
      started,
    );
    return Option.some({ _tag: "rejected" });
  }
  if (response.status < 200 || response.status >= 300) {
    debugLine(
      request,
      `${String(response.status)} failed ${excerpt(request, body)}`,
      debug,
      started,
    );
    return Option.some({ _tag: "failed" });
  }
  return Option.none();
};

const jsonPayload = Schema.fromJsonString(Schema.Unknown);
const decodePayload = Schema.decodeUnknownResult(jsonPayload);

const answerResponse = (
  request: MentionLookupRequest,
  body: string,
  debug: boolean,
  started: number,
): MentionLookupResponse => {
  const payload = decodePayload(body);
  if (Result.isFailure(payload)) {
    debugLine(request, `200 invalid JSON ${excerpt(request, body)}`, debug, started);
    return { _tag: "failed" };
  }
  debugLine(request, `200 answer ${excerpt(request, body)}`, debug, started);
  return { _tag: "answer", payload: payload.success };
};

const send = (
  fetchImpl: typeof fetch,
  request: MentionLookupRequest,
): Effect.Effect<MentionLookupResponse> =>
  Effect.suspend(() => {
    notice(request);
    // The debug duration is read from the same wall clock `debugLine` prints, so
    // the two never mix a live clock with a test one.
    const started = Date.now();
    return Effect.gen(function* () {
      const debug = (yield* Config.String(DEBUG_ENV).pipe(Config.withDefault(""))) === "1";
      debugLine(request, "request", debug);
      const response = yield* Effect.tryPromise({
        try: () => fetchImpl(request.url, { headers: request.headers }),
        catch: (error) => {
          debugLine(request, `lookup error: ${messageOf(error)}`, debug, started);
          return { _tag: "failed" as const };
        },
      });
      const body = yield* Effect.tryPromise({
        try: () => response.text(),
        catch: (error) => {
          debugLine(request, `body read error: ${messageOf(error)}`, debug, started);
          return "unreadable-body" as const;
        },
      }).pipe(Effect.orElseSucceed(() => ""));

      const status = statusResponse(request, response, body, debug, started);
      if (Option.isSome(status)) return status.value;
      return answerResponse(request, body, debug, started);
    }).pipe(Effect.orElseSucceed(() => ({ _tag: "failed" as const })));
  });

/** The only place a request is created; the app owns the HTTP client. */
export const httpMentionTransport = (fetchImpl: typeof fetch): MentionTransport => ({
  lookup: (request) => send(fetchImpl, request),
  roles: (request) => send(fetchImpl, request),
});
