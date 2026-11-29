// @effect-diagnostics unstableApiUsage:off
import { Effect, Match, Path, Schema } from "effect";
import * as FileSystem from "effect/FileSystem";
import type * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import type { PlatformError } from "effect/PlatformError";

export class AssetRejected extends Schema.TaggedError<
  AssetRejected,
  { readonly brand: unique symbol }
>()("AssetRejected", {
  status: Schema.Literals([403, 404]),
  reason: Schema.Literals(["traversal", "symlinkEscape", "missing"]),
  message: Schema.String,
}) {}

const reject = (
  status: 403 | 404,
  reason: "traversal" | "symlinkEscape" | "missing",
  message: string,
): Effect.Effect<never, AssetRejected> =>
  Effect.fail(AssetRejected.make({ status, reason, message }));

const contains = (root: string, candidate: string, separator: string): boolean =>
  candidate === root || candidate.startsWith(`${root}${separator}`);

const decodePath = (encoded: string): string | null => {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
};

const missing = (message: string): AssetRejected =>
  AssetRejected.make({ status: 404, reason: "missing", message });

/**
 * Resolve a `/local/*` request inside the source file's directory only. The
 * real-path check is what rejects a symlink escape; the segment check rejects
 * encoded traversal before the file system sees it.
 */
export const resolveAsset = (
  root: string,
  urlPath: string,
  prefix = "/local/",
): Effect.Effect<string, AssetRejected, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const withoutQuery = urlPath.split("?")[0] ?? "";
    const pathname = withoutQuery.split("#")[0] ?? "";
    if (!pathname.startsWith(prefix)) {
      return yield* reject(403, "traversal", "not a local asset path");
    }

    const encoded = pathname.slice(prefix.length);
    if (/%(?:2f|5c)/iu.test(encoded)) {
      return yield* reject(403, "traversal", "encoded separator");
    }

    const decoded = decodePath(encoded);
    if (decoded === null) {
      return yield* reject(403, "traversal", "invalid encoding");
    }

    const segments = decoded.replaceAll("\\", "/").split("/");
    if (segments.some((segment) => segment === "..")) {
      return yield* reject(403, "traversal", "parent segment");
    }

    const relative = segments.filter((segment) => segment !== "" && segment !== ".").join("/");
    if (relative === "") {
      return yield* reject(404, "missing", "no asset path");
    }

    const realOf = (target: string, message: string): Effect.Effect<string, AssetRejected> =>
      fileSystem.realPath(target).pipe(Effect.mapError(() => missing(message)));

    const resolvedRoot = yield* realOf(root, "missing root");

    const candidate = path.resolve(resolvedRoot, relative);
    if (!contains(resolvedRoot, candidate, path.sep)) {
      return yield* reject(403, "traversal", "outside the root");
    }

    const real = yield* realOf(candidate, "missing file");

    if (!contains(resolvedRoot, real, path.sep)) {
      return yield* reject(403, "symlinkEscape", "symlink leaves the root");
    }
    return real;
  });

export type AssetPolicy = {
  readonly contentType: string;
  readonly inline: boolean;
};

const policyOf = (extension: string): AssetPolicy =>
  Match.value(extension).pipe(
    Match.when(".png", () => ({ contentType: "image/png", inline: true })),
    Match.whenOr(".jpg", ".jpeg", () => ({ contentType: "image/jpeg", inline: true })),
    Match.when(".gif", () => ({ contentType: "image/gif", inline: true })),
    Match.when(".webp", () => ({ contentType: "image/webp", inline: true })),
    Match.when(".md", () => ({ contentType: "text/markdown; charset=utf-8", inline: true })),
    Match.when(".txt", () => ({ contentType: "text/plain; charset=utf-8", inline: true })),
    Match.orElse(() => ({ contentType: "application/octet-stream", inline: false })),
  );

/**
 * Raster images and markdown/plain text render inline; every other local file
 * is an attachment with `nosniff`, so a local HTML, SVG, or JS file downloads
 * instead of running on the loopback origin.
 */
export const assetPolicy = (file: string): Effect.Effect<AssetPolicy, never, Path.Path> =>
  Effect.map(Path.Path, (path) => policyOf(path.extname(file).toLowerCase()));

export const localAssetResponse = (
  file: string,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  PlatformError,
  HttpPlatform.HttpPlatform | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const policy = yield* assetPolicy(file);
    const headers: Record<string, string> = {
      "x-content-type-options": "nosniff",
    };
    if (!policy.inline) {
      headers["content-disposition"] = `attachment; filename="${path.basename(file)}"`;
    }
    return yield* HttpServerResponse.file(file, { contentType: policy.contentType }).pipe(
      Effect.map((response) => HttpServerResponse.setHeaders(response, headers)),
    );
  });
