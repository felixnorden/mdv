import type { PageSize } from "./options.ts";

/** `A4` stays one word; `A4 landscape` keeps its orientation word. */
export const pageSizeOf = (pageSize: PageSize): string =>
  pageSize.orientation === null ? pageSize.name : `${pageSize.name} ${pageSize.orientation}`;

/** The file's own page box; the engine prefers it and is given no margins. */
export const pageBoxCss = (input: {
  readonly pageSize: PageSize;
  readonly margins: string;
}): string => `@page { size: ${pageSizeOf(input.pageSize)}; margin: ${input.margins}; }`;
