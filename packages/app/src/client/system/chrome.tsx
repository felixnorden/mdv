import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { useEffect, useId, useRef } from "react";

import { cx } from "./cx";
import { CloseIcon } from "./icons";
import { IconButton } from "./controls";

export type ToolbarProps = {
  /** The session's name for the document; the page's only h1. */
  readonly title: string | null;
  /** The file name line, when the session shows it. */
  readonly fileName: string | null;
  /** The polite live region; `controls.ts` writes to this node. */
  readonly statusRef?: RefObject<HTMLParagraphElement | null>;
  /** Trailing-edge actions: the quick toggles and the inspector toggle. */
  readonly actions: ReactNode;
  /** True while a modal sheet owns the page, so the bar leaves the tab order. */
  readonly inactive?: boolean;
};

/**
 * The top edge. Two groups: identity leading, actions trailing. HIG keeps the
 * leading edge for the title and the trailing edge for controls that stay
 * available at every width.
 */
export const Toolbar = ({
  title,
  fileName,
  statusRef,
  actions,
  inactive = false,
}: ToolbarProps) => (
  <header className="mdv-toolbar" role="banner" inert={inactive ? true : undefined}>
    <SkipLink />
    <div className="mdv-toolbar__group mdv-toolbar__identity">
      {title === null ? null : <h1 className="preview-title">{title}</h1>}
      {fileName === null ? null : <span className="preview-file-name">{fileName}</span>}
    </div>
    <div className="mdv-toolbar__group mdv-toolbar__actions">{actions}</div>
    <p className="preview-status" aria-live="polite" ref={statusRef} />
  </header>
);

export type InspectorProps = {
  readonly open: boolean;
  /** True under 64rem, where the panel becomes a modal sheet. */
  readonly modal: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly title?: string;
};

/** The tab stops a modal sheet contains, in document order. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The trailing edge. Docked, it is a grid column: the document keeps its
 * measure. Under 64rem it becomes a modal sheet with a scrim, so the document
 * is never both covered and interactive.
 */
export const Inspector = ({
  open,
  modal,
  onClose,
  children,
  title = "Settings",
}: InspectorProps) => {
  const headingId = useId();
  const first = useRef(true);
  const wasOpen = useRef(open);
  const sheet = useRef<HTMLElement>(null);

  // Move focus into the sheet on open and back to its toggle on close. A sheet
  // that mounts open (a stored choice, a reload under 64rem) takes focus too.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      wasOpen.current = open;
      if (modal && open) {
        document.querySelector<HTMLElement>(`#preview-panel .mdv-inspector__close`)?.focus();
      }
      return;
    }
    if (!modal) {
      wasOpen.current = open;
      return;
    }
    if (open) {
      document.querySelector<HTMLElement>(`#preview-panel .mdv-inspector__close`)?.focus();
    } else if (wasOpen.current) {
      document.querySelector<HTMLElement>("[data-inspector-toggle]")?.focus();
    }
    wasOpen.current = open;
  }, [modal, open]);

  const head = (
    <div className="mdv-inspector__head">
      <h2 className="mdv-inspector__title" id={headingId}>
        {title}
      </h2>
      <IconButton label="Close" className="mdv-inspector__close" onClick={onClose}>
        <CloseIcon />
      </IconButton>
    </div>
  );

  // A modal sheet contains the tab order: Tab from the last stop returns to the
  // first, and Shift+Tab from the first returns to the last. `main` and the
  // toolbar are inert, so nothing outside is reachable either.
  const onSheetKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== "Tab") return;
    const stops = [...(sheet.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    const firstStop = stops[0];
    const lastStop = stops[stops.length - 1];
    if (firstStop === undefined || lastStop === undefined) return;
    const active = document.activeElement;
    if (!event.shiftKey && active === lastStop) {
      event.preventDefault();
      firstStop.focus();
    } else if (event.shiftKey && active === firstStop) {
      event.preventDefault();
      lastStop.focus();
    }
  };

  if (modal) {
    // The panel stays mounted while closed, so the toolbar's aria-controls
    // always points at a real node; `hidden` keeps it out of the page.
    return (
      <>
        {open ? (
          <button
            type="button"
            className="mdv-scrim"
            aria-label={`Close ${title}`}
            tabIndex={-1}
            onClick={onClose}
          />
        ) : null}
        <section
          id="preview-panel"
          ref={sheet}
          className="mdv-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
          data-state={open ? "open" : "closed"}
          hidden={!open}
          onKeyDown={onSheetKeyDown}
        >
          {head}
          {children}
        </section>
      </>
    );
  }

  return (
    <aside
      id="preview-panel"
      className="mdv-inspector"
      aria-label={title}
      data-state={open ? "open" : "closed"}
      hidden={!open}
    >
      {head}
      {children}
    </aside>
  );
};

export type BannerTone = "warning" | "error" | "success";

/** One alert recipe. An error uses the error role; a reconnect uses warning. */
export const Banner = ({
  tone = "warning",
  children,
}: {
  readonly tone?: BannerTone;
  readonly children: ReactNode;
}) => (
  <div role="alert" className={cx("mdv-banner", tone !== "warning" && `mdv-banner--${tone}`)}>
    {children}
  </div>
);

/** The first tab stop: keyboard users can leave the chrome without tabbing it. */
export const SkipLink = () => (
  <a className="mdv-skip-link" href="#preview-document">
    Skip to document
  </a>
);
