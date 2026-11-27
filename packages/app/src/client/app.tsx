import type { CSSProperties, RefObject } from "react";
import { useMemo } from "react";

import type { Display, ThemeSlot } from "./display.ts";
import type { InspectorState } from "./inspector-state.ts";
import type { PageThemeScheme } from "./page-theme.ts";
import { fileNameLineOf, headingOf, layoutStyleOf } from "./session.ts";
import type { PreviewState } from "./store.ts";
import type { PresetAxis, Presets } from "./view-presets.ts";

import { BlockList } from "./blocks.tsx";
import { InspectorPanel } from "./inspector.tsx";
import { outlineOf, scrollToHeading, useOutlineActive } from "./outline.ts";
import { Banner, Inspector } from "./system/chrome";
import { TableOfContents } from "./system/toc";
import { DocumentToolbar } from "./toolbar.tsx";

export type AppProps = {
  readonly state: PreviewState;
  readonly display: Display;
  readonly mode: PageThemeScheme;
  readonly pageTheme: string;
  readonly presets: Presets;
  readonly inspector: InspectorState;
  /** True under 64rem, where the inspector is a modal sheet. */
  readonly modal?: boolean;
  readonly onToggleInspector: () => void;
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
};

const RESTART_HINT_ATTEMPTS = 6;

export const App = ({
  state,
  display,
  mode,
  pageTheme,
  presets,
  inspector,
  modal = false,
  onToggleInspector,
  onToggleMode,
  onPageThemeChange,
  onThemeChange,
  onToggleLineNumbers,
  onPresetChange,
  containerRef,
  statusRef,
  reconnecting,
}: AppProps) => {
  // The session names the page; the document's own title is the fallback.
  const heading = headingOf(state.session, state.title, state.fileName);
  const fileLine = fileNameLineOf(state.session, state.title, state.fileName);
  const open = inspector === "open";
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
      data-inspector={inspector}
      // The rail's gutter is reserved only when the rail itself renders.
      data-outline={outline.length >= 2 ? "on" : undefined}
    >
      <DocumentToolbar
        heading={heading}
        fileName={fileLine}
        statusRef={statusRef}
        mode={mode}
        lineNumbers={display.lineNumbers}
        inspectorOpen={open}
        inactive={open && modal}
        onToggleMode={onToggleMode}
        onToggleLineNumbers={onToggleLineNumbers}
        onToggleInspector={onToggleInspector}
      />

      <Inspector open={open} modal={modal} onClose={onToggleInspector}>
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
        inert={open && modal ? true : undefined}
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
            <Banner tone="error">
              {state.banner.stage}: {state.banner.message}
            </Banner>
          )}

          <article
            id="preview-document"
            className="preview-body"
            tabIndex={-1}
            data-line-numbers={display.lineNumbers ? "on" : undefined}
          >
            <BlockList order={state.order} blocks={state.blocks} />
          </article>
        </div>
      </main>
    </div>
  );
};
