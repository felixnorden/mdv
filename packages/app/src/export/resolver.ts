// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics asyncFunction:off
import {
  AUTHORED_SOURCE_PROPERTY,
  PLACEHOLDER_MARKER,
  RESOLVED_PATH_PROPERTY,
  classifyImageSource,
  placeholderFor,
  type DocumentModel,
  type RenderOptions,
} from "@mdv/core";
import {
  EXPORT_FAILURE_ATTRIBUTE,
  type ExportBlock,
  type ExportOptions,
  type ExportUserSheet,
} from "@mdv/core/export";
import { Clock, Effect, FileSystem, Option, Path, Schema } from "effect";
import type { Element, ElementContent, Properties } from "hast";
import { toHtml } from "hast-util-to-html";

import { assetPolicy, resolveAsset } from "../assets.ts";
import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from "../client/theme-defaults.ts";

/** One remote image's 500 ms cap; the aggregate stops fetching after 750 ms. */
export const REMOTE_IMAGE_TIMEOUT_MS = 500;
export const REMOTE_BUDGET_MS = 750;

export type RemoteImage = {
  readonly bytes: Uint8Array;
  readonly contentType: string | null;
};

export type FetchRemoteImage = (url: string) => Effect.Effect<RemoteImage | null>;

export class ResolveError extends Schema.TaggedError<
  ResolveError,
  { readonly brand: unique symbol }
>()("ResolveError", {
  message: Schema.String,
}) {}

export class ReadFailure extends Schema.TaggedError<
  ReadFailure,
  { readonly brand: unique symbol }
>()("ReadFailure", {
  path: Schema.String,
}) {}

type ReadFile = (path: string) => Effect.Effect<Uint8Array, ReadFailure>;

export type UserSheetInput = {
  readonly css: string;
  /** `url()` values in the sheet resolve against this directory. */
  readonly dir: string;
};

export type UserSheets = {
  readonly markdown: UserSheetInput | null;
  readonly code: UserSheetInput | null;
};

export type ResolveInput = {
  readonly model: DocumentModel;
  readonly options: ExportOptions;
  readonly destination: string;
  readonly clientDir: string;
  readonly roots: {
    readonly sourceRoot: string | null;
    readonly imageRoot: string | null;
  };
  readonly allowRemote: boolean;
  readonly userSheets?: UserSheets;
  /** Test seam; the real fetch is bounded by the same two budgets. */
  readonly fetchImage?: FetchRemoteImage;
  readonly read?: ReadFile;
};

export type ResolvedParts = {
  /** One entry per non-empty block, in document order; the builder wraps them. */
  readonly blocks: readonly ExportBlock[];
  readonly clientCss: string;
  readonly tokenCss: string;
  readonly userCss: readonly ExportUserSheet[];
  readonly fetchedRemote: boolean;
  readonly remoteTimeouts: number;
};

type RenderClassOptions = Pick<RenderOptions, "imageRoot" | "allowRemote">;

const FONT_MIME: Readonly<Record<string, string>> = {
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
};

const FONT_FORMAT: Readonly<Record<string, string>> = {
  ".woff2": "woff2",
  ".woff": "woff",
  ".ttf": "truetype",
  ".otf": "opentype",
  ".eot": "embedded-opentype",
};

const IMAGE_MIME: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

const isRemoteSource = (source: string): boolean =>
  source.startsWith("//") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(source);

/** A refused remote image names its URL path, never the address. */
export const remotePathOf = (source: string): string => {
  try {
    return new URL(source.startsWith("//") ? `https:${source}` : source).pathname || source;
  } catch {
    return source;
  }
};

