import { Schema } from "effect";

import { DEV_PORT } from "./dev-config.ts";
import { isPageArm, PAGE_ARMS, type PageArm } from "./page-arms.ts";

export type Command =
  | { readonly _tag: "render"; readonly file: string }
  | { readonly _tag: "preview"; readonly file: string; readonly arm: PageArm }
  | { readonly _tag: "dev"; readonly file: string; readonly arm: PageArm; readonly port: number }
  | { readonly _tag: "export"; readonly file: string; readonly destination: string }
  | { readonly _tag: "version" }
  | {
      readonly _tag: "editor";
      readonly logFile: string | null;
      readonly host: string;
      readonly port: number;
      readonly expose: boolean;
    };

export class UsageError extends Schema.TaggedError<UsageError, { readonly brand: unique symbol }>()(
  "UsageError",
  {
    message: Schema.String,
  },
) {}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

/** Loopback only; exposure is refused before a process exists (PT-5). */
export const loopbackOnly = (host: string, expose: boolean): UsageError | null => {
  if (expose) {
    return UsageError.make({
      message: `Refusing to open the preview to the world (--expose). PT-5 keeps the endpoint on loopback.`,
    });
  }
  if (!LOOPBACK.has(host)) {
    return UsageError.make({
      message: `Refusing non-loopback host ${host}. PT-5 keeps the endpoint on loopback.`,
    });
  }
  return null;
};

const valueAfter = (args: readonly string[], index: number, flag: string): string | UsageError => {
  const value = args[index + 1];
  if (value === undefined || value === "") {
    return UsageError.make({ message: `editor ${flag} needs a value` });
  }
  return value;
};

const editorArgs = (args: readonly string[]): Command | UsageError => {
  let logFile: string | null = null;
  let host = "127.0.0.1";
  let port = 0;
  let expose = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--expose") {
      expose = true;
      continue;
    }
    if (arg === "--log-file") {
      const value = valueAfter(args, index, "--log-file");
      if (value instanceof UsageError) return value;
      logFile = value;
      index += 1;
      continue;
    }
    if (arg === "--host") {
      const value = valueAfter(args, index, "--host");
      if (value instanceof UsageError) return value;
      host = value;
      index += 1;
      continue;
    }
    if (arg === "--port") {
      const value = valueAfter(args, index, "--port");
      if (value instanceof UsageError) return value;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        return UsageError.make({ message: `editor --port needs a port number, received ${value}` });
      }
      port = parsed;
      index += 1;
      continue;
    }
    return UsageError.make({ message: `Unknown editor argument ${arg}` });
  }

  const refused = loopbackOnly(host, expose);
  if (refused !== null) return refused;
  return { _tag: "editor", logFile, host, port, expose };
};

/** Parse the argument vector. A usage error is a value, never a throw. */
export const parseArgs = (argv: readonly string[]): Command | UsageError => {
  const [command, ...args] = argv;

  if (command === "version") {
    return args.length === 0
      ? { _tag: "version" }
      : UsageError.make({ message: `version takes no arguments, received ${args[0]}` });
  }

  if (command === "editor") return editorArgs(args);

  if (command === "export") {
    const file = args[0];
    const destination = args[1];
    if (file === undefined || file === "") {
      return UsageError.make({ message: "export needs a file argument" });
    }
    if (destination === undefined || destination === "") {
      return UsageError.make({ message: "export needs a destination argument" });
    }
    return { _tag: "export", file, destination };
  }

  if (command === "preview" || command === "dev") return pageArgs(command, args);

  if (command !== "render") {
    return UsageError.make({
      message: `Unknown command ${command ?? "(none)"}; expected render, preview, dev, export, editor, or version`,
    });
  }

  const file = args[0];
  if (file === undefined || file === "") {
    return UsageError.make({ message: "render needs a file argument" });
  }
  // A flag cannot change what `render` prints, so accepting one would let a
  // caller believe it had chosen a page.
  if (args.length > 1) {
    return UsageError.make({ message: `render takes one file argument, received ${args[1]} too` });
  }

  return { _tag: "render", file };
};

/**
 * `preview <file> [--arm react|effect]`. The arm is the page the server opens:
 * today's entry, or the ported one behind its gate. `dev` takes the same flag
 * for the fixed dev port the Vite proxy reaches, and `--port` because the test
 * harness spawns one server per spec and needs its own address.
 */
const pageArgs = (command: "preview" | "dev", args: readonly string[]): Command | UsageError => {
  let file: string | null = null;
  let arm: PageArm = "react";
  let port = DEV_PORT;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";

    if (arg === "--port") {
      if (command !== "dev") {
        return UsageError.make({ message: `${command} does not take --port; it binds a free one` });
      }
      const value = valueAfter(args, index, "--port");
      if (value instanceof UsageError) return value;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        return UsageError.make({ message: `dev --port needs a port number, received ${value}` });
      }
      port = parsed;
      index += 1;
      continue;
    }

    if (arg === "--arm") {
      const value = args[index + 1];
      if (value === undefined || !isPageArm(value)) {
        return UsageError.make({
          message: `${command} --arm takes ${PAGE_ARMS.join(" or ")}, received ${value ?? "(nothing)"}`,
        });
      }
      arm = value;
      index += 1;
      continue;
    }

    if (arg.startsWith("--")) {
      return UsageError.make({ message: `${command} does not take ${arg}` });
    }

    if (file !== null) {
      return UsageError.make({
        message: `${command} takes one file argument, received ${arg} too`,
      });
    }

    file = arg;
  }

  if (file === null || file === "") {
    return UsageError.make({ message: `${command} needs a file argument` });
  }

  return command === "dev" ? { _tag: "dev", file, arm, port } : { _tag: "preview", file, arm };
};
