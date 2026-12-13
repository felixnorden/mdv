// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Path, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import type { ElementContent } from "hast";
import { describe, expect } from "vitest";

import type { Block, DocumentModel } from "@mdv/core";
import type { ExportOptions } from "@mdv/core/export";

import { PlatformTestLayer } from "../test-platform.ts";

import { resolveDocument, type ResolvedParts, type UserSheets } from "./resolver.ts";

/** The resolved blocks as one string, for the assertions that read markup. */
const bodyOf = (parts: ResolvedParts): string =>
  Arr.join(
    Arr.map(parts.blocks, (block) => block.html),
    "\n",
  );

const options: ExportOptions = {
  pageSize: { name: "A4", orientation: null },
  margins: "20mm",
  header: true,
  footer: false,
  toc: false,
  printTheme: "light",
  codeSheets: { light: null, dark: null },
};

const CLIENT_CSS = "body{margin:0}";

/** A fresh directory for one resolution, the way a source tree would be. */
const temporary = Effect.fnUntraced(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectory({ prefix: "mdv-export-" }).pipe(Effect.orDie);
});

/** A client build: one index, one stylesheet, one theme sheet. */
const clientDirOf = Effect.fnUntraced(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* temporary();
  yield* fileSystem.makeDirectory(path.join(dir, "assets"), { recursive: true }).pipe(Effect.orDie);
  yield* fileSystem
    .makeDirectory(path.join(dir, "theme-sheets"), { recursive: true })
    .pipe(Effect.orDie);
  yield* fileSystem
    .writeFileString(
      path.join(dir, "index.html"),
      '<!doctype html><html><head><link rel="stylesheet" crossorigin href="/assets/index-abc.css"></head><body></body></html>',
    )
    .pipe(Effect.orDie);
  yield* fileSystem
    .writeFileString(path.join(dir, "assets/index-abc.css"), CLIENT_CSS)
    .pipe(Effect.orDie);
  yield* fileSystem
    .writeFileString(
      path.join(dir, "theme-sheets/github-light-high-contrast.css"),
      ":root{--mdv-foreground:#000}",
    )
    .pipe(Effect.orDie);
  return dir;
});

const imageNode = (source: string): ElementContent => ({
  type: "element",
  tagName: "img",
  properties: { src: source, dataMdvSource: source },
  children: [],
});

const modelWith = (nodes: readonly ElementContent[]): DocumentModel => {
  const block: Block = {
    kind: "html",
    range: { startLine: 1, endLine: 1 },
    hash: "0",
    hast: [...nodes],
  };
  return { title: null, optionsHash: "0", headings: [], blocks: [block] };
};

const resolveOf = Effect.fnUntraced(function* (input: {
  readonly model: DocumentModel;
  readonly destination: string;
  readonly sourceRoot: string;
  readonly allowRemote: boolean;
  readonly userSheets?: UserSheets;
  readonly fetchImage?: Parameters<typeof resolveDocument>[0]["fetchImage"];
  readonly clientDir?: string;
}) {
  let clientDir = input.clientDir;
  if (clientDir === undefined) clientDir = yield* clientDirOf();

  return yield* resolveDocument({
    model: input.model,
    options,
    destination: input.destination,
    clientDir,
    roots: { sourceRoot: input.sourceRoot, imageRoot: null },
    allowRemote: input.allowRemote,
    ...(input.userSheets === undefined ? {} : { userSheets: input.userSheets }),
    ...(input.fetchImage === undefined ? {} : { fetchImage: input.fetchImage }),
  });
});

