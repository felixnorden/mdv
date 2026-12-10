/**
 * The React arm's own output for a hast node, as markup — recorded once, while
 * the React arm still existed, into `mapper-golden.json`. A test fixture only:
 * the page never imports this file.
 *
 * A miss means a case was added after the arm was deleted; its markup then has
 * to be written by hand, because the oracle that produced this table is gone.
 */
import { readFileSync } from "node:fs";
import { Result, Schema } from "effect";

import type { HastNode } from "./hast-tree.ts";
import type { DiagnosticReason } from "@mdv/core/protocol";

/** The recorded table, decoded rather than asserted: a bad file fails here. */
const decoded = Schema.decodeResult(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
)(readFileSync(new URL("./mapper-golden.json", import.meta.url), "utf8"));
if (Result.isFailure(decoded)) throw new Error("mapper-golden.json is not a string table");
const table: Readonly<Record<string, string>> = decoded.success;

const remembered = (key: string): string => {
  const found = table[key];
  if (found === undefined) {
    throw new Error(`mapper golden has no entry for ${key}; the React oracle is gone`);
  }
  return found;
};

export const reactMarkup = (node: HastNode): string => remembered(`node:${JSON.stringify(node)}`);

export const tooltipMarkup = (reason: DiagnosticReason, occurrence: string): string =>
  remembered(`tooltip:${reason}:${occurrence}`);
