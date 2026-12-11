import { MENTION_ADAPTERS, type MentionLookupRequest } from "@mdv/core";
import { Array as Arr, ConfigProvider, Effect, Option, String as Str } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  const impl = (async (input: string, init?: RequestInit) => {
    calls.push({ url: input, headers: (init?.headers ?? {}) as Record<string, string> });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, impl };
};

const send = (impl: typeof fetch, request: MentionLookupRequest) =>
  Effect.runPromise(
    httpMentionTransport(impl)
      .lookup(request)
      .pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(process.env)))),
  );

describe("httpMentionTransport", () => {
  beforeEach(() => {
    // The trace line is asserted once, in its own test; every other send is silent.
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the adapter's user and role-map requests with both headers", async () => {
    const { calls, impl } = fakeFetch(200, { username: "ada" });

    const user = await send(impl, adapter.request(KEY, "token"));
    const roles = await send(impl, adapter.rolesRequest(SCOPE, "token"));

    expect(user).toEqual({ _tag: "answer", payload: { username: "ada" } });
    expect(roles).toEqual({ _tag: "answer", payload: { username: "ada" } });
    expect(calls[0]?.url).toBe(`https://discord.com/api/v10/users/${KEY.id}`);
    expect(calls[1]?.url).toBe(`https://discord.com/api/v10/guilds/${SCOPE}/roles`);
    for (const call of calls) {
      expect(call.headers.Authorization).toBe("Bot token");
      expect(call.headers["User-Agent"]).toBeDefined();
    }
  });

  it("maps every status", async () => {
    const cases: readonly (readonly [number, string])[] = [
      [200, "answer"],
      [401, "rejected"],
      [403, "rejected"],
      [429, "rateLimited"],
      [500, "failed"],
    ];

    for (const [status, tag] of cases) {
      const { impl } = fakeFetch(status);
      await expect(send(impl, adapter.request(KEY, "token"))).resolves.toMatchObject({
        _tag: tag,
      });
    }
  });

  it("maps invalid JSON to failed", async () => {
    const impl = (async () => new Response("not json", { status: 200 })) as unknown as typeof fetch;

    await expect(send(impl, adapter.request(KEY, "token"))).resolves.toEqual({
      _tag: "failed",
    });
  });

  it("maps a thrown fetch to failed", async () => {
    const impl = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;

    await expect(send(impl, adapter.request(KEY, "token"))).resolves.toEqual({
      _tag: "failed",
    });
  });

  it("stays quiet without MDV_DEBUG_MENTIONS", async () => {
    vi.restoreAllMocks();
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      const { impl } = fakeFetch(404, { message: "Unknown User", code: 10013 });
      await send(impl, adapter.request(KEY, "token"));

      const lines = Arr.filter(
        Arr.map(spy.mock.calls, (call) => String(call[0])),
        (line) => Str.includes(line, "mdv mentions:"),
      );
      expect(lines).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it("prints request, status, body, and timing only when MDV_DEBUG_MENTIONS=1", async () => {
    vi.restoreAllMocks();
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    vi.stubEnv("MDV_DEBUG_MENTIONS", "1");
    try {
      const { impl } = fakeFetch(404, { message: "Unknown User", code: 10013 });
      await send(impl, adapter.request(KEY, "secret-token"));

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
  });

  it("reads the debug flag the way a boolean is spelled", async () => {
    vi.restoreAllMocks();
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      const { impl } = fakeFetch(404, { message: "Unknown User", code: 10013 });

      for (const on of ["true", "yes", "on"]) {
        spy.mockClear();
        vi.stubEnv("MDV_DEBUG_MENTIONS", on);
        await send(impl, adapter.request(KEY, "token"));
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
        await expect(send(impl, adapter.request(KEY, "token"))).resolves.toEqual({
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
  });

  it("redacts the token from a response excerpt", async () => {
    vi.restoreAllMocks();
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    vi.stubEnv("MDV_DEBUG_MENTIONS", "1");
    try {
      const { impl } = fakeFetch(401, { message: "secret-token" });
      await send(impl, adapter.request(KEY, "secret-token"));

      const lines = Arr.map(spy.mock.calls, (call) => String(call[0]));
      expect(Arr.join(lines, "\n")).not.toContain("secret-token");
      expect(Arr.join(lines, "\n")).toContain("[redacted]");
    } finally {
      vi.unstubAllEnvs();
      spy.mockRestore();
    }
  });

  it("traces a body that cannot be read", async () => {
    vi.restoreAllMocks();
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    vi.stubEnv("MDV_DEBUG_MENTIONS", "1");
    try {
      const impl = (async () => ({
        status: 500,
        headers: new Headers(),
        text: async () => {
          throw new Error("body broken");
        },
      })) as unknown as typeof fetch;

      await send(impl, adapter.request(KEY, "token"));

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
  });

  it("writes one line per process naming the host, the provider, and the count", async () => {
    vi.restoreAllMocks();
    vi.resetModules();
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      const { httpMentionTransport: fresh } = await import("./mention-transport.ts");
      const { impl } = fakeFetch(200, { username: "ada" });
      const transport = fresh(impl);

      await Effect.runPromise(transport.lookup({ ...adapter.request(KEY, "token"), count: 3 }));
      await Effect.runPromise(
        transport.lookup(adapter.request({ ...KEY, id: "223456789012345678" }, "token")),
      );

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
  });
});
