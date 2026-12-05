import type { RefObject } from "react";

import type { PageThemeScheme } from "./page-theme.ts";
import { CountBadge, IconButton } from "./system/controls";
import { Toolbar } from "./system/chrome";
import { AlertIcon, HashIcon, MoonIcon, PanelIcon, SunIcon } from "./system/icons";

export type DocumentToolbarProps = {
  readonly heading: string | null;
  readonly fileName: string | null;
  readonly statusRef?: RefObject<HTMLParagraphElement | null>;
  readonly mode: PageThemeScheme;
  readonly lineNumbers: boolean;
  readonly inspectorOpen: boolean;
  /** The issues action appears only while something did not expand. */
  readonly issues: {
    readonly count: number;
    readonly open: boolean;
    readonly onToggle: () => void;
  };
  /** True while the export sheet is open: the bar is behind a modal. */
  readonly inactive?: boolean;
  /** The toolbar's one primary; absent unless the session reports `canExport`. */
  readonly exportAction?: { readonly expanded: boolean; readonly onOpen: () => void };
  readonly onToggleMode: () => void;
  readonly onToggleLineNumbers: () => void;
  readonly onToggleInspector: () => void;
};

/**
 * The toolbar's trailing edge: two quick toggles and the inspector button.
 * HIG keeps these available at every width, so they never live in the panel.
 */
export const DocumentToolbar = ({
  heading,
  fileName,
  statusRef,
  mode,
  lineNumbers,
  inspectorOpen,
  issues,
  inactive,
  exportAction,
  onToggleMode,
  onToggleLineNumbers,
  onToggleInspector,
}: DocumentToolbarProps) => (
  <Toolbar
    title={heading}
    fileName={fileName}
    statusRef={statusRef}
    inactive={inactive}
    exportAction={exportAction}
    actions={
      <>
        <IconButton
          label="Dark mode"
          title={mode === "dark" ? "Use light appearance" : "Use dark appearance"}
          pressed={mode === "dark"}
          onClick={onToggleMode}
        >
          {/* Both glyphs stay mounted, so the exchange can turn in place. */}
          <span className="mdv-mode-icon" data-mode-icon={mode === "dark" ? "moon" : "sun"}>
            <SunIcon data-mode-glyph="sun" />
            <MoonIcon data-mode-glyph="moon" />
          </span>
        </IconButton>
        <IconButton
          label="Line numbers"
          title="Line numbers"
          pressed={lineNumbers}
          onClick={onToggleLineNumbers}
        >
          <HashIcon />
        </IconButton>
        {issues.count === 0 ? null : (
          <IconButton
            label={`Issues, ${String(issues.count)}`}
            title="Issues"
            aria-controls="preview-issues"
            aria-expanded={issues.open}
            data-issues-toggle="true"
            onClick={issues.onToggle}
          >
            <AlertIcon />
            <CountBadge count={issues.count} />
          </IconButton>
        )}
        <IconButton
          label="Settings"
          title="Settings"
          aria-controls="preview-panel"
          aria-expanded={inspectorOpen}
          data-inspector-toggle="true"
          onClick={onToggleInspector}
        >
          <PanelIcon />
        </IconButton>
      </>
    }
  />
);