const dataUrl = (contentType: string, bytes: Uint8Array): string =>
  `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;

const stringProperty = (properties: Properties, name: string): string | null => {
  const value = properties[name];
  return typeof value === "string" ? value : null;
};

const sizeOf = (properties: Properties): { width?: string; height?: string } => {
  const width = properties.width;
  const height = properties.height;
  return {
    ...(typeof width === "string" || typeof width === "number" ? { width: String(width) } : {}),
    ...(typeof height === "string" || typeof height === "number" ? { height: String(height) } : {}),
  };
};

const altOf = (properties: Properties): string =>
  typeof properties.alt === "string" ? properties.alt : "";

const placeholderOf = (input: {
  readonly authored: string;
  readonly resolvedPath: string;
  readonly properties: Properties;
  readonly failure?: string;
  /** A refused remote address never enters the document, not even as text. */
  readonly keepAuthored?: boolean;
}): Element => {
  const placeholder = placeholderFor(
    input.authored,
    input.resolvedPath,
    sizeOf(input.properties),
    altOf(input.properties),
  );

  if (input.keepAuthored === false) delete placeholder.properties[AUTHORED_SOURCE_PROPERTY];

  if (input.failure !== undefined) {
    placeholder.properties[EXPORT_FAILURE_ATTRIBUTE] = input.failure;
  }

  return placeholder;
};

const withText = (node: Element, text: string): Element => ({
  ...node,
  properties: { ...node.properties, [RESOLVED_PATH_PROPERTY]: text },
  children: [{ type: "text", value: text }],
});

type Context = {
  readonly input: ResolveInput;
  readonly renderOptions: RenderClassOptions;
  readonly fetchImage: FetchRemoteImage;
  readonly read: ReadFile;
  readonly path: Path.Path;
  readonly remote: { fetched: boolean; timeouts: number; elapsed: number };
};

const readText = (
  fileSystem: FileSystem.FileSystem,
  path: string,
  message: string,
): Effect.Effect<string, ResolveError> =>
  fileSystem.readFileString(path).pipe(Effect.mapError(() => ResolveError.make({ message })));

/** The built client sheet's file, from the one `<link rel="stylesheet">`. */
const clientSheetPath = (
  clientDir: string,
  path: Path.Path,
  fileSystem: FileSystem.FileSystem,
): Effect.Effect<string, ResolveError> =>
  Effect.gen(function* () {
    const html = yield* readText(
      fileSystem,
      path.join(clientDir, "index.html"),
      `client build is missing beside ${clientDir}; run bun run build`,
    );
    const link = /<link\b[^>]*>/giu;
    for (const tag of html.matchAll(link)) {
      if (!/\brel\s*=\s*"stylesheet"/iu.test(tag[0])) continue;
      const href = /\bhref\s*=\s*"([^"]+)"/iu.exec(tag[0]);
      if (href === null) continue;
      const address = href[1] ?? "";
      if (isRemoteSource(address) || address.startsWith("data:")) continue;
      return path.join(clientDir, address.replace(/^\/+/u, ""));
    }
    return yield* ResolveError.make({
      message: `client build in ${clientDir} names no stylesheet; run bun run build`,
    });
  });

const sheetIdOf = (options: ExportOptions, mode: "light" | "dark"): string =>
  options.codeSheets[mode] ?? (mode === "light" ? DEFAULT_LIGHT_THEME : DEFAULT_DARK_THEME);

const tokenSheetPath = (clientDir: string, id: string, path: Path.Path): string =>
  path.join(clientDir, "theme-sheets", `${id}.css`);

/** One `@font-face`, its first `src`, and no alternatives. */
const embedFonts = (
  css: string,
  baseDir: string,
  /** A build-root sheet's absolute `url(/assets/…)`; `null` keeps a user path. */
  absoluteRoot: string | null,
  read: ReadFile,
  path: Path.Path,
): Effect.Effect<string> =>
  Effect.gen(function* () {
    const blocks = [...css.matchAll(/@font-face\s*\{[^}]*\}/giu)];
    let output = "";
    let cursor = 0;

    for (const block of blocks) {
      const start = block.index ?? cursor;
      output += css.slice(cursor, start);
      cursor = start + block[0].length;

      const declaration = /\bsrc\s*:/iu.exec(block[0]);
      if (declaration === null) {
        output += block[0];
        continue;
      }

      // A data URL's own `;base64` is part of the value, so the declaration
      // ends at a `;` or `}` only outside parentheses.
      const valueStart = declaration.index + declaration[0].length;
      let depth = 0;
      let valueEnd = valueStart;
      for (; valueEnd < block[0].length; valueEnd += 1) {
        const character = block[0][valueEnd];
        if (character === "(") depth += 1;
        else if (character === ")") depth = Math.max(0, depth - 1);
        else if ((character === ";" || character === "}") && depth === 0) break;
      }
      const value = block[0].slice(valueStart, valueEnd);
      const replaceValue = (replacement: string): string =>
        `${block[0].slice(0, valueStart)}${replacement}${block[0].slice(valueEnd)}`;

      const first = /url\(\s*["']?([^"')]+)["']?\s*\)/iu.exec(value);
      if (first === null) {
        output += block[0];
        continue;
      }
      const address = first[1] ?? "";

      // Keep one source. A build that already inlined its first source keeps
      // that one; a readable file becomes data; a missing file drops the face.
      const oneSource = /url\(\s*["']?[^"')]+["']?\s*\)(?:\s*format\([^)]*\))?/iu.exec(value);
      if (address.startsWith("data:")) {
        output += replaceValue(oneSource?.[0] ?? "");
        continue;
      }

      const file = address.startsWith("/")
        ? absoluteRoot === null
          ? address
          : path.join(absoluteRoot, address.replace(/^\/+/u, ""))
        : path.resolve(baseDir, address);
      const bytes = yield* Effect.result(read(file));
      if (bytes._tag === "Failure") continue;

      const extension = path.extname(file).toLowerCase();
      const mime = FONT_MIME[extension];
      if (mime === undefined) {
        output += block[0];
        continue;
      }
      output += replaceValue(
        `url(${dataUrl(mime, bytes.success)}) format("${FONT_FORMAT[extension] ?? "woff2"}")`,
      );
    }

    return output + css.slice(cursor);
  });

const resolveImage = (
  node: Element,
  context: Context,
): Effect.Effect<ElementContent, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const authored = stringProperty(node.properties, AUTHORED_SOURCE_PROPERTY) ?? "";
    const source = authored === "" ? stringProperty(node.properties, "src") : authored;
    if (source === null) return node;

    const classification = classifyImageSource(source, context.renderOptions, context.path);

    if (classification.outcome === "data") return node;

    if (classification.outcome === "relative" || classification.outcome === "rootReference") {
      const root =
        classification.outcome === "rootReference"
          ? context.input.roots.imageRoot
          : context.input.roots.sourceRoot;
      const prefix = classification.outcome === "rootReference" ? "/image-root/" : "/local/";
      const urlPath =
        classification.outcome === "rootReference"
          ? (stringProperty(node.properties, "src") ?? `${prefix}${source}`)
          : `${prefix}${source}`;

      if (root === null) {
        return placeholderOf({
          authored: source,
          resolvedPath: source,
          properties: node.properties,
        });
      }

      const resolved = yield* Effect.result(resolveAsset(root, urlPath, prefix));
      const attempted = context.path.resolve(root, urlPath.slice(prefix.length));

      if (resolved._tag === "Failure") {
        return placeholderOf({
          authored: source,
          resolvedPath: attempted,
          properties: node.properties,
          failure: attempted,
        });
      }

      const bytes = yield* Effect.result(context.read(resolved.success));
      if (bytes._tag === "Failure") {
        return placeholderOf({
          authored: source,
          resolvedPath: resolved.success,
          properties: node.properties,
          failure: resolved.success,
        });
      }

      return {
        ...node,
        properties: {
          ...node.properties,
          src: dataUrl((yield* assetPolicy(resolved.success)).contentType, bytes.success),
        },
      };
    }

    if (!context.input.allowRemote) {
      return placeholderOf({
        authored: source,
        resolvedPath: remotePathOf(source),
        properties: node.properties,
        keepAuthored: false,
      });
    }

    context.remote.fetched = true;
    const remaining = REMOTE_BUDGET_MS - context.remote.elapsed;
    if (remaining <= 0) return node;

    const started = yield* Clock.currentTimeMillis;
    const answer = yield* Effect.timeoutOption(
      context.fetchImage(source),
      `${Math.min(REMOTE_IMAGE_TIMEOUT_MS, remaining)} millis`,
    );
    const finished = yield* Clock.currentTimeMillis;
    context.remote.elapsed += Math.max(0, finished - started);

    if (Option.isNone(answer)) {
      context.remote.timeouts += 1;
      return node;
    }

    const image = answer.value;
    if (image === null) return node;

    const contentType =
      image.contentType ??
      IMAGE_MIME[context.path.extname(new URL(source).pathname).toLowerCase()] ??
      "application/octet-stream";
    return {
      ...node,
      properties: { ...node.properties, src: dataUrl(contentType, image.bytes) },
    };
  });

/** A placeholder the renderer made names a path, never a remote address. */
const resolvePlaceholder = (node: Element, context: Context): Element => {
  const authored = stringProperty(node.properties, AUTHORED_SOURCE_PROPERTY) ?? "";
  if (authored === "" || !isRemoteSource(authored)) return node;
  const rewritten = withText(node, remotePathOf(authored));
  if (!context.input.allowRemote) delete rewritten.properties[AUTHORED_SOURCE_PROPERTY];
  return rewritten;
};

/** A served link becomes a filesystem path relative to the destination. */
const rewriteLink = (node: Element, context: Context): Element => {
  const href = stringProperty(node.properties, "href");
  if (href === null) return node;

  const root = href.startsWith("/local/")
    ? context.input.roots.sourceRoot
    : href.startsWith("/image-root/")
      ? context.input.roots.imageRoot
      : null;
  if (root === null) return node;

  const prefix = href.startsWith("/local/") ? "/local/" : "/image-root/";
  const absolute = context.path.resolve(root, href.slice(prefix.length));
  const address = context.path
    .relative(context.path.dirname(context.input.destination), absolute)
    .split(context.path.sep)
    .join("/");
  return { ...node, properties: { ...node.properties, href: address } };
};

const resolveNodes = (
  nodes: readonly ElementContent[],
  context: Context,
): Effect.Effect<readonly ElementContent[], never, FileSystem.FileSystem | Path.Path> =>
  Effect.forEach(
    nodes,
    (node): Effect.Effect<readonly ElementContent[], never, FileSystem.FileSystem | Path.Path> => {
      if (node.type !== "element") return Effect.succeed([node]);
      if (node.tagName === "img")
        return resolveImage(node, context).pipe(Effect.map((one) => [one]));
      if (node.tagName === "a") return Effect.succeed([rewriteLink(node, context)]);
      if (node.tagName === "span" && PLACEHOLDER_MARKER in node.properties) {
        return Effect.succeed([resolvePlaceholder(node, context)]);
      }
      return resolveNodes(node.children, context).pipe(
        Effect.map((children) => [{ ...node, children: [...children] }]),
      );
    },
    { concurrency: 1 },
  ).pipe(Effect.map((chunks) => chunks.flat()));

const defaultFetch: FetchRemoteImage = (url) =>
  Effect.tryPromise({
    try: async () => {
      const response = await fetch(url);
      if (!response.ok) return null;
      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get("content-type"),
      };
    },
    catch: () => null,
  }).pipe(Effect.orElseSucceed(() => null));

const revealReservedSource = (nodes: readonly ElementContent[]): readonly ElementContent[] =>
  nodes.map((node) => {
    if (node.type !== "element") return node;
    if (node.tagName === "pre" && node.properties.hidden !== undefined) {
      const { hidden: _hidden, ...properties } = node.properties;
      return { ...node, properties };
    }
    return { ...node, children: [...revealReservedSource(node.children)] };
  });

/**
 * Reads every sheet, face, image, and link the document names and returns the
 * parts the document builder assembles. The only place an address becomes
 * content or disappears; every local read passes `resolveAsset`.
 */
export const resolveDocument = (
  input: ResolveInput,
): Effect.Effect<ResolvedParts, ResolveError, Path.Path | FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const read: ReadFile =
      input.read ??
      ((target) =>
        fileSystem
          .readFile(target)
          .pipe(Effect.mapError(() => ReadFailure.make({ path: target }))));
    const fetchImage = input.fetchImage ?? defaultFetch;

    const clientFile = yield* clientSheetPath(input.clientDir, path, fileSystem);
    const clientRaw = yield* readText(
      fileSystem,
      clientFile,
      `the built client sheet ${clientFile} is unreadable`,
    );
    const tokenFile = tokenSheetPath(
      input.clientDir,
      sheetIdOf(input.options, input.options.printTheme),
      path,
    );
    const tokenRaw = yield* readText(
      fileSystem,
      tokenFile,
      `the code theme sheet ${tokenFile} is missing; run bun run build`,
    );

    const clientCss = yield* embedFonts(
      clientRaw,
      path.dirname(clientFile),
      input.clientDir,
      read,
      path,
    );
    const tokenCss = yield* embedFonts(
      tokenRaw,
      path.dirname(tokenFile),
      input.clientDir,
      read,
      path,
    );

    const userCss: ExportUserSheet[] = [];
    const markdown = input.userSheets?.markdown ?? null;
    const code = input.userSheets?.code ?? null;
    if (markdown !== null) {
      userCss.push({
        slot: "user-markdown",
        css: yield* embedFonts(markdown.css, markdown.dir, null, read, path),
      });
    }
    if (code !== null) {
      userCss.push({
        slot: "user-code",
        css: yield* embedFonts(code.css, code.dir, null, read, path),
      });
    }

    const context: Context = {
      input,
      renderOptions: {
        imageRoot: input.roots.imageRoot,
        allowRemote: input.allowRemote,
      },
      fetchImage,
      read,
      path,
      remote: { fetched: false, timeouts: 0, elapsed: 0 },
    };

    const blocks: ExportBlock[] = [];
    for (const block of input.model.blocks) {
      const source = block.diagram === undefined ? block.hast : revealReservedSource(block.hast);
      const resolved = yield* resolveNodes(source, context);
      const html = toHtml([...resolved]);
      if (html !== "") blocks.push({ id: block.hash, html });
    }

    return {
      blocks,
      clientCss,
      tokenCss,
      userCss,
      fetchedRemote: context.remote.fetched,
      remoteTimeouts: context.remote.timeouts,
    };
  });
