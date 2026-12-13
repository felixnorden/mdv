// @effect-diagnostics unstableApiUsage:off
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { Layer } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

/**
 * The core suite's platform: the Node file system and path plus the same
 * WebCrypto layers the runtime uses. Imported by tests only, so
 * `@effect/platform-node` never reaches the compiled graph.
 */
export const PlatformTestLayer: Layer.Layer<
  FileSystem.FileSystem | Path.Path | Digest.Digest | SecureRandom.SecureRandom
> = Layer.mergeAll(
  NodeFileSystem.layer,
  NodePath.layer,
  Digest.layerWebCrypto,
  SecureRandom.layerWebCrypto,
);
