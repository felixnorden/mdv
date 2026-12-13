// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test edge on two counts. It supplies the HTTP client once, the way the
// app's entry point supplies its layers, so a test body carries no wiring of
// its own. And `effect/http` is a v4 unstable surface: wrapping it here keeps
// the version risk in one reviewable module instead of in every suite.
import { Effect, Option } from "effect";
import { HttpClient } from "effect/http";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

/**
 * One server answer, as the browser's own `Response` carries it.
 *
 * The suites assert wire facts (status, content type, `no-store`, `nosniff`)
 * and read bodies through `text`, `arrayBuffer` and `body.cancel`, so they keep
 * the Web `Response` the page itself reads. Effect's HTTP client runs the
 * request, which is the edge `global-fetch-in-effect` asks for.
 */
export const fetchResponse = (
  url: string | URL,
  options?: Parameters<typeof HttpClient.get>[1],
): Effect.Effect<Response> =>
  Effect.gen(function* () {
    const response = yield* HttpClient.get(url, options);
    return yield* HttpClientResponse.toWeb(response).pipe(
      Option.match({
        onNone: () => Effect.die(new Error("the fetch backend hands back no Web Response")),
        onSome: Effect.succeed,
      }),
    );
  }).pipe(Effect.orDie, Effect.provide(FetchHttpClient.layer));
