// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import type { DocumentModel } from "@mdv/core";
import type { ExportFamilyBundle } from "@mdv/core/export";
import { Effect, FileSystem, Path, Result } from "effect";

/** The one bundle per drawing family, in first-use order. */
export type FamilyBundleSuccess = {
  readonly families: readonly string[];
  readonly bundles: readonly ExportFamilyBundle[];
};

/** The families whose client bundle the build did not write. */
export type FamilyBundleRefusal = { readonly missing: readonly string[] };

export type FamilyBundles = Result.Result<FamilyBundleSuccess, FamilyBundleRefusal>;

/** The document's distinct drawing families, in first-use order. */
export const familiesOf = (model: DocumentModel): readonly string[] => {
  const families: string[] = [];
  for (const block of model.blocks) {
    const diagram = block.diagram;
    if (diagram === undefined || diagram.coverage !== "covered") continue;
    if (!families.includes(diagram.family)) families.push(diagram.family);
  }
  return families;
};

/**
 * One bundle per family the model names, read from the client build. A missing
 * bundle is a named failure; omitting it would reserve a region that can never
 * draw and leave the status pending forever.
 */
export const familyBundlesOf = Effect.fnUntraced(function* (input: {
  readonly model: DocumentModel;
  readonly clientDir: string;
}): Effect.fn.Return<FamilyBundles, never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const families = familiesOf(input.model);
  const bundles: ExportFamilyBundle[] = [];
  const missing: string[] = [];

  for (const family of families) {
    const file = path.join(input.clientDir, "export", `${family}.js`);
    const bundle = yield* fileSystem.readFileString(file).pipe(Effect.orElseSucceed(() => null));
    if (bundle === null) missing.push(family);
    else bundles.push({ name: family, bundle });
  }

  if (missing.length > 0) return Result.fail({ missing });
  return Result.succeed({ families, bundles });
});
