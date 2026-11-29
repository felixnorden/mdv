// @effect-diagnostics unstableApiUsage:off
import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { Layer } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import type * as HttpPlatform from "effect/http/HttpPlatform";
import type * as HttpServer from "effect/http/HttpServer";
import * as Path from "effect/Path";

/**
 * The services every effectful module may ask for. `HttpServer` and
 * `HttpPlatform` are part of the set but provided beside the command, because
 * the host and port differ per command.
 */
export type PlatformServices =
  | FileSystem.FileSystem
  | Path.Path
  | Digest.Digest
  | SecureRandom.SecureRandom
  | HttpServer.HttpServer
  | HttpPlatform.HttpPlatform;

/** The runtime stack: Bun's file system and path, and WebCrypto's crypto. */
export const platformLayer: Layer.Layer<
  FileSystem.FileSystem | Path.Path | Digest.Digest | SecureRandom.SecureRandom
> = Layer.mergeAll(
  BunFileSystem.layer,
  BunPath.layer,
  Digest.layerWebCrypto,
  SecureRandom.layerWebCrypto,
);
