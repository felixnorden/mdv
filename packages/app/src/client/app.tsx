import type { CSSProperties, RefObject } from "react";
import { useEffect, useMemo } from "react";

import type { Display, ThemeSlot } from "./display.ts";
import type { ChromeState } from "./inspector-state.ts";
import type { PageThemeScheme } from "./page-theme.ts";
import { fileNameLineOf, headingOf, layoutStyleOf } from "./session.ts";
import type { PreviewState, ExportFormat } from "./store.ts";
import type { PresetAxis, Presets } from "./view-presets.ts";

import { BlockList } from "./blocks.tsx";
import { diagnosticsView } from "./diagnostics.ts";
import { levelOf } from "./diagnostics-level.ts";
import { bannerSentence } from "./export-copy.ts";
import { ExportSheet } from "./export-sheet.tsx";
import { InspectorPanel } from "./inspector.tsx";
import { outlineOf, scrollToHeading, useOutlineActive } from "./outline.ts";
import { Banner, IssuesCard, Inspector, focusReadingSurface } from "./system/chrome";
import { TableOfContents } from "./system/toc";
import { DocumentToolbar } from "./toolbar.tsx";

export type AppProps = {
  readonly state: PreviewState;
  readonly display: Display;
  readonly mode: PageThemeScheme;
  readonly pageTheme: string;
  readonly presets: Presets;
  readonly chrome: ChromeState;
  readonly onToggleSettings: () => void;
  readonly onToggleIssues: () => void;
  readonly onCloseChrome: () => void;
  readonly onToggleMode: () => void;
  readonly onPageThemeChange: (name: string) => void;
  readonly onThemeChange: (slot: ThemeSlot, id: string) => void;
  readonly onToggleLineNumbers: () => void;
  readonly onPresetChange: (axis: PresetAxis, value: string) => void;
  /** The element the scroll anchor measures; the page owns the shell. */
  readonly containerRef?: RefObject<HTMLElement | null>;
  readonly statusRef?: RefObject<HTMLParagraphElement | null>;
  /** Set when the socket closes; a retry is always running behind it. */
  readonly reconnecting?: { readonly attempts: number } | null;
  /** The sheet's four intents; the page's socket edge supplies them. */
  readonly onExportOpen: () => void;
  readonly onExportFormatChange: (format: ExportFormat) => void;
  readonly onExportDone: () => void;
  readonly onExportDismiss: () => void;
};

const RESTART_HINT_ATTEMPTS = 6;

export const App = ({
  state,
  display,
  mode,
  pageTheme,
  presets,
  chrome,
  onToggleSettings,
  onToggleIssues,
  onCloseChrome,
  onToggleMode,
  onPageThemeChange,
  onThemeChange,
  onToggleLineNumbers,
  onPresetChange,
  containerRef,
  statusRef,
  reconnecting,
  onExportOpen,
  onExportFormatChange,
  onExportDone,
  onExportDismiss,
}: AppProps) => {
  // The session names the page; the document's own title is the fallback.
  const heading = headingOf(state.session, state.title, state.fileName);
  const fileLine = fileNameLineOf(state.session, state.title, state.fileName);
  // The export sheet is the one modal task: the cards yield to it, and the
  // toolbar and the document are inert while it owns the page.
  const exporting = state.export.sheet;
  const settingsOpen = chrome === "settings" && !exporting;
  const issuesOpen = chrome === "issues" && !exporting;
  const modalOwned = exporting;
  const level = levelOf(state.session);
  const issues = useMemo(
    () => diagnosticsView({ order: state.order, blocks: state.blocks, level }),
    [state.order, state.blocks, level],
  );

  // When the last reason clears, the action disappears and the card cannot stay.
  useEffect(() => {
    if (chrome === "issues" && issues.total === 0) {
      onCloseChrome();
      // The trigger is gone, so focus falls to the reading surface instead.
      focusReadingSurface();
    }
  }, [chrome, issues.total, onCloseChrome]);
  const outline = useMemo(() => outlineOf(state.order, state.blocks), [state.order, state.blocks]);
  const activeId = useOutlineActive(outline);
  // A rail click honours the session's scroll preference and reduced motion.
  const smooth = state.session?.smoothScroll ?? true;

  return (
    <div
      className="preview-shell"
      // React's CSSProperties omits the custom properties this shell sets.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      style={layoutStyleOf(state.session) as CSSProperties | undefined}
      data-inspector={settingsOpen ? "open" : "closed"}
      data-export={exporting ? "open" : undefined}
      // The rail's gutter is reserved only when the rail itself renders.
      data-outline={outline.length >= 2 ? "on" : undefined}
    >
      <DocumentToolbar
        heading={heading}
        fileName={fileLine}
        statusRef={statusRef}
        mode={mode}
        lineNumbers={display.lineNumbers}
        inspectorOpen={settingsOpen}
        issues={{ count: issues.total, open: issuesOpen, onToggle: onToggleIssues }}
        inactive={modalOwned}
        exportAction={
          state.session?.canExport === true
            ? { expanded: exporting, onOpen: onExportOpen }
            : undefined
        }
        onToggleMode={onToggleMode}
        onToggleLineNumbers={onToggleLineNumbers}
        onToggleInspector={onToggleSettings}
      />

      <Inspector open={settingsOpen} onClose={onCloseChrome}>
        <InspectorPanel
          mode={mode}
          pageTheme={pageTheme}
          display={display}
          presets={presets}
          onPageThemeChange={onPageThemeChange}
          onThemeChange={onThemeChange}
          onPresetChange={onPresetChange}
        />
      </Inspector>

      <IssuesCard open={issuesOpen} onDismiss={onCloseChrome} view={issues} />

      {/* Chrome, not content: the rail sits beside main, so the exported
          document and the reading surface compare equal. */}
      <TableOfContents
        entries={outline}
        activeId={activeId}
        onNavigate={(id) => {
          scrollToHeading(id, smooth);
        }}
      />

      <main
        id="preview-main"
        className="preview-main"
        ref={containerRef}
        inert={modalOwned ? true : undefined}
      >
        <div className="preview-document">
          {/* The store banner is rendered exactly as it is today and wins: a version
              mismatch is the one close where retrying cannot help. */}
          {state.banner === null && reconnecting != null ? (
            <Banner>
              {reconnecting.attempts >= RESTART_HINT_ATTEMPTS
                ? "Reconnecting to the preview… Restart with :MarkdownPreview"
                : "Reconnecting to the preview…"}
            </Banner>
          ) : null}
          {state.banner === null ? null : (
            <Banner tone={state.banner.tone}>{bannerSentence(state.banner)}</Banner>
          )}

          <article
            id="preview-document"
            className="preview-body"
            tabIndex={-1}
            data-line-numbers={display.lineNumbers ? "on" : undefined}
          >
            <BlockList order={state.order} blocks={state.blocks} level={level} />
          </article>
        </div>
      </main>

      <ExportSheet
        open={exporting}
        format={state.export.format}
        fileName={state.session?.fileName ?? state.fileName}
        pending={state.export.pending !== null}
        cancelling={state.export.cancelling}
        progress={state.export.progress}
        onFormatChange={onExportFormatChange}
        onDone={onExportDone}
        onDismiss={onExportDismiss}
      />
    </div>
  );
};
