/**
 * The imperative-DOM role: the one module in the ported subtree that contacts
 * the document directly, and the list of what that contact is for.
 *
 * The rubric's dimension 4 counts these sites. Keeping them here does not make
 * them disappear; it makes the count citable, and `imperativeCalls` fails the
 * test that tries to sneak one into a view.
 */

/**
 * The roles this module owns. The five rubric roles — focus movement, scroll,
 * the `inert` attribute, the theme `<link>` swap, the clipboard — have no call
 * yet: each arrives with the slice that needs it. The sixth, `gate-chrome`, is
 * the only one implemented today: the container lookup and the fail-closed
 * notice, which run before any view exists. A call is added to this list in the
 * same change that writes it, so the count never grows silently.
 */
export const infrastructureItems = () =>
  [
    { role: "focus", purpose: "move focus to the reading surface or back to a trigger" },
    { role: "scroll", purpose: "scroll a heading into view, honouring reduced motion" },
    {
      role: "inert",
      purpose: "hold the chrome and the document out of the page while a modal owns it",
    },
    { role: "theme-link", purpose: "swap the page's theme stylesheet link" },
    { role: "clipboard", purpose: "copy a source link" },
    {
      role: "gate-chrome",
      purpose: "the container lookup and the fail-closed notice, before any view exists",
    },
  ] as const;

export type InfrastructureItem = ReturnType<typeof infrastructureItems>[number];

/**
 * The page's element lookup. The gate needs its two containers before any view
 * exists, so the read lives here rather than in the entry.
 */
export const byId = (doc: Document, id: string): HTMLElement | null => doc.getElementById(id);

/**
 * The fail-closed notice: the gate's one message to a reader whose address did
 * not open the ported arm. A view cannot express it, because nothing mounted.
 */
export const showNotice = (notice: HTMLElement | null, text: string): void => {
  if (notice === null) return;
  notice.textContent = text;
  notice.hidden = false;
};

export type ImperativeHit = { readonly file: string; readonly line: number; readonly call: string };

/**
 * Every direct DOM mutation or read in the ported sources: one hit per matching
 * line and pattern. Lookups and creation,
 * text and markup writes, attribute and class writes, tree writes, the style and
 * dataset maps, focus, scroll and the clipboard. A view that grows any of them
 * shows up here with its file and line, which is what the test reports.
 */
const IMPERATIVE = [
  /\.getElementById\s*\(/u,
  /\.createElement\s*\(/u,
  /\.querySelector(?:All)?\s*\(/u,
  /\.textContent\s*=/u,
  /\.innerText\s*=/u,
  /\.innerHTML\s*=/u,
  /\.hidden\s*=/u,
  /\.setAttribute\s*\(/u,
  /\.removeAttribute\s*\(/u,
  /\.toggleAttribute\s*\(/u,
  /\.classList\./u,
  /\.dataset\./u,
  /\.style\./u,
  /\.appendChild\s*\(/u,
  /\.append\s*\(/u,
  /\.prepend\s*\(/u,
  /\.replaceWith\s*\(/u,
  /\.insertBefore\s*\(/u,
  /\.replaceChildren\s*\(/u,
  /\.removeChild\s*\(/u,
  /\.insertAdjacentHTML\s*\(/u,
  /\.focus\s*\(/u,
  /\.blur\s*\(/u,
  /\.scrollTo\s*\(/u,
  /\.scrollBy\s*\(/u,
  /\.scrollTop\s*=/u,
  /\.outerHTML\s*=/u,
  /\.value\s*=/u,
  /\.scrollIntoView\s*\(/u,
  /\.inert\s*=/u,
  /navigator\.clipboard/u,
] as const;

export const imperativeCalls = (
  sources: readonly { readonly file: string; readonly text: string }[],
): readonly ImperativeHit[] =>
  sources.flatMap((source) =>
    source.text.split("\n").flatMap((text, index) => {
      // The pattern table above is source, not a call site.
      const trimmed = text.trim();
      if (trimmed.startsWith("/") || trimmed.startsWith("*")) return [];
      return IMPERATIVE.filter((pattern) => pattern.test(text)).map(() => ({
        file: source.file,
        line: index + 1,
        call: trimmed,
      }));
    }),
  );
