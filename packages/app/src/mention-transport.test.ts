// @effect-diagnostics strictEffectProvide:off
// A test is the entry point: it supplies the config provider the lookups read.
import { it } from "@effect/vitest";
import { MENTION_ADAPTERS, type MentionLookupRequest } from "@mdv/core";
import { Array as Arr, ConfigProvider, Effect, Option, String as Str } from "effect";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";

import { jsonTextOf } from "@mdv/core/json-text";
import { httpMentionTransport } from "./mention-transport.ts";

const adapter = MENTION_ADAPTERS.discord;
if (adapter === undefined) throw new Error("the discord adapter is missing");

const SCOPE = "123456789012345678";
const KEY = {
  provider: "discord",
  kind: "user" as const,
  id: "123456789012345678",
  scope: SCOPE,
};

type Call = { readonly url: string; readonly headers: Record<string, string> };

const fakeFetch = (status: number, body: unknown = {}) => {
  const calls: Call[] = [];
  const impl = ((input: string, init?: RequestInit) => {
    calls.push({ url: input, headers: (init?.headers ?? {}) as Record<string, string> });
    return Promise.resolve(new Response(jsonTextOf(body) ?? "null", { status }));
  }) as unknown as typeof fetch;
  return { calls, impl };
};

/** The production config source: the process environment the suite stubs. */
const ProcessEnvConfigLayer = ConfigProvider.layer(ConfigProvider.fromUnknown(process.env));

const send = (impl: typeof fetch, request: MentionLookupRequest) =>
  httpMentionTransport(impl).lookup(request);

