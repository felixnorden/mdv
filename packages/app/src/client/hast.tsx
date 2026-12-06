import { createElement, type ReactNode } from "react";

import {
  type HastElement as HastElementShape,
  type HastNode as HastNodeShape,
} from "./hast-tree.ts";
import {
  VOID_ELEMENTS,
  renderedTag,
  toReactProperties,
  withMappedReferences,
} from "./hast-props.ts";

// The React-free half lives beside this file. The types keep their names so the
// component and the type still merge, and existing callers are unchanged.
export type HastNode = HastNodeShape;
export type HastElement = HastElementShape;
export { readTree } from "./hast-tree.ts";
export type { HastChildren, HastText } from "./hast-tree.ts";
// The mapping rules are shared with the ported arm, which imports them from the
// React-free module; they are re-exported here so existing callers are unchanged.
export {
  MARKDOWN_EXTENSIONS,
  isMarkdownRoute,
  mapReference,
  renderedTag,
  toReactProperties,
  withMappedReferences,
} from "./hast-props.ts";

export type HastDecoration = (node: HastElement, element: ReactNode) => ReactNode;

export const HastNode = ({
  node,
  decorate,
}: {
  readonly node: HastNode;
  readonly decorate?: HastDecoration | undefined;
}): ReactNode => {
  if (node.type === "text") return node.value;

  const element = createElement(
    renderedTag(node.tagName),
    toReactProperties(withMappedReferences(node.tagName, node.properties ?? {})),
    VOID_ELEMENTS.has(node.tagName)
      ? undefined
      : (node.children ?? []).map((child, index) => (
          <HastNode key={index} node={child} decorate={decorate} />
        )),
  );
  return decorate === undefined ? element : decorate(node, element);
};
