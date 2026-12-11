/**
 * The React-free half of the HAST mapper: the node types and the one runtime
 * guard for the `unknown` `hast` field. The ported arm imports this module, so
 * it must not pull React into its closure.
 */
import { Array as Arr } from "effect";

export type HastText = {
  readonly type: "text";
  readonly value: string;
};

export type HastElement = {
  readonly type: "element";
  readonly tagName: string;
  readonly properties?: Record<string, unknown>;
  readonly children?: readonly HastNode[];
};

export type HastNode = HastText | HastElement;
export type HastChildren = readonly HastNode[];

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isNode = (value: unknown): value is HastNode => {
  if (!isRecord(value)) return false;
  if (value.type === "text") return typeof value.value === "string";
  if (value.type !== "element") return false;
  if (typeof value.tagName !== "string") return false;
  if (value.children === undefined) return true;
  return Arr.isArray(value.children) && Arr.every(value.children, isNode);
};

/** The one runtime guard for the `unknown` `hast` field. */
export const readTree = (value: unknown): HastChildren | null =>
  Arr.isArray(value) && Arr.every(value, isNode) ? value : null;
