/**
 * The React arm's own output for a hast node, as markup — recorded once, while
 * the React arm still existed, into `mapper-golden.json`. A test fixture only:
 * the page never imports this file.
 *
 * A miss means a case was added after the arm was deleted; its markup then has
 * to be written by hand, because the oracle that produced this table is gone.
 */
import { readFileSync } from "node:fs";

import type { HastNode } from "../hast-tree.ts";
import type { DiagnosticReason } from "@mdv/core/protocol";

const table = JSON.parse(
  readFileSync(new URL("./mapper-golden.json", import.meta.url), "utf8"),
) as Readonly<Record<string, string>>;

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
