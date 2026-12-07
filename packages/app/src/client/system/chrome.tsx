import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { useEffect, useId, useRef, useState } from "react";

import { reasonPhrase, type DiagnosticReason } from "@mdv/core/protocol";

import type { DiagnosticsView } from "../diagnostics.ts";
import type { BannerTone } from "../banner-tone.ts";
import { cx } from "./cx";
import { CloseIcon } from "./icons";
import { Button, IconButton } from "./controls";

export type ToolbarProps = {
  /** The session's name for the document; the page's only h1. */
  readonly title: string | null;
  /** The file name line, when the session shows it. */
  readonly fileName: string | null;
  /** The polite live region; `controls.ts` writes to this node. */
  readonly statusRef?: RefObject<HTMLParagraphElement | null> | undefined;
  /** Trailing-edge actions: the quick toggles and the inspector toggle. */
  readonly actions: ReactNode;
  /** The surface's one primary, shown only when the shell has something to open. */
  readonly exportAction?: { readonly expanded: boolean; readonly onOpen: () => void } | undefined;
  /** True while a modal sheet owns the page, so the bar leaves the tab order. */
  readonly inactive?: boolean | undefined;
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
  exportAction,
  inactive = false,
}: ToolbarProps) => (
  <header className="mdv-toolbar" role="banner" inert={inactive ? true : undefined}>
    <SkipLink />
    <div className="mdv-toolbar__group mdv-toolbar__identity">
      {title === null ? null : <h1 className="preview-title">{title}</h1>}
      {fileName === null ? null : <span className="preview-file-name">{fileName}</span>}
    </div>
    <div className="mdv-toolbar__group mdv-toolbar__actions">
      {actions}
      {exportAction === undefined ? null : (
        <Button
          variant="primary"
          aria-haspopup="dialog"
          aria-expanded={exportAction.expanded}
          aria-controls="preview-export"
          data-export-toggle="true"
          onClick={exportAction.onOpen}
        >
          Export
        </Button>
      )}
    </div>
    <p className="preview-status" aria-live="polite" ref={statusRef} />
  </header>
);

export type InspectorProps = {
  readonly id?: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly title?: string;
  /** The trigger focus returns to when the card closes with focus inside it. */
  readonly returnFocusTo?: string;
  /** The trigger an outside press or a focus-out treats as part of the card. */
  readonly toggleSelector?: string;
};

/** The trigger a dismissed panel returns focus to. */
const INSPECTOR_TOGGLE = "[data-inspector-toggle]";

/** The tab stops a modal sheet contains, in document order. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type SheetProps = {
  readonly id: string;
  readonly title: string;
  readonly open: boolean;
  /** Escape, Close and the scrim all land here; none of them closes outright. */
  readonly onDismiss: () => void;
  /** The selector focus returns to when the sheet closes. */
  readonly returnFocusTo: string;
  /** False when no page sits behind the sheet, as in the specimen's frames. */
  readonly scrim?: boolean;
  readonly className?: string;
  readonly headClassName?: string;
  readonly headingClassName?: string;
  readonly closeClassName?: string;
  readonly children: ReactNode;
};

/**
 * One modal sheet: title, Close, scrim, the tab order wrapped at both edges,
 * focus moved in on open and returned to its trigger on close, and the node
 * kept mounted while closed so a trigger's `aria-controls` always resolves.
 */
