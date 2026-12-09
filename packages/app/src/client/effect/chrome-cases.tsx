import { renderToStaticMarkup } from "react-dom/server";

import type { ExportStage } from "@mdv/core/protocol";

import type { DiagnosticsView } from "../diagnostics.ts";
import type { Display } from "../display.ts";
import type { ExportFormat } from "../store.ts";
import { ExportSheet } from "../export-sheet.tsx";
import { InspectorPanel } from "../inspector.tsx";
import type { PageThemeScheme } from "../page-theme.ts";
import { SCALE_GLYPHS, SCALE_LABELS, WIDTH_GLYPHS, WIDTH_LABELS } from "../presets.ts";
import { Inspector, IssuesCard } from "../system/chrome.tsx";
import { Dropdown, Group, Segmented } from "../system/controls.tsx";
import { TableOfContents, type TocEntry } from "../system/toc.tsx";
import { WidthGlyph } from "../system/icons.tsx";
import { DocumentToolbar } from "../toolbar.tsx";
import type { Presets } from "../view-presets.ts";
import { SCALE_PRESETS, WIDTH_PRESETS } from "../view-presets.ts";

const noop = () => undefined;

export type ToolbarCase = {
  readonly mode: PageThemeScheme;
  readonly lineNumbers: boolean;
  readonly inspectorOpen: boolean;
  readonly issues: number;
  readonly issuesOpen: boolean;
  /** True while the session reports a destination; the sheet follows it. */
  readonly canExport: boolean;
  readonly exportOpen: boolean;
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
      {...(testCase.canExport
        ? { exportAction: { expanded: testCase.exportOpen, onOpen: noop } }
        : {})}
      onToggleMode={noop}
      onToggleLineNumbers={noop}
      onToggleInspector={noop}
    />,
  );

/** The React arm's own Reading group: the two preset axes, as it draws them. */
export const readingMarkup = (presets: Presets): string =>
  renderToStaticMarkup(
    <Group title="Reading">
      <Segmented
        label="Reading width"
        value={presets.width}
        dataAttributes={{ "data-preset-axis": "width" }}
        options={WIDTH_PRESETS.map((preset) => ({
          value: preset,
          label: WIDTH_LABELS[preset],
          content: <WidthGlyph lines={WIDTH_GLYPHS[preset]} />,
        }))}
        onChange={noop}
      />
      <Segmented
        label="Font scale"
        value={presets.scale}
        dataAttributes={{ "data-preset-axis": "scale" }}
        options={SCALE_PRESETS.map((preset) => ({
          value: preset,
          label: SCALE_LABELS[preset],
          content: (
            <span className={`preview-scale-glyph preview-scale-glyph--${preset}`}>
              {SCALE_GLYPHS[preset]}
            </span>
          ),
        }))}
        onChange={noop}
      />
    </Group>,
  );

/** The React arm's own panel shell, with no groups: the frame alone. */
export const panelShellMarkup = (open: boolean): string =>
  renderToStaticMarkup(
    <Inspector open={open} onClose={noop}>
      {null}
    </Inspector>,
  );

/** The React arm's own Dropdown, as its closed trigger and listbox. */
export const dropdownMarkup = (testCase: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly data: Readonly<Record<string, string>>;
}): string =>
  renderToStaticMarkup(
    <Dropdown
      label={testCase.label}
      value={testCase.value}
      options={testCase.options}
      dataAttributes={testCase.data}
      onChange={noop}
    />,
  );

/** The React arm's own issues card, over the reasons the port derives. */
export const issuesCardMarkup = (view: DiagnosticsView): string =>
  renderToStaticMarkup(<IssuesCard open onDismiss={noop} view={view} />);

/** The React arm's whole inspector, both groups, as the page draws it closed. */
export const inspectorPanelMarkup = (testCase: {
  readonly mode: PageThemeScheme;
  readonly pageTheme: string;
  readonly display: Display;
  readonly presets: Presets;
}): string =>
  renderToStaticMarkup(
    <Inspector open onClose={noop}>
      <InspectorPanel
        mode={testCase.mode}
        pageTheme={testCase.pageTheme}
        display={testCase.display}
        presets={testCase.presets}
        onPageThemeChange={noop}
        onThemeChange={noop}
        onPresetChange={noop}
      />
    </Inspector>,
  );

/** The React arm's own outline rail, with the rows and reading line given. */
export const railMarkup = (testCase: {
  readonly entries: readonly TocEntry[];
  readonly activeId: string | null;
}): string =>
  renderToStaticMarkup(
    <TableOfContents entries={testCase.entries} activeId={testCase.activeId} onNavigate={noop} />,
  );

/**
 * The React arm's own export sheet, inside a wrapper so the scrim and the
 * section compare in one tree: the sheet renders both, and a comparison of the
 * section alone would never see that the open sheet has a scrim and the closed
 * one does not.
 */
export const exportSheetMarkup = (testCase: {
  readonly open: boolean;
  readonly format: ExportFormat;
  readonly fileName: string | null;
  readonly pending?: boolean;
  readonly cancelling?: boolean;
  readonly progress?: { readonly stage: ExportStage; readonly fraction: number } | null;
}): string =>
  renderToStaticMarkup(
    <div>
      <ExportSheet
        open={testCase.open}
        format={testCase.format}
        fileName={testCase.fileName}
        pending={testCase.pending ?? false}
        cancelling={testCase.cancelling ?? false}
        progress={testCase.progress ?? null}
        onFormatChange={noop}
        onDone={noop}
        onDismiss={noop}
      />
    </div>,
  );
