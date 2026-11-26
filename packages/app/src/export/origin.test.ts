// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { NodeHttpServer } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { describe, expect } from "vitest";

import { startExportOrigin } from "./origin.ts";

const bytes = new TextEncoder().encode(
  '<!doctype html><html data-mdv-export-status="pending"></html>',
);
const token = "s3cret-token";

const withOrigin = <A>(use: (url: string) => Effect.Effect<A>) =>
  Effect.gen(function* () {
    const origin = yield* startExportOrigin({ document: bytes, token });
    return yield* use(origin.url).pipe(Effect.ensuring(origin.close));
  }).pipe(Effect.provide(NodeHttpServer.layerTest));

const get = (url: string, origin?: string) =>
  Effect.promise(() => fetch(url, origin === undefined ? {} : { headers: { origin } }));

const text = (response: Response): Effect.Effect<string> => Effect.promise(() => response.text());

describe("transient export origin", () => {
  it.effect("serves the document bytes when the token and origin match", () =>
    withOrigin((url) =>
      Effect.gen(function* () {
        const response = yield* get(url, "http://127.0.0.1:4321");

        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
        expect(response.headers.get("cache-control")).toBe("no-store");
        const body = yield* Effect.promise(() => response.arrayBuffer());
        expect(new Uint8Array(body)).toEqual(bytes);
      }),
    ),
  );

  it.effect("refuses a wrong token and any other route", () =>
    withOrigin((url) =>
      Effect.gen(function* () {
        const wrong = new URL(url);
        wrong.searchParams.set("token", "not-the-token");
        const wrongResponse = yield* get(wrong.toString(), "http://127.0.0.1:4321");
        const wrongBody = yield* text(wrongResponse);

        expect(wrongResponse.status).toBe(403);
        expect(wrongBody).not.toContain(token);

        const other = new URL(url);
        other.pathname = "/asset.js";
        const otherResponse = yield* get(other.toString(), "http://127.0.0.1:4321");
        expect(otherResponse.status).toBe(404);
      }),
    ),
  );

  it.effect("refuses a foreign Origin header", () =>
    withOrigin((url) =>
      Effect.gen(function* () {
        const response = yield* get(url, "https://example.test");
        const body = yield* text(response);

        expect(response.status).toBe(403);
        expect(body).not.toContain(token);
      }),
    ),
  );
});
