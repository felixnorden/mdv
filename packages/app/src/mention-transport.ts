import type { MentionLookupRequest, MentionLookupResponse, MentionTransport } from "@mdv/core";
import {
  Array as Arr,
  Clock,
  Config,
  Effect,
  Option,
  Record as Rec,
  Result,
  Schema,
  String as Str,
} from "effect";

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

/**
 * `MDV_DEBUG_MENTIONS` read the way a boolean is spelled. `Config.Boolean`
 * owns the set — `1`, `true`, `yes`, `on` and `y` are on, their opposites are
 * off — and it matches the letters, so `TRUE` is a value it cannot read. Such a
 * value reads as off rather than failing the lookup: a debug flag must not cost
 * a mention its answer.
 */
const debugEnabled = (): Effect.Effect<boolean> =>
  Config.Boolean(DEBUG_ENV).pipe(
    Config.withDefault(false),
    Effect.orElseSucceed(() => false),
  );

/** One opt-in line per request and per response; the Authorization header never appears. */
const debugLine = (
  request: MentionLookupRequest,
  detail: string,
  debug: boolean,
  elapsedMs?: number,
): void => {
  if (!debug) return;
  const elapsed = elapsedMs === undefined ? "" : ` (${String(Math.round(elapsedMs))} ms)`;
  process.stderr.write(
    `mdv mentions: ${request.url} count=${String(request.count)} -> ${detail}${elapsed}\n`,
  );
};

/**
 * The same line with the duration the runtime's clock measured. A caller inside
 * an effect yields this instead of reading the wall clock, so a test's clock
 * decides the duration.
 */
const debugElapsed = (
  request: MentionLookupRequest,
  detail: string,
  debug: boolean,
  started: number,
): Effect.Effect<void> =>
  debug
    ? Clock.currentTimeMillis.pipe(
        Effect.map((now) => debugLine(request, detail, true, now - started)),
      )
    : Effect.void;

const redact = (request: MentionLookupRequest, text: string): string => {
  const authorization = Arr.findFirst(
    Rec.toEntries(request.headers),
    ([key]) => Str.toLowerCase(key) === "authorization",
  ).pipe(
    Option.map(([, value]) => value),
    Option.getOrUndefined,
  );
  if (authorization === undefined || authorization === "") return text;
  const token = Str.startsWith(authorization, "Bot ") ? Str.slice(authorization, 4) : authorization;
  const secrets = token === "" ? [authorization] : [authorization, token];
  return Arr.reduce(secrets, text, (redacted, secret) =>
    Str.replaceAll(redacted, secret, "[redacted]"),
  );
};

const excerpt = (request: MentionLookupRequest, body: string): string => {
  const flattened = Str.trim(Str.replace(redact(request, body), /\s+/gu, " "));
  return flattened.length <= DEBUG_BODY_LIMIT
    ? flattened
    : `${Str.slice(flattened, 0, DEBUG_BODY_LIMIT)}…`;
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const statusResponse = (
  request: MentionLookupRequest,
  response: Response,
  body: string,
  debug: boolean,
  elapsedMs: number,
): Option.Option<MentionLookupResponse> => {
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    const retry = retryAfter === null ? "" : ` retry-after=${retryAfter}`;
    const bodyNote = body === "" ? "" : ` ${excerpt(request, body)}`;
    debugLine(request, `429 rate limited${retry}${bodyNote}`, debug, elapsedMs);
    return Option.some({ _tag: "rateLimited" });
  }
  if (response.status === 401 || response.status === 403) {
    debugLine(
      request,
      `${String(response.status)} rejected ${excerpt(request, body)}`,
      debug,
      elapsedMs,
    );
    return Option.some({ _tag: "rejected" });
  }
  if (response.status < 200 || response.status >= 300) {
    debugLine(
      request,
      `${String(response.status)} failed ${excerpt(request, body)}`,
      debug,
      elapsedMs,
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
  elapsedMs: number,
): MentionLookupResponse => {
  const payload = decodePayload(body);
  if (Result.isFailure(payload)) {
    debugLine(request, `200 invalid JSON ${excerpt(request, body)}`, debug, elapsedMs);
    return { _tag: "failed" };
  }
  debugLine(request, `200 answer ${excerpt(request, body)}`, debug, elapsedMs);
  return { _tag: "answer", payload: payload.success };
};

const send = (
  fetchImpl: typeof fetch,
  request: MentionLookupRequest,
): Effect.Effect<MentionLookupResponse> =>
  Effect.suspend(() => {
    notice(request);
    return Effect.gen(function* () {
      const debug = yield* debugEnabled();
      const started = yield* Clock.currentTimeMillis;
      const elapsed = Clock.currentTimeMillis.pipe(Effect.map((now) => now - started));
      debugLine(request, "request", debug);
      const response = yield* Effect.tryPromise({
        try: () => fetchImpl(request.url, { headers: request.headers }),
        catch: (error) => ({ message: messageOf(error) }),
      }).pipe(
        Effect.tapError((failure) =>
          debugElapsed(request, `lookup error: ${failure.message}`, debug, started),
        ),
      );
      const body = yield* Effect.tryPromise({
        try: () => response.text(),
        catch: (error) => ({ message: messageOf(error) }),
      }).pipe(
        Effect.tapError((failure) =>
          debugElapsed(request, `body read error: ${failure.message}`, debug, started),
        ),
        Effect.orElseSucceed(() => ""),
      );

      const elapsedMs = yield* elapsed;
      const status = statusResponse(request, response, body, debug, elapsedMs);
      if (Option.isSome(status)) return status.value;
      return answerResponse(request, body, debug, elapsedMs);
    }).pipe(Effect.orElseSucceed(() => ({ _tag: "failed" as const })));
  });

/** The only place a request is created; the app owns the HTTP client. */
export const httpMentionTransport = (fetchImpl: typeof fetch): MentionTransport => ({
  lookup: (request) => send(fetchImpl, request),
  roles: (request) => send(fetchImpl, request),
});