describe("httpMentionTransport", () => {
  beforeEach(() => {
    // The trace line is asserted once, in its own test; every other send is silent.
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("sends the adapter's user and role-map requests with both headers", () =>
    Effect.gen(function* () {
      const { calls, impl } = fakeFetch(200, { username: "ada" });

      const user = yield* send(impl, adapter.request(KEY, "token"));
      const roles = yield* send(impl, adapter.rolesRequest(SCOPE, "token"));

      expect(user).toEqual({ _tag: "answer", payload: { username: "ada" } });
      expect(roles).toEqual({ _tag: "answer", payload: { username: "ada" } });
      expect(calls[0]?.url).toBe(`https://discord.com/api/v10/users/${KEY.id}`);
      expect(calls[1]?.url).toBe(`https://discord.com/api/v10/guilds/${SCOPE}/roles`);
      for (const call of calls) {
        expect(call.headers.Authorization).toBe("Bot token");
        expect(call.headers["User-Agent"]).toBeDefined();
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("maps every status", () =>
    Effect.gen(function* () {
      const cases: readonly (readonly [number, string])[] = [
        [200, "answer"],
        [401, "rejected"],
        [403, "rejected"],
        [429, "rateLimited"],
        [500, "failed"],
      ];

      for (const [status, tag] of cases) {
        const { impl } = fakeFetch(status);
        const answer = yield* send(impl, adapter.request(KEY, "token"));
        expect(answer).toMatchObject({
          _tag: tag,
        });
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("maps invalid JSON to failed", () =>
    Effect.gen(function* () {
      const impl = (() =>
        Promise.resolve(new Response("not json", { status: 200 }))) as unknown as typeof fetch;

      const answer = yield* send(impl, adapter.request(KEY, "token"));

      expect(answer).toEqual({
        _tag: "failed",
      });
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("maps a thrown fetch to failed", () =>
    Effect.gen(function* () {
      const impl = (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;

      const answer = yield* send(impl, adapter.request(KEY, "token"));

      expect(answer).toEqual({
        _tag: "failed",
      });
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("stays quiet without MDV_DEBUG_MENTIONS", () =>
    Effect.gen(function* () {
      vi.restoreAllMocks();
      const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      try {
        const { impl } = fakeFetch(404, { message: "Unknown User", code: 10013 });
        yield* send(impl, adapter.request(KEY, "token"));

        const lines = Arr.filter(
          Arr.map(spy.mock.calls, (call) => String(call[0])),
          (line) => Str.includes(line, "mdv mentions:"),
        );
        expect(lines).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("prints request, status, body, and timing only when MDV_DEBUG_MENTIONS=1", () =>
    Effect.gen(function* () {
      vi.restoreAllMocks();
      const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      vi.stubEnv("MDV_DEBUG_MENTIONS", "1");
      try {
        const { impl } = fakeFetch(404, { message: "Unknown User", code: 10013 });
        yield* send(impl, adapter.request(KEY, "secret-token"));

        const lines = Arr.map(spy.mock.calls, (call) => String(call[0]));
        expect(Arr.some(lines, (line) => Str.includes(line, "-> request"))).toBe(true);
        const response = Option.getOrUndefined(
          Arr.findFirst(lines, (line) => Str.includes(line, "-> 404")),
        );
        expect(response).toContain("Unknown User");
        expect(response).toContain("ms");
        expect(Arr.join(lines, "\n")).not.toContain("secret-token");
      } finally {
        vi.unstubAllEnvs();
        spy.mockRestore();
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("reads the debug flag the way a boolean is spelled", () =>
    Effect.gen(function* () {
      vi.restoreAllMocks();
      const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      try {
        const { impl } = fakeFetch(404, { message: "Unknown User", code: 10013 });

        for (const on of ["true", "yes", "on"]) {
          spy.mockClear();
          vi.stubEnv("MDV_DEBUG_MENTIONS", on);
          yield* send(impl, adapter.request(KEY, "token"));
          const lines = Arr.map(spy.mock.calls, (call) => String(call[0]));
          expect(
            Arr.some(lines, (line) => Str.includes(line, "-> request")),
            on,
          ).toBe(true);
        }

        // A value it cannot read reads as off, and the match is case-sensitive:
        // `TRUE` is one of those values, not an on.
        for (const off of ["0", "banana", "TRUE"]) {
          spy.mockClear();
          vi.stubEnv("MDV_DEBUG_MENTIONS", off);
          const answer = yield* send(impl, adapter.request(KEY, "token"));
          expect(answer).toEqual({
            _tag: "failed",
          });
          const lines = Arr.map(spy.mock.calls, (call) => String(call[0]));
          expect(
            Arr.some(lines, (line) => Str.includes(line, "-> request")),
            off,
          ).toBe(false);
        }
      } finally {
        vi.unstubAllEnvs();
        spy.mockRestore();
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("redacts the token from a response excerpt", () =>
    Effect.gen(function* () {
      vi.restoreAllMocks();
      const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      vi.stubEnv("MDV_DEBUG_MENTIONS", "1");
      try {
        const { impl } = fakeFetch(401, { message: "secret-token" });
        yield* send(impl, adapter.request(KEY, "secret-token"));

        const lines = Arr.map(spy.mock.calls, (call) => String(call[0]));
        expect(Arr.join(lines, "\n")).not.toContain("secret-token");
        expect(Arr.join(lines, "\n")).toContain("[redacted]");
      } finally {
        vi.unstubAllEnvs();
        spy.mockRestore();
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("traces a body that cannot be read", () =>
    Effect.gen(function* () {
      vi.restoreAllMocks();
      const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      vi.stubEnv("MDV_DEBUG_MENTIONS", "1");
      try {
        const impl = (() =>
          Promise.resolve({
            status: 500,
            headers: new Headers(),
            text: () => Promise.reject(new Error("body broken")),
          })) as unknown as typeof fetch;

        yield* send(impl, adapter.request(KEY, "token"));

        const lines = Arr.join(
          Arr.map(spy.mock.calls, (call) => String(call[0])),
          "\n",
        );
        expect(lines).toContain("body read error: body broken");
        expect(lines).toContain("-> 500 failed");
      } finally {
        vi.unstubAllEnvs();
        spy.mockRestore();
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );

  it.effect("writes one line per process naming the host, the provider, and the count", () =>
    Effect.gen(function* () {
      vi.restoreAllMocks();
      vi.resetModules();
      const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      try {
        const module = yield* Effect.promise(() => import("./mention-transport.ts"));
        const { impl } = fakeFetch(200, { username: "ada" });
        const transport = module.httpMentionTransport(impl);

        yield* transport.lookup({ ...adapter.request(KEY, "token"), count: 3 });
        yield* transport.lookup(adapter.request({ ...KEY, id: "223456789012345678" }, "token"));

        const lines = Arr.filter(
          Arr.map(spy.mock.calls, (call) => String(call[0])),
          (line) => Str.includes(line, "mention ids"),
        );
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain("discord.com");
        expect(lines[0]).toContain("discord");
        expect(lines[0]).toContain("3");
      } finally {
        spy.mockRestore();
      }
    }).pipe(Effect.provide(ProcessEnvConfigLayer)),
  );
});
