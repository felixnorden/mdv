// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics strictEffectProvide:off
import { Effect, Exit, Option, Scope } from "effect";
import * as Headers from "effect/http/Headers";
import type * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { tokenAndOriginMatch } from "../session-identity.ts";

export type ExportOrigin = {
  readonly url: string;
  readonly close: Effect.Effect<void>;
};

const notFound = (): HttpServerResponse.HttpServerResponse =>
  HttpServerResponse.text("Not found", { status: 404 });

const forbidden = (): HttpServerResponse.HttpServerResponse =>
  HttpServerResponse.text("Forbidden", { status: 403 });

/**
 * One loopback origin, one route, one token, closed with the job. It serves the
 * built document and nothing else, and shares no state with a preview row.
 */
export const startExportOrigin = (input: {
  readonly document: Uint8Array;
  readonly token: string;
}): Effect.Effect<ExportOrigin, never, HttpServer.HttpServer | HttpPlatform.HttpPlatform> =>
  Effect.gen(function* () {
    const app = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const parsed = new URL(request.url, "http://127.0.0.1");
      if (parsed.pathname !== "/") return notFound();

      const provided = parsed.searchParams.get("token");
      const origin = Option.getOrNull(Headers.get(request.headers, "origin"));
      if (!tokenAndOriginMatch({ expected: input.token, provided, origin })) {
        return forbidden();
      }

      return HttpServerResponse.uint8Array(input.document, {
        contentType: "text/html; charset=utf-8",
        headers: {
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    });

    const serveScope = yield* Scope.make();
    yield* (yield* HttpServer.HttpServer)
      .serve(app)
      .pipe(Effect.provideService(Scope.Scope, serveScope));

    const base = yield* HttpServer.addressFormattedWith((address) => Effect.succeed(address));
    return {
      url: `${base}/?token=${encodeURIComponent(input.token)}`,
      close: Scope.close(serveScope, Exit.void),
    };
  });
