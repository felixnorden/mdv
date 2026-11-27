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
 * The outline rail. It sits outside the reading flow at the leading edge and
 * shows its labels on hover or focus, so the document keeps the whole column.
 * A link is a real anchor: without JavaScript it still jumps.
 */
export const TableOfContents = ({ entries, activeId, onNavigate }: TableOfContentsProps) => {
  // One section is not an outline; the rail stays out of the way.
  if (entries.length < 2) return null;

  return (
    <nav className="mdv-toc" aria-label="On this page">
      <span className="mdv-toc__eyebrow" aria-hidden="true">
        <ListIcon />
        <span className="mdv-toc__title">On this page</span>
      </span>
      <ol className="mdv-toc__list">
        {entries.map((entry) => (
          <li key={entry.id}>
            <a
              className="mdv-toc__link"
              href={`#${entry.id}`}
              aria-label={entry.text}
              aria-current={entry.id === activeId ? "location" : undefined}
              data-level={entry.level}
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
