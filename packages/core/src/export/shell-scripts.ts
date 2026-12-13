import { sentenceFor } from "../diagram/failures.ts";
import { jsonTextOf } from "../json-text.ts";

/**
 * The draw driver. It runs after the family bundles and before readiness, finds
 * every reserved region, and replaces the pending skeleton with the family's
 * sanitized markup. A family that is absent, or a draw that throws, fails the
 * whole document and names the family; the source line stays visible with the
 * one fallback sentence. A reader without scripting keeps the source and the
 * line the markup already carries.
 */
export const drawScript = (input: { readonly families: readonly string[] }): string => {
  const families = jsonTextOf(input.families) ?? "[]";
  const sentence = jsonTextOf(sentenceFor("uncovered")) ?? '""';
  return `(() => {
  const STATUS = "data-mdv-export-status";
  const FAILURE = "data-mdv-export-failure";
  const root = document.documentElement;
  if (root.getAttribute(STATUS) !== "pending") return;
  const families = ${families};
  const sentence = ${sentence};

  const fail = (region, family) => {
    region.setAttribute("data-mdv-diagram-state", "failed");
    region.setAttribute(FAILURE, family === null ? "unknown" : family);
    const source = region.querySelector("pre");
    if (source !== null) source.hidden = false;
    if (region.querySelector("[data-mdv-diagram-error]") === null) {
      const line = document.createElement("p");
      line.setAttribute("data-mdv-diagram-error", "true");
      line.textContent = sentence;
      region.append(line);
    }
    root.setAttribute(STATUS, "failed");
  };

  const draw = window.__mdvDraw || {};
  let index = 0;
  for (const skeleton of Array.from(
    document.querySelectorAll("[data-mdv-diagram-state='pending']"),
  )) {
    const region = skeleton.closest("[data-mdv-diagram]");
    if (region === null) continue;
    const family = region.getAttribute("data-mdv-diagram");
    const syntax = region.getAttribute("data-mdv-diagram-syntax") || family;
    const source = region.querySelector("pre");
    const fn = family === null ? undefined : draw[family];
    if (typeof fn !== "function" || source === null) {
      fail(region, family);
      return;
    }
    try {
      const markup = fn(source.textContent || "", "mdv-export-" + index, syntax);
      const template = document.createElement("template");
      template.innerHTML = markup;
      const node = template.content.firstElementChild;
      if (node === null) {
        fail(region, family);
        return;
      }
      node.setAttribute("data-mdv-diagram-rendered", "true");
      skeleton.replaceWith(node);
      source.hidden = true;
      region.setAttribute("data-mdv-diagram-state", "drawn");
      index += 1;
    } catch {
      fail(region, family);
      return;
    }
  }
})();
`;
};
