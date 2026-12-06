/**
 * The React arm's own output for a hast node, as markup. A test fixture only:
 * the ported sources never import this file.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { HastNode } from "../hast-tree.ts";
import { HastNode as ReactHastNode } from "../hast.tsx";
import { ReasonTooltip } from "../system/chrome.tsx";
import type { DiagnosticReason } from "@mdv/core/protocol";

export const reactMarkup = (node: HastNode): string =>
  renderToStaticMarkup(createElement(ReactHastNode, { node }));

export const tooltipMarkup = (reason: DiagnosticReason, occurrence: string): string =>
  renderToStaticMarkup(
    createElement(ReasonTooltip, {
      reason,
      children: createElement("span", null, occurrence),
    }),
  );
