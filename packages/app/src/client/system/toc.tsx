import type { FocusEvent, KeyboardEvent } from "react";
import { useRef, useState } from "react";

import { ListIcon } from "./icons";

/** One row the rail can show; the app derives it from the document headings. */
export type TocEntry = {
  readonly id: string;
  readonly text: string;
  readonly level: number;
};

export type TableOfContentsProps = {
  readonly entries: readonly TocEntry[];
  /** The section at the reading line; `aria-current="location"` marks it. */
  readonly activeId: string | null;
  readonly onNavigate: (id: string) => void;
};

/**
 * The outline rail. It sits fixed in the leading gutter with its labels always
 * visible, expanded at rest, and one 44px row per heading. A link is a real
 * anchor: without JavaScript it still jumps.
 *
 * The rail is one tab stop, not one per heading. A roving tabindex keeps the
 * reading line in the tab order, or the last row focused while the rail holds
 * focus, and the arrows move inside it. Twelve headings cost one Tab.
 */
export const TableOfContents = ({ entries, activeId, onNavigate }: TableOfContentsProps) => {
  const rows = useRef<Array<HTMLAnchorElement | null>>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  // One section is not an outline; the rail stays out of the way.
  if (entries.length < 2) return null;

  const tabStop = focusedId ?? activeId ?? entries[0]?.id ?? null;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const last = entries.length - 1;
    const from = Math.max(
      0,
      entries.findIndex((entry) => entry.id === focusedId),
    );
    const to =
      event.key === "ArrowDown"
        ? Math.min(from + 1, last)
        : event.key === "ArrowUp"
          ? Math.max(from - 1, 0)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (to === null) return;
    event.preventDefault();
    rows.current[to]?.focus();
  };

  const onBlur = (event: FocusEvent<HTMLElement>): void => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    // Leaving the rail hands the tab stop back to the reading line.
    setFocusedId(null);
  };

  return (
    <nav className="mdv-toc" aria-label="On this page" onKeyDown={onKeyDown} onBlur={onBlur}>
      <span className="mdv-toc__eyebrow" aria-hidden="true">
        <ListIcon />
        <span className="mdv-toc__title">On this page</span>
      </span>
      <ol className="mdv-toc__list">
        {entries.map((entry, index) => (
          <li key={entry.id}>
            <a
              ref={(node) => {
                rows.current[index] = node;
              }}
              className="mdv-toc__link"
              href={`#${entry.id}`}
              aria-label={entry.text}
              aria-current={entry.id === activeId ? "location" : undefined}
              data-level={entry.level}
              tabIndex={entry.id === tabStop ? 0 : -1}
              onFocus={() => {
                setFocusedId(entry.id);
              }}
              onClick={(event) => {
                event.preventDefault();
                onNavigate(entry.id);
              }}
            >
              <span className="mdv-toc__tick" aria-hidden="true" />
              <span className="mdv-toc__label" aria-hidden="true">
                {entry.text}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
};
