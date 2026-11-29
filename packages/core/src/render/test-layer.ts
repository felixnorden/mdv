// @effect-diagnostics unstableApiUsage:off
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { Layer } from "effect";
import { Digest, SecureRandom } from "effect/crypto";

/**
 * The renderer's test edge: the Node platform and the WebCrypto crypto
 * services, nothing else. Imported by tests only, so `@effect/platform-node`
 * never reaches the compiled graph.
 */
export const rendererTestLayer = Layer.mergeAll(
  NodeFileSystem.layer,
  NodePath.layer,
  Digest.layerWebCrypto,
  SecureRandom.layerWebCrypto,
);
