/**
 * The imperative-DOM role: the one module in the ported subtree that contacts
 * the document directly, and the list of what that contact is for.
 *
 * The rubric's dimension 4 counts these sites. Keeping them here does not make
 * them disappear; it makes the count citable, and `imperativeCalls` fails the
 * test that tries to sneak one into a view.
 */
import { handleContentClick, type ControlDeps } from "../controls.ts";
import type { SheetLink } from "../session.ts";
import { syncThemeSheets } from "../theme-sheets.ts";
import type { View } from "../axes.ts";
import { applyView } from "../axes.ts";
import { LINE_NUMBERS_KEY } from "../display.ts";
import { COLOR_MODE_KEY } from "../page-theme.ts";
import { SCALE_KEY, WIDTH_KEY } from "../view-presets.ts";

/**
 * The roles this module owns. The rubric's four remaining roles — focus
 * movement, scroll, the `inert` attribute, the clipboard — have no call yet:
 * each arrives with the slice that needs it. Two entries in the list are roles
 * whose function lives in a shared module the port reuses rather than copies
 * (`theme-link`, `image-fallback`); they are roles because the contact with the
 * document still happens, and the count is what this list exists for. `gate-chrome` is the container
 * lookup and the fail-closed notice, which run before any view exists.
 *
 * `root-axes` is the page's own write site: the four attributes `axes.ts` names
 * (`data-theme`, `data-color-mode`, `data-width`, `data-scale`) and the two
 * stored choices they mirror. It is a role rather than a view because a control
 * that paints nothing a reader can see would be a lie; the write has to happen
 * somewhere, and here it is counted. A call is added to this list in the same
 * change that writes it, so the count never grows silently.
 */
