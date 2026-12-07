import { renderToStaticMarkup } from "react-dom/server";

import type { PageThemeScheme } from "../page-theme.ts";
import { DocumentToolbar } from "../toolbar.tsx";

const noop = () => undefined;

export type ToolbarCase = {
  readonly mode: PageThemeScheme;
  readonly lineNumbers: boolean;
  readonly inspectorOpen: boolean;
  readonly issues: number;
  readonly issuesOpen: boolean;
};

/** The React arm's own toolbar, with the state the ported case carries. */
export const toolbarMarkup = (testCase: ToolbarCase): string =>
  renderToStaticMarkup(
    <DocumentToolbar
      heading="Reading"
      fileName="notes.md"
      mode={testCase.mode}
      lineNumbers={testCase.lineNumbers}
      inspectorOpen={testCase.inspectorOpen}
      issues={{ count: testCase.issues, open: testCase.issuesOpen, onToggle: noop }}
      onToggleMode={noop}
      onToggleLineNumbers={noop}
      onToggleInspector={noop}
    />,
  );
