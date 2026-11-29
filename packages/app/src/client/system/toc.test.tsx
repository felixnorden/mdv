import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TableOfContents, type TocEntry } from "./toc.tsx";

const ENTRIES: readonly TocEntry[] = [
  { id: "lists", text: "Lists", level: 2 },
  { id: "table", text: "Table", level: 2 },
  { id: "nested", text: "Nested rows", level: 3 },
];

const render = (
  entries: readonly TocEntry[] = ENTRIES,
  activeId: string | null = ENTRIES[0]?.id ?? null,
): string =>
  renderToStaticMarkup(
    <TableOfContents entries={entries} activeId={activeId} onNavigate={() => {}} />,
  );

describe("TableOfContents", () => {
  it("renders nothing for zero or one entry", () => {
    expect(render([])).toBe("");
    expect(render([ENTRIES[0] as TocEntry])).toBe("");
  });

  it("renders one nav with one anchor per entry", () => {
    const markup = render();

    expect(markup).toContain('aria-label="On this page"');
    expect([...markup.matchAll(/<a /gu)]).toHaveLength(ENTRIES.length);
    expect(markup).toContain('href="#lists"');
    expect(markup).toContain('href="#nested"');
  });

  it("names a link by its heading and hides the decorative tick", () => {
    const markup = render();

    expect(markup).toContain('aria-label="Nested rows"');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toContain('data-level="3"');
  });

  it("marks the reading line with aria-current location", () => {
    const markup = render(ENTRIES, "table");

    expect(markup).toContain('aria-current="location"');
    expect([...markup.matchAll(/aria-current="location"/gu)]).toHaveLength(1);
  });

  it("marks no row when no heading is active", () => {
    expect(render(ENTRIES, null)).not.toContain("aria-current");
  });

  it("puts exactly one row in the tab order: the reading line", () => {
    const markup = render(ENTRIES, "table");
    const tabbable = [...markup.matchAll(/tabindex="(0|-1)"/gu)].map((match) => match[1]);

    expect(tabbable).toEqual(["-1", "0", "-1"]);
  });

  it("falls back to the first row when no heading is active", () => {
    const markup = render(ENTRIES, null);

    expect([...markup.matchAll(/tabindex="0"/gu)]).toHaveLength(1);
    expect(markup.indexOf('href="#lists"')).toBeLessThan(markup.indexOf('tabindex="0"'));
  });
});