describe("content resolver", () => {
  it.effect("resolves a local image to a data URL when the source names one", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* temporary();
      yield* fileSystem
        .writeFile(path.join(dir, "pic.png"), new Uint8Array([1, 2, 3]))
        .pipe(Effect.orDie);
      const parts = yield* resolveOf({
        model: modelWith([imageNode("pic.png")]),
        destination: path.join(dir, "out.html"),
        sourceRoot: dir,
        allowRemote: true,
      });

      expect(bodyOf(parts)).toContain('src="data:image/png;base64,');
      expect(bodyOf(parts)).not.toContain("/local/");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("omits the address and names the path when remote images are refused", () =>
    Effect.gen(function* () {
      const parts = yield* resolveOf({
        model: modelWith([imageNode("https://example.test/a.png")]),
        destination: "/tmp/out.html",
        sourceRoot: "/tmp",
        allowRemote: false,
      });

      expect(bodyOf(parts)).not.toContain("<img");
      expect(bodyOf(parts)).not.toContain("http");
      expect(bodyOf(parts)).toContain("data-mdv-placeholder");
      expect(bodyOf(parts)).toContain("/a.png");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.live("leaves the absolute address when a remote image exceeds its timeout", () =>
    Effect.gen(function* () {
      const parts = yield* resolveOf({
        model: modelWith([imageNode("https://example.test/a.png")]),
        destination: "/tmp/out.html",
        sourceRoot: "/tmp",
        allowRemote: true,
        fetchImage: () =>
          Effect.sleep("600 millis").pipe(
            Effect.as({ bytes: new Uint8Array([1]), contentType: "image/png" }),
          ),
      });

      expect(bodyOf(parts)).toContain('src="https://example.test/a.png"');
      expect(bodyOf(parts)).not.toContain("data-mdv-export-failure");
      expect(parts.remoteTimeouts).toBe(1);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect(
    "marks the block that failed and names the resolved path when an image is missing",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const dir = yield* temporary();
        const parts = yield* resolveOf({
          model: modelWith([imageNode("missing.png")]),
          destination: path.join(dir, "out.html"),
          sourceRoot: dir,
          allowRemote: true,
        });

        expect(bodyOf(parts)).toContain('data-mdv-export-failure="');
        expect(bodyOf(parts)).toContain(path.join(dir, "missing.png"));
        expect(bodyOf(parts)).toContain("data-mdv-placeholder");
        expect(bodyOf(parts)).toContain(`>${path.join(dir, "missing.png")}<`);
      }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("inlines a reachable remote image and leaves an unreachable one absolute", () =>
    Effect.gen(function* () {
      const parts = yield* resolveOf({
        model: modelWith([
          imageNode("https://good.test/a.png"),
          imageNode("https://bad.test/a.png"),
        ]),
        destination: "/tmp/out.html",
        sourceRoot: "/tmp",
        allowRemote: true,
        fetchImage: (url) =>
          Effect.succeed(
            Str.includes(url, "good.test")
              ? { bytes: new Uint8Array([1, 2, 3]), contentType: "image/png" }
              : null,
          ),
      });

      expect(bodyOf(parts)).toContain('src="data:image/png;base64,');
      expect(bodyOf(parts)).toContain('src="https://bad.test/a.png"');
      expect(bodyOf(parts)).not.toContain("data-mdv-export-failure");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("inlines nothing remote when the policy refuses it", () =>
    Effect.gen(function* () {
      const calls: string[] = [];
      const parts = yield* resolveOf({
        model: modelWith([imageNode("https://example.test/a.png")]),
        destination: "/tmp/out.html",
        sourceRoot: "/tmp",
        allowRemote: false,
        fetchImage: (url) => {
          calls.push(url);
          return Effect.succeed({ bytes: new Uint8Array([1]), contentType: "image/png" });
        },
      });

      expect(calls).toEqual([]);
      expect(bodyOf(parts)).not.toContain("http");
      expect(bodyOf(parts)).not.toContain("<img");
      expect(bodyOf(parts)).toContain("data-mdv-placeholder");
      expect(bodyOf(parts)).toContain("/a.png");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("leaves a reserved diagram's source visible in the static file", () =>
    Effect.gen(function* () {
      const diagram: DocumentModel = {
        title: null,
        optionsHash: "0",
        headings: [],
        blocks: [
          {
            kind: "diagram",
            range: { startLine: 1, endLine: 3 },
            hash: "d",
            hast: [
              {
                type: "element",
                tagName: "div",
                properties: {
                  dataMdvDiagram: "flowchart",
                  dataMdvDiagramSyntax: "flowchart",
                  dataMdvDiagramCoverage: "covered",
                },
                children: [
                  {
                    type: "element",
                    tagName: "div",
                    properties: { dataMdvDiagramState: "pending" },
                    children: [],
                  },
                  {
                    type: "element",
                    tagName: "pre",
                    properties: { hidden: true },
                    children: [{ type: "text", value: "flowchart TD" }],
                  },
                ],
              },
            ],
            diagram: {
              family: "flowchart",
              syntax: "flowchart",
              coverage: "covered",
              source: "flowchart TD",
              translated: "flowchart TD",
            },
          },
        ],
      };
      const parts = yield* resolveOf({
        model: diagram,
        destination: "/tmp/out.html",
        sourceRoot: "/tmp",
        allowRemote: false,
      });

      expect(bodyOf(parts)).toContain('data-mdv-diagram-state="pending"');
      expect(bodyOf(parts)).toContain("flowchart TD");
      expect(bodyOf(parts)).not.toMatch(/<pre[^>]*\bhidden/u);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("embeds a font face from its first source and drops the alternatives", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* temporary();
      yield* fileSystem
        .writeFile(path.join(dir, "a.woff2"), new Uint8Array([1, 2, 3]))
        .pipe(Effect.orDie);
      const css =
        '@font-face{font-family:X;src:url(./a.woff2) format("woff2"),url(./a.woff) format("woff")}';
      const parts = yield* resolveOf({
        model: modelWith([]),
        destination: path.join(dir, "out.html"),
        sourceRoot: dir,
        allowRemote: true,
        userSheets: { markdown: { css, dir }, code: null },
      });

      expect(parts.userCss[0]?.css).toContain("data:font/woff2;base64,");
      expect(parts.userCss[0]?.css).not.toContain("a.woff");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("embeds a build-root font face from its absolute asset address", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const clientDir = yield* clientDirOf();
      yield* fileSystem
        .writeFile(path.join(clientDir, "assets", "a.woff2"), new Uint8Array([1, 2, 3]))
        .pipe(Effect.orDie);
      yield* fileSystem
        .writeFileString(
          path.join(clientDir, "assets/index-abc.css"),
          '@font-face{font-family:X;src:url(/assets/a.woff2) format("woff2")}',
        )
        .pipe(Effect.orDie);

      const parts = yield* resolveOf({
        model: modelWith([]),
        destination: "/tmp/out.html",
        sourceRoot: "/tmp",
        allowRemote: true,
        clientDir,
      });

      expect(parts.clientCss).toContain("data:font/woff2;base64,");
      expect(parts.clientCss).not.toContain("/assets/a.woff2");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps one source when the build already inlined the first font source", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const clientDir = yield* clientDirOf();
      yield* fileSystem
        .writeFileString(
          path.join(clientDir, "assets/index-abc.css"),
          '@font-face{font-family:X;src:url(data:font/woff2;base64,AA==)format("woff2"),url(/assets/a.woff)format("woff")}',
        )
        .pipe(Effect.orDie);

      const parts = yield* resolveOf({
        model: modelWith([]),
        destination: "/tmp/out.html",
        sourceRoot: "/tmp",
        allowRemote: true,
        clientDir,
      });

      expect(parts.clientCss).toContain("data:font/woff2;base64,AA==");
      expect(parts.clientCss).not.toContain("/assets/a.woff");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("rewrites a served link relative to the destination directory", () =>
    Effect.gen(function* () {
      const link: ElementContent = {
        type: "element",
        tagName: "a",
        properties: { href: "/local/other.md" },
        children: [{ type: "text", value: "other" }],
      };
      const external: ElementContent = {
        type: "element",
        tagName: "a",
        properties: { href: "https://example.test/x" },
        children: [{ type: "text", value: "x" }],
      };
      const parts = yield* resolveOf({
        model: modelWith([link, external]),
        destination: "/tmp/out/a.html",
        sourceRoot: "/tmp",
        allowRemote: true,
      });

      expect(bodyOf(parts)).toContain('href="../other.md"');
      expect(bodyOf(parts)).toContain('href="https://example.test/x"');
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("refuses a read outside the source root", () =>
    Effect.gen(function* () {
      const parts = yield* resolveOf({
        model: modelWith([imageNode("../../etc/passwd")]),
        destination: "/tmp/out/a.html",
        sourceRoot: "/tmp/out",
        allowRemote: true,
      });

      expect(bodyOf(parts)).not.toContain("<img");
      expect(bodyOf(parts)).toContain("data-mdv-placeholder");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