export const infrastructureItems = () =>
  [
    { role: "focus", purpose: "move focus to the reading surface or back to a trigger" },
    { role: "scroll", purpose: "scroll a heading into view, honouring reduced motion" },
    {
      role: "inert",
      purpose: "hold the chrome and the document out of the page while a modal owns it",
    },
    {
      role: "theme-link",
      purpose: "keep one head link per theme slot, and only their hrefs move",
    },
    { role: "clipboard", purpose: "copy a source link" },
    {
      role: "gate-chrome",
      purpose: "the container lookup and the fail-closed notice, before any view exists",
    },
    {
      role: "root-axes",
      purpose: "write the four root attributes and the two stored presets a choice changes",
    },
    {
      role: "content-clicks",
      purpose: "answer a copy affordance and carry a marked reference, one delegated click",
    },
    {
      role: "tooltip",
      purpose: "reveal an unexpanded mention's reason while the pointer rests on it",
    },
    {
      role: "scroll-box",
      purpose: "a box that outgrows the column becomes a labelled tab stop, and gives it back",
    },
    {
      role: "image-fallback",
      purpose: "swap a failed image for the placeholder that prints its reference",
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

/**
 * The one root write. `applyView` is today's page's own function, so the ported
 * arm and the React arm paint from one implementation and one spelling; the two
 * stored presets are written beside it because a reload must keep the choice.
 */
export const writeAxes = (
  view: View,
  deps: { readonly storage: Storage; readonly root: Element },
) => {
  applyView(view, deps.root);
  deps.storage.setItem(COLOR_MODE_KEY, view.colorMode);
  deps.storage.setItem(WIDTH_KEY, view.width);
  deps.storage.setItem(SCALE_KEY, view.scale);
};

/** The display's own stored flag, written by the same module for the same reason. */
export const writeLineNumbers = (on: boolean, storage: Storage): void => {
  storage.setItem(LINE_NUMBERS_KEY, on ? "on" : "off");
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
  // A comparison is not a write: `===` after a property is not an assignment.
  /\.value\s*=(?!=)/u,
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

/**
 * The content's own click path, as today's page runs it: a copy affordance is
 * answered from the DOM and flashed in place, and a `data-mdv-link="markdown"`
 * anchor is a route the socket carries instead of a navigation. One delegated
 * listener on the reading surface, installed once, so the port and the React arm
 * read one implementation instead of two.
 */
export const installContentActions = (surface: HTMLElement, deps: ControlDeps): (() => void) => {
  const onClick = (event: MouseEvent): void => {
    handleContentClick(event, deps);
  };
  surface.addEventListener("click", onClick);
  return () => surface.removeEventListener("click", onClick);
};

/**
 * The same path, with the page's own deps bound: the clipboard the browser
 * offers, this location, the polite region the toolbar paints, and the two
 * timers the flash and the announcement use. The entry hands over the window and
 * the route, so no view and no entry touches the clipboard itself.
 */
export const installPageContentActions = (
  scope: Window,
  surface: HTMLElement,
  sendLink: (href: string) => void,
): (() => void) =>
  installContentActions(surface, {
    clipboard: scope.navigator.clipboard,
    location: scope.location,
    status: scope.document.querySelector(".preview-status") ?? { textContent: null },
    timers: {
      setTimeout: (callback, ms) => scope.setTimeout(callback, ms),
      clearTimeout: (handle) => {
        if (typeof handle === "number") scope.clearTimeout(handle);
      },
    },
    sendLink,
  });

/** The anchor and the node inside it that carries the explanation. */
const TOOLTIP_ANCHOR = ".mdv-tooltip-anchor";
const TOOLTIP_NODE = ".mdv-tooltip";

/** The one state the reveal owns, spelled as today's page spells it. */
const SHOWN_ATTRIBUTE = "data-shown";

/**
 * An unexpanded mention prints its reason on hover, and the explanation is
 * decorative: no role, no id, no tab stop. Today's page shows it while the
 * pointer rests on the anchor and hides it on leave or on Escape, and remembers
 * the Escape until the pointer leaves — otherwise the answer would come back
 * under the pointer the reader just dismissed.
 *
 * `pointerover`/`pointerout` bubble, unlike enter/leave, so a move between the
 * anchor's own children is not a leave; the related target says which it was.
 */
export const installTooltipReveal = (doc: Document, surface: HTMLElement): (() => void) => {
  let dismissed: Element | null = null;

  const setShown = (anchor: Element, shown: boolean): void => {
    const node = anchor.querySelector(TOOLTIP_NODE);
    if (node === null) return;
    if (shown) node.setAttribute(SHOWN_ATTRIBUTE, "true");
    else node.removeAttribute(SHOWN_ATTRIBUTE);
  };

  const anchorAt = (target: EventTarget | null): Element | null =>
    target instanceof Element ? target.closest(TOOLTIP_ANCHOR) : null;

  const onOver = (event: PointerEvent): void => {
    const anchor = anchorAt(event.target);
    if (anchor === null || anchor === dismissed) return;
    // A move inside the anchor is not a new arrival.
    const from = event.relatedTarget;
    if (from instanceof Node && anchor.contains(from)) return;
    setShown(anchor, true);
  };

  const onOut = (event: PointerEvent): void => {
    const anchor = anchorAt(event.target);
    if (anchor === null) return;
    // A move to a child of the anchor is not a leave.
    const to = event.relatedTarget;
    if (to instanceof Node && anchor.contains(to)) return;
    setShown(anchor, false);
    if (dismissed === anchor) dismissed = null;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    const anchor = anchorAt(surface.querySelector(`.mdv-tooltip[${SHOWN_ATTRIBUTE}]`));
    if (anchor === null) return;
    setShown(anchor, false);
    dismissed = anchor;
  };

  surface.addEventListener("pointerover", onOver);
  surface.addEventListener("pointerout", onOut);
  doc.addEventListener("keydown", onKeyDown);
  return () => {
    surface.removeEventListener("pointerover", onOver);
    surface.removeEventListener("pointerout", onOut);
    doc.removeEventListener("keydown", onKeyDown);
  };
};

/**
 * The page's stylesheets, per slot: today's own sync, so a configured page or
 * code sheet lands where the React arm puts it and an unconfigured slot loses
 * its link. The links live in the head and keep their identity; only their href
 * moves, because a hoisted `<link precedence>` would otherwise keep the earlier
 * sheet in the cascade.
 */
export const writeThemeSheets = (doc: Document, links: readonly SheetLink[]): void => {
  syncThemeSheets(doc, links);
};
