// @effect-diagnostics unstableApiUsage:off
import { NodeChildProcessSpawner, NodeFileSystem, NodePath } from "@effect/platform-node";
import { Layer } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type { ChildProcessSpawner as Spawner } from "effect/process/ChildProcessSpawner";

/**
 * The editor suite's platform: files, paths, and a shell for the install
 * script's own tests. Imported by tests only, so `@effect/platform-node` never
 * reaches the compiled graph.
 */
export const PlatformTestLayer: Layer.Layer<FileSystem.FileSystem | Path.Path | Spawner> =
  NodeChildProcessSpawner.layer.pipe(
    Layer.provideMerge(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)),
  );
