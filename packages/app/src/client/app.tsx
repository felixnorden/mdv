import type { CSSProperties, RefObject } from "react";

import type { Display, ThemeSlot } from "./display.ts";
import type { PageThemeScheme } from "./page-theme.ts";
import { fileNameLineOf, headingOf, layoutStyleOf } from "./session.ts";
import type { SidebarState } from "./sidebar-state.ts";
import type { PreviewState } from "./store.ts";
import type { PresetAxis, Presets } from "./view-presets.ts";

import { BlockList } from "./blocks.tsx";
import { Header } from "./header.tsx";
import { Sidebar } from "./sidebar.tsx";

export type AppProps = {
  readonly state: PreviewState;
  readonly display: Display;
  readonly mode: PageThemeScheme;
  readonly pageTheme: string;
  readonly presets: Presets;
  readonly sidebar: SidebarState;
  /** True once the user has toggled the panel; gates the morph animation. */
  readonly animated?: boolean;
  readonly onToggleSidebar: () => void;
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
  sidebar,
  animated = false,
  onToggleSidebar,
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

  return (
    <div
      className="preview-shell"
      // React's CSSProperties omits the custom properties this shell sets.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      style={layoutStyleOf(state.session) as CSSProperties | undefined}
      data-sidebar={sidebar}
      data-animated={animated}
    >
      <Header heading={heading} fileName={fileLine} statusRef={statusRef} />

      <button
        type="button"
        className="preview-backdrop"
        aria-hidden="true"
        tabIndex={-1}
        onClick={onToggleSidebar}
      />

      <Sidebar
        state={sidebar}
        mode={mode}
        pageTheme={pageTheme}
        display={display}
        presets={presets}
        onToggleSidebar={onToggleSidebar}
        onToggleMode={onToggleMode}
        onPageThemeChange={onPageThemeChange}
        onThemeChange={onThemeChange}
        onToggleLineNumbers={onToggleLineNumbers}
        onPresetChange={onPresetChange}
      />

      <main className="preview-main" ref={containerRef}>
        {/* The store banner is rendered exactly as it is today and wins: a version
            mismatch is the one close where retrying cannot help. */}
        {state.banner === null && reconnecting != null ? (
          <div role="alert" className="preview-banner">
            {reconnecting.attempts >= RESTART_HINT_ATTEMPTS
              ? "Reconnecting to the preview… Restart with :MarkdownPreview"
              : "Reconnecting to the preview…"}
          </div>
        ) : null}
        {state.banner === null ? null : (
          <div role="alert" className="preview-banner">
            {state.banner.stage}: {state.banner.message}
          </div>
        )}

        <article
          className="preview-body"
          data-line-numbers={display.lineNumbers ? "on" : undefined}
        >
          <BlockList order={state.order} blocks={state.blocks} />
        </article>
      </main>
    </div>
  );
};