export const Sheet = ({
  id,
  title,
  open,
  onDismiss,
  returnFocusTo,
  scrim = true,
  className,
  headClassName = "mdv-inspector__head",
  headingClassName = "mdv-inspector__title",
  closeClassName = "mdv-inspector__close",
  children,
}: SheetProps) => {
  const headingId = useId();
  const first = useRef(true);
  const wasOpen = useRef(open);
  const sheet = useRef<HTMLElement>(null);

  // Move focus into the sheet on open and back to its trigger on close. A sheet
  // that mounts open (a reload mid-task) takes focus too.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      wasOpen.current = open;
      if (open) document.querySelector<HTMLElement>(`#${id} [data-sheet-close]`)?.focus();
      return;
    }
    if (open) {
      document.querySelector<HTMLElement>(`#${id} [data-sheet-close]`)?.focus();
    } else if (wasOpen.current) {
      document.querySelector<HTMLElement>(returnFocusTo)?.focus();
    }
    wasOpen.current = open;
  }, [id, open, returnFocusTo]);

  // Escape is the sheet's own key: it never closes outright, it asks.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("select, input, textarea") !== null) {
        return;
      }
      onDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onDismiss]);

  // A modal sheet contains the tab order: Tab from the last stop returns to the
  // first, and Shift+Tab from the first returns to the last.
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

  return (
    <>
      {open && scrim ? (
        <button
          type="button"
          className="mdv-scrim"
          aria-label={`Close ${title}`}
          tabIndex={-1}
          onClick={onDismiss}
        />
      ) : null}
      <section
        id={id}
        ref={sheet}
        className={cx("mdv-sheet", className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        data-state={open ? "open" : "closed"}
        hidden={!open}
        onKeyDown={onSheetKeyDown}
      >
        <div className={headClassName}>
          <h2 className={headingClassName} id={headingId}>
            {title}
          </h2>
          <IconButton
            label="Close"
            className={cx(closeClassName, "mdv-sheet__close")}
            data-sheet-close="true"
            onClick={onDismiss}
          >
            <CloseIcon />
          </IconButton>
        </div>
        {children}
      </section>
    </>
  );
};

/**
 * The trailing edge as a floating card. It sits above the document, so opening
 * it moves nothing behind it: not the frame, not the rail, not a line of
 * prose. It is not modal — the page stays readable and scrollable — so a
 * pointer outside, focus leaving, Escape, and Close all dismiss it, and focus
 * returns to the toggle it came from. The node stays mounted while closed, so
 * the toolbar's `aria-controls` always resolves.
 */
export const Inspector = ({
  id = "preview-panel",
  open,
  onClose,
  children,
  title = "Settings",
  returnFocusTo = INSPECTOR_TOGGLE,
  toggleSelector = INSPECTOR_TOGGLE,
}: InspectorProps) => {
  const headingId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);

  // Focus enters on open, including a reload that starts open, and returns to
  // the toggle only when the panel still held it: an outside click has already
  // put focus where the user wanted it.
  useEffect(() => {
    if (open) {
      document.querySelector<HTMLElement>(`#${id} [data-inspector-close]`)?.focus();
    } else if (wasOpen.current && panel.current?.contains(document.activeElement) === true) {
      document.querySelector<HTMLElement>(returnFocusTo)?.focus();
    }
    wasOpen.current = open;
  }, [open, id, returnFocusTo]);

  // Escape closes; a key inside a field keeps its own meaning.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("select, input, textarea") !== null) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // A pointer outside and focus leaving both dismiss it, so the card never sits
  // open while the user works somewhere else.
  useEffect(() => {
    if (!open) return undefined;
    const node = panel.current;
    const onPointerDown = (event: globalThis.PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node) || node?.contains(target) === true) return;
      if (target instanceof Element && target.closest(toggleSelector) !== null) return;
      onClose();
    };
    const onFocusOut = (event: globalThis.FocusEvent): void => {
      const next = event.relatedTarget;
      if (next === null) return;
      if (next instanceof Node && node?.contains(next) === true) return;
      if (next instanceof Element && next.closest(toggleSelector) !== null) return;
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    node?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      node?.removeEventListener("focusout", onFocusOut);
    };
  }, [open, onClose, toggleSelector]);

  return (
    <div
      id={id}
      ref={panel}
      className="mdv-inspector"
      role="dialog"
      aria-labelledby={headingId}
      data-state={open ? "open" : "closed"}
      hidden={!open}
    >
      <div className="mdv-inspector__head">
        <h2 className="mdv-inspector__title" id={headingId}>
          {title}
        </h2>
        <IconButton
          label="Close"
          className="mdv-inspector__close"
          data-inspector-close="true"
          onClick={onClose}
        >
          <CloseIcon />
        </IconButton>
      </div>
      {children}
    </div>
  );
};

/** The reading surface takes focus when the trigger that vanished cannot. */
export const focusReadingSurface = (): void => {
  document.querySelector<HTMLElement>(".preview-body")?.focus();
};

export type IssuesCardProps = {
  readonly open: boolean;
  readonly onDismiss: () => void;
  readonly view: DiagnosticsView;
};

/**
 * A second non-modal Inspector under its own title. The causes come first, then
 * one line per reason with its count, then the `full` detail lines.
 */
export const IssuesCard = ({ open, onDismiss, view }: IssuesCardProps) => (
  <Inspector
    id="preview-issues"
    title="Issues"
    open={open}
    onClose={onDismiss}
    returnFocusTo="[data-issues-toggle]"
    toggleSelector="[data-issues-toggle]"
  >
    {view.documentLines.map((line) => (
      <p key={`document:${line.reason}`} className="mdv-issues__line">
        {reasonPhrase(line.reason, line.known)}.
      </p>
    ))}
    {view.lines.map((line) => (
      <p key={`reason:${line.reason}`} className="mdv-issues__line">
        {reasonPhrase(line.reason)} ({line.count})
      </p>
    ))}
    {view.identityLines.map((line) => (
      <p key={`identity:${line.raw}:${line.kind}:${line.reason}`} className="mdv-issues__line">
        {line.raw} ({line.kind}): {reasonPhrase(line.reason)}.
      </p>
    ))}
  </Inspector>
);

/**
 * One hover explanation for an unexpanded mention. The surface is decorative:
 * `aria-hidden`, no role, no id, no tab stop. The issues card is the accessible
 * path. Escape dismisses it and leaving the anchor clears the dismissal.
 */
export const ReasonTooltip = ({
  reason,
  children,
}: {
  readonly reason: DiagnosticReason;
  readonly children: ReactNode;
}) => {
  const [shown, setShown] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!shown) return undefined;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      setShown(false);
      setDismissed(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shown]);

  return (
    <span
      className="mdv-tooltip-anchor"
      onPointerEnter={() => {
        if (!dismissed) setShown(true);
      }}
      onPointerLeave={() => {
        setShown(false);
        setDismissed(false);
      }}
    >
      {children}
      <span aria-hidden="true" className="mdv-tooltip" data-shown={shown ? "true" : undefined}>
        Not expanded: {reasonPhrase(reason)}.
      </span>
    </span>
  );
};

// The tone list lives beside this file, React-free, so the store and the
// ported arm read it without importing chrome.
export type { BannerTone } from "../banner-tone.ts";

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
