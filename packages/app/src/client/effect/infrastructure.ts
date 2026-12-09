/**
 * The imperative-DOM role: the one module in the ported subtree that contacts
 * the document directly, and the list of what that contact is for.
 *
 * The rubric's dimension 4 counts these sites. Keeping them here does not make
 * them disappear; it makes the count citable, and `imperativeCalls` fails the
 * test that tries to sneak one into a view.
 */
import { handleContentClick, announceStatus, type ControlDeps } from "../controls.ts";
import type { SheetLink } from "../session.ts";
import { syncThemeSheets } from "../theme-sheets.ts";
import type { View } from "../axes.ts";
import { applyView } from "../axes.ts";
import type { ClientMessage } from "@mdv/core/protocol";
import type { ExportFormat } from "../store.ts";
import {
  applyState,
  clearSettled,
  hideSource,
  parseSvg,
  type RegionElements,
} from "../diagram/paint.ts";
import type { DiagramState } from "../diagram/state.ts";
import { LINE_NUMBERS_KEY, withTheme, type Display } from "../display.ts";
import type { OutlineEntry } from "../outline-derive.ts";
import { captureAnchor, offsetsOf, restoreDelta, type ScrollAnchor } from "../scroll-anchor.ts";
import {
  handScroll,
  idleSync,
  isRestore,
  noteCursor,
  placement,
  shouldPlace,
  type ScrollMode,
} from "../sync-scroll.ts";
import { scrollToHeading, watchOutline } from "../outline-live.ts";
import { CHROME_KEY, type ChromeState } from "../inspector-state.ts";
import { THEME_MODE_KEY } from "../session.ts";
import { exportedSentence } from "../export-copy.ts";
import { COLOR_MODE_KEY, setPageTheme } from "../page-theme.ts";
import { SCALE_KEY, WIDTH_KEY } from "../view-presets.ts";
import type { PageThemeScheme } from "../page-theme.ts";
import type { Placement } from "./model.ts";

// The heading scroll is today's own function; the role below names its call.
export { scrollToHeading };

/**
 * The roles this module owns. Every rubric role now has a call: focus movement,
 * scroll, the `inert` attribute, the theme `<link>` swap and the clipboard are
 * each used by the slice that needed them, the layer roles came with the panel,
 * its lists and the issues card, and the rail's two came with the outline rail.
 * Some entries are roles whose function lives in a shared module the port
 * reuses rather than copies (`theme-link`, `image-fallback`, and the rail's
 * heading scroll); they are roles because the contact with the document still
 * happens, and the count is what this list exists for. `gate-chrome` is the
 * container lookup and the fail-closed notice, which run before any view exists.
 * `diagram-region` came with the slice that draws what the server reserved: the
 * drawing itself is the shared pipeline's, so only the lookup, the reset and the
 * apply touch the document here.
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
    {
      role: "focus",
      purpose: "move focus to the reading surface, back to a trigger, or along the rail's rows",
    },
    {
      role: "scroll",
      purpose: "scroll a heading into view from the rail, honouring reduced motion",
    },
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
    {
      role: "layer-placement",
      purpose: "measure a trigger's rect and place its list there, following scroll and resize",
    },
    {
      role: "layer-trigger",
      purpose: "open a closed list at its selected row from the trigger's own arrow keys",
    },
    {
      role: "layer-dismissal",
      purpose:
        "close a list on a press outside it or its own Escape, a panel on Escape or focus leaving",
    },
    {
      role: "rail-keys",
      purpose:
        "the rail's arrows move its roving tab stop; a row's click or Enter asks for the heading",
    },
    {
      role: "rail-active",
      purpose: "the section at the reading line, measured on scroll and resize",
    },
    {
      role: "sheet",
      purpose:
        "move focus into an open modal sheet, hold the page's scroll, wrap its tab order, close it on Escape, and give the trigger back its focus and the scroll",
    },
    {
      role: "diagram-region",
      purpose:
        "find one server-drawn diagram region, reset it to the server's body, and install the settled drawing or its one error line",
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

/**
 * The same writes with the page's handles bound here, so a Command asks for the
 * effect and never for the storage or the root: the command module carries pure
 * data, and this module remains the only one that reads a global to reach the
 * document. A test's scanner matches call shapes, so a handle passed in from
 * outside would be a contact the count could not see.
 */
export const writeAxesHere = (view: View): void =>
  writeAxes(view, { storage: window.sessionStorage, root: document.documentElement });

export const writeLineNumbersHere = (on: boolean): void =>
  writeLineNumbers(on, window.sessionStorage);

/** The page's vocabulary and this arm's, mapped once in each direction. */
export const portChromeOf = (stored: ChromeState): "none" | "settings" | "issues" =>
  stored === "nothing" ? "none" : stored;

/**
 * The patch anchor and the cursor sync, held exactly where today's page holds
 * its refs: a patch is measured before it lands and corrected after, and a
 * reader's own scroll pauses the cursor until the next one. Nothing here is
 * Model state, because none of it is rendered.
 */
let pendingAnchor: ScrollAnchor | null = null;
let syncState = idleSync;
let quietUntil = 0;

/** The reading surface the anchor and the cursor both measure. */
const readingSurface = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(".preview-body");

/** One passive listener for the page's life: a hand scroll is not our scroll. */
export const installScrollWatching = (): void => {
  window.addEventListener(
    "scroll",
    () => {
      if (Date.now() < quietUntil) return;
      syncState = handScroll(syncState);
    },
    { passive: true },
  );
};

/** Before a patch folds: where every block sits, so the visible text holds. */
export const captureAnchorHere = (): void => {
  const element = readingSurface();
  if (element === null) return;
  const offsets = offsetsOf(element);
  pendingAnchor = captureAnchor({ order: [...offsets.keys()], offsets });
};

/**
 * The correction waits for the frame that paints the new blocks: today's page
 * runs it in a layout effect of the same commit, and this arm's Command runs
 * after the root's flush but the block list lands in the one after it. A frame
 * later is still before the reader sees the shift.
 */
export const afterFrame = (run: () => void): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      run();
      resolve();
    });
  });

/** After the patch painted: the one correction native anchoring cannot make. */
export const restoreAnchorHere = (): void => {
  const anchor = pendingAnchor;
  pendingAnchor = null;
  const element = readingSurface();
  if (anchor === null || element === null) return;
  const delta = restoreDelta(anchor, offsetsOf(element));
  if (delta === null || delta === 0) return;
  window.scrollBy(0, delta);
};

/** The page's own placement rule, measured here and decided by the shared one. */
export const placeCursorHere = (input: {
  readonly blockId: string;
  readonly fraction: number;
  readonly seq: number;
  readonly appliedSeq: number;
  readonly mode: ScrollMode;
  readonly smooth: boolean;
}): void => {
  if (!shouldPlace(syncState)) return;
  const target = document.querySelector<HTMLElement>(`[data-block-id="${input.blockId}"]`);
  if (target === null) return;
  const rect = target.getBoundingClientRect();
  const result = placement({
    mode: input.mode,
    blockTop: rect.top + window.scrollY,
    blockHeight: rect.height,
    viewportHeight: window.innerHeight,
    fraction: input.fraction,
    smooth: input.smooth,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    seq: input.seq,
    appliedSeq: input.appliedSeq,
    restore: isRestore(syncState, input.seq),
  });
  syncState = noteCursor(syncState, input.seq);
  if (result === null) return;
  // Our own scroll events must not look like a hand scroll.
  quietUntil = Date.now() + 600;
  window.scrollTo({ top: result.top, behavior: result.behavior });
};

/** Today's page stores the open card; `none` is its `nothing`. */
export const chromeChosenHere = (chrome: "none" | "settings" | "issues"): void =>
  window.sessionStorage.setItem(CHROME_KEY, chrome === "none" ? "nothing" : chrome);

/**
 * A mode toggle's two stored facts, as today's page writes them: the mode the
 * reader chose, and the session mode it was chosen under. The second is the
 * stamp the next load compares against, so a pick made under one configured
 * default does not survive a session that sets another.
 */
export const modeChosenHere = (mode: PageThemeScheme, configured: string | null): void => {
  window.sessionStorage.setItem(COLOR_MODE_KEY, mode);
  window.sessionStorage.setItem(THEME_MODE_KEY, configured ?? "system");
};

/** The page's own slot writers, with the storage bound where the document is. */
export const pageThemeChosen = (
  slots: { readonly light: string; readonly dark: string },
  mode: PageThemeScheme,
  name: string,
  configured: string | null,
) => setPageTheme(slots, mode, name, { storage: window.sessionStorage, configured });

export const codeThemeChosen = (
  display: Display,
  mode: PageThemeScheme,
  id: string,
  configured: string | null,
) => withTheme(display, mode, id, { storage: window.sessionStorage, configured });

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
const setShown = (anchor: Element, shown: boolean): void => {
  const node = anchor.querySelector(TOOLTIP_NODE);
  if (node === null) return;
  if (shown) node.setAttribute(SHOWN_ATTRIBUTE, "true");
  else node.removeAttribute(SHOWN_ATTRIBUTE);
};

const anchorAt = (target: EventTarget | null): Element | null =>
  target instanceof Element ? target.closest(TOOLTIP_ANCHOR) : null;

export const installTooltipReveal = (doc: Document, surface: HTMLElement): (() => void) => {
  let dismissed: Element | null = null;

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

/** The theme sheets the display names, written where the head lives. */
export const writeSheetsHere = (links: readonly SheetLink[]): void =>
  writeThemeSheets(document, links);

/** Back to a trigger or into the reading surface, with the document bound here. */
export const focusSelectorHere = (selector: string): void => focusSelector(document, selector);

/** One measured placement, from the page's own trigger. */
export const placeLayerHere = (trigger: string): Placement | null => placeLayer(document, trigger);

/** The gap between a trigger and its list, matching `system/controls.tsx`'s `LIST_GAP`. */
const LIST_GAP = 4;

/** One measured placement, or null while the trigger is not in the page. */
export const placeLayer = (doc: Document, trigger: string): Placement | null => {
  const node = doc.querySelector<HTMLElement>(trigger);
  if (node === null) return null;
  const rect = node.getBoundingClientRect();
  return { top: rect.bottom + LIST_GAP, left: rect.left, width: rect.width };
};

/** The move a dismissed layer may owe its trigger; never a read of the model. */
export const focusSelector = (doc: Document, selector: string): void => {
  doc.querySelector<HTMLElement>(selector)?.focus();
};

/** The kinds of layer the shared dismissal knows: two panels and a list. */
export type LayerKind = "menu" | "panel" | "issues";

/** The row a trigger's own value names, as today's control opens on it. */
export const selectedOptionIndex = (trigger: HTMLElement): number => {
  const value = trigger.getAttribute("data-value");
  const list = trigger.parentElement?.querySelector(".mdv-dropdown__popup");
  const options = [...(list?.querySelectorAll("[data-option-value]") ?? [])];
  const index = options.findIndex((option) => option.getAttribute("data-option-value") === value);
  return Math.max(0, index);
};

/** Focus enters a layer on open: the list itself, or the panel's close control. */
export const focusLayer = (node: HTMLElement, kind: LayerKind): void => {
  if (kind === "menu") {
    node.querySelector<HTMLElement>(".mdv-dropdown__popup")?.focus();
    return;
  }
  node.querySelector<HTMLElement>("[data-inspector-close]")?.focus();
};

/** The active row stays visible: today's list scrolls it into view, nearest edge. */
export const scrollActiveOption = (node: HTMLElement): void => {
  node.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
};

/** The heading a rail row names, scrolled by today's own function. */
export const scrollHeadingHere = (id: string, smooth: boolean): void => scrollToHeading(id, smooth);

/** The rail row a key moved to, focused on the page's own rail. */
export const focusRailRowHere = (index: number): void => {
  const rail = railElement(document);
  if (rail !== null) focusRailRow(rail, index);
};

/** One thing a watched layer asks its owner to do, as plain data. */
export type LayerRequest =
  | { readonly type: "dismiss"; readonly returnFocus: boolean }
  | { readonly type: "place"; readonly placement: Placement }
  | { readonly type: "open"; readonly active: number }
  | { readonly type: "move"; readonly index: number }
  | { readonly type: "choose"; readonly value: string }
  | { readonly type: "close"; readonly returnFocus: boolean };

/** Everything a watched layer's listeners read, captured when they are installed. */
export type LayerWatch = {
  readonly node: HTMLElement;
  readonly kind: LayerKind;
  /** The trigger: a press or a focus move onto it counts as inside the layer. */
  readonly trigger: string;
  readonly active: number;
  /** How many options the open list offers; zero for a panel. */
  readonly count: number;
  /** The offered values, in row order, so a choice needs no DOM read. */
  readonly values: readonly string[];
  readonly onRequest: (request: LayerRequest) => void;
};

/** The closed trigger's own keys: an arrow opens the list at its selected row. */
export const installMenuTrigger = (
  node: HTMLElement,
  onRequest: (request: LayerRequest) => void,
): (() => void) => {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    onRequest({ type: "open", active: selectedOptionIndex(node) });
  };
  node.addEventListener("keydown", onKeyDown);
  return () => node.removeEventListener("keydown", onKeyDown);
};

/**
 * The shared dismissal, and the list's own keyboard and placement rules, in one
 * installation. The listener set is installed while a layer is open and removed
 * when it closes: a press outside it, Escape, focus leaving, and the open list's
 * arrows, Home, End, Enter, Space, Escape and Tab all become requests the caller
 * maps to messages. The keyboard and pointer rules are today's `Dropdown` and
 * `Inspector`, so neither arm invents a second one.
 */
export const installLayerWatch = (watch: LayerWatch): (() => void) => {
  const { node, kind, trigger, count, values, onRequest } = watch;
  const doc = node.ownerDocument;
  const scope = doc.defaultView;

  // The row the keyboard is on. It tracks the moves between renders, so two
  // keys in one frame still land on the row a reader asked for; a published
  // active row resets it when the mount restarts.
  let active = watch.active;
  const moveTo = (index: number): void => {
    active = index;
    onRequest({ type: "move", index });
  };

  const inside = (target: EventTarget | null): boolean => {
    if (!(target instanceof Node)) return false;
    if (node.contains(target)) return true;
    return target instanceof Element && target.closest(trigger) !== null;
  };

  const open = (target: EventTarget | null): boolean =>
    target instanceof Element && target.closest(trigger) !== null;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (kind !== "menu") {
      // A key inside a field keeps its own meaning, as today's panel does.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("select, input, textarea") !== null) {
        return;
      }
      onRequest({ type: "dismiss", returnFocus: node.contains(doc.activeElement) });
      return;
    }

    // The trigger opens at its selected row; only the list moves the active one.
    if (open(event.target)) {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const button = event.target instanceof Element ? event.target.closest(trigger) : null;
      onRequest({
        type: "open",
        active: button instanceof HTMLElement ? selectedOptionIndex(button) : 0,
      });
      return;
    }

    const last = Math.max(0, count - 1);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveTo(Math.min(active + 1, last));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(Math.max(active - 1, 0));
    } else if (event.key === "Home") {
      event.preventDefault();
      moveTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveTo(last);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const value = values[active];
      if (value !== undefined) onRequest({ type: "choose", value });
    } else if (event.key === "Escape") {
      event.preventDefault();
      onRequest({ type: "close", returnFocus: true });
    } else if (event.key === "Tab") {
      onRequest({ type: "close", returnFocus: false });
    }
  };

  /**
   * The press that dismisses a card also closes it, here, inside the event:
   * today's page writes the closed state as part of the press, while the port's
   * render lands a frame later. The fold agrees on the next flush, so the write
   * only covers the gap; a list is left to its owner, which unmounts it.
   */
  const closeNow = (): void => {
    if (kind === "menu") return;
    node.hidden = true;
    node.setAttribute("data-state", "closed");
    doc.querySelector<HTMLElement>(trigger)?.setAttribute("aria-expanded", "false");
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (inside(event.target)) return;
    closeNow();
    onRequest({ type: "dismiss", returnFocus: false });
  };

  const onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (next === null) return;
    if (inside(next)) return;
    closeNow();
    onRequest({ type: "dismiss", returnFocus: false });
  };

  const onFollow = (): void => {
    if (kind !== "menu") return;
    const placement = placeLayer(doc, trigger);
    if (placement !== null) onRequest({ type: "place", placement });
  };

  // The panel hears Escape wherever focus is and takes a focus-out dismissal;
  // the list hears both keys only inside and closes on a press outside, as
  // today's `Inspector` does and today's `Dropdown` does not.
  if (kind === "menu") node.addEventListener("keydown", onKeyDown);
  else {
    scope?.addEventListener("keydown", onKeyDown);
    node.addEventListener("focusout", onFocusOut);
  }
  doc.addEventListener("pointerdown", onPointerDown, true);
  if (kind === "menu") {
    scope?.addEventListener("scroll", onFollow, true);
    scope?.addEventListener("resize", onFollow);
  }

  return () => {
    if (kind === "menu") node.removeEventListener("keydown", onKeyDown);
    else {
      scope?.removeEventListener("keydown", onKeyDown);
      node.removeEventListener("focusout", onFocusOut);
    }
    doc.removeEventListener("pointerdown", onPointerDown, true);
    if (kind === "menu") {
      scope?.removeEventListener("scroll", onFollow, true);
      scope?.removeEventListener("resize", onFollow);
    }
  };
};

/** The tab stops a modal sheet contains, in document order, as today's sheet reads them. */
const SHEET_STOPS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The modal sheet's own page rules, as today's page runs them: focus enters on
 * open, the document behind it stops scrolling (today's `main.tsx` effect),
 * Escape asks its owner to dismiss (a field's own Escape keeps its meaning), Tab
 * wraps only at the two edges, and the trigger takes focus back when the sheet
 * closes. The scrim and the close control are the view's, so no listener is
 * added for either. Releasing the installation is the close: it removes the
 * listeners, restores the previous overflow and returns focus, which is why a
 * mounted-open sheet and one that opened later behave the same way.
 */
export const installSheet = (sheet: {
  readonly section: HTMLElement;
  readonly trigger: string;
  readonly onDismiss: () => void;
}): (() => void) => {
  const doc = sheet.section.ownerDocument;
  const scope = doc.defaultView;
  const root = doc.documentElement;

  sheet.section.querySelector<HTMLElement>("[data-sheet-close]")?.focus();
  // The page behind a modal sheet does not scroll; the value a stylesheet or an
  // earlier sheet left behind is what the close puts back.
  const previousOverflow = root.style.overflow;
  root.style.overflow = "hidden";

  const onEscape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("select, input, textarea") !== null) {
      return;
    }
    sheet.onDismiss();
  };

  const onTab = (event: KeyboardEvent): void => {
    if (event.key !== "Tab") return;
    const stops = [...sheet.section.querySelectorAll<HTMLElement>(SHEET_STOPS)];
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (first === undefined || last === undefined) return;
    const active = doc.activeElement;
    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    }
  };

  scope?.addEventListener("keydown", onEscape);
  sheet.section.addEventListener("keydown", onTab);
  return () => {
    scope?.removeEventListener("keydown", onEscape);
    sheet.section.removeEventListener("keydown", onTab);
    root.style.overflow = previousOverflow;
    focusSelector(doc, sheet.trigger);
  };
};

/** One thing the rail's listeners ask its owner to do, as plain data. */
export type RailRequest =
  | { readonly type: "key"; readonly key: string }
  | { readonly type: "focus"; readonly id: string | null }
  | { readonly type: "navigate"; readonly id: string };

/** A row's link, as today's rail spells it. */
const RAIL_LINK = "a.mdv-toc__link";

/** The rail's four keys: the arrows, Home and End move the roving stop. */
const RAIL_KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);

/** A node that can answer `closest`, without reading a DOM global in a test. */
type RowSource = { closest(selector: string): Element | null };

const isRowSource = (value: unknown): value is RowSource =>
  typeof value === "object" &&
  value !== null &&
  "closest" in value &&
  typeof value.closest === "function";

/** A related target the node's own `contains` can be asked about. */
const isDomNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "nodeType" in value;

/** The row under an event's target, or null when the event missed a row. */
const rowAt = (target: EventTarget | null): Element | null =>
  target !== null && isRowSource(target) ? target.closest(RAIL_LINK) : null;

/** A row's id: its href without the fragment marker. */
const rowId = (row: Element | null): string | null => {
  const href = row?.getAttribute("href") ?? "";
  return href.startsWith("#") ? href.slice(1) : null;
};

/**
 * The rail's own listeners: its four keys (with the browser's scroll prevented),
 * a row's click or Enter asking for the heading, focus entering a row naming it,
 * and focus leaving the rail clearing it. Every rule is today's
 * `TableOfContents`; the scroll itself is a Command, so this handler never moves
 * the page.
 */
export const installRailKeys = (
  node: HTMLElement,
  onRequest: (request: RailRequest) => void,
): (() => void) => {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (RAIL_KEYS.has(event.key)) {
      event.preventDefault();
      onRequest({ type: "key", key: event.key });
      return;
    }
    if (event.key !== "Enter") return;
    const id = rowId(rowAt(event.target));
    if (id === null) return;
    event.preventDefault();
    onRequest({ type: "navigate", id });
  };

  const onClick = (event: MouseEvent): void => {
    const id = rowId(rowAt(event.target));
    if (id === null) return;
    event.preventDefault();
    onRequest({ type: "navigate", id });
  };

  const onFocusIn = (event: FocusEvent): void => {
    const id = rowId(rowAt(event.target));
    if (id !== null) onRequest({ type: "focus", id });
  };

  const onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    if (next !== null && isDomNode(next) && node.contains(next)) return;
    onRequest({ type: "focus", id: null });
  };

  node.addEventListener("keydown", onKeyDown);
  node.addEventListener("click", onClick);
  node.addEventListener("focusin", onFocusIn);
  node.addEventListener("focusout", onFocusOut);
  return () => {
    node.removeEventListener("keydown", onKeyDown);
    node.removeEventListener("click", onClick);
    node.removeEventListener("focusin", onFocusIn);
    node.removeEventListener("focusout", onFocusOut);
  };
};

/** The section at the reading line, on scroll and resize: the shared watcher. */
export const watchRailActive = (
  entries: readonly OutlineEntry[],
  onChange: (id: string | null) => void,
): (() => void) => watchOutline(entries, onChange);

/** The rail's nav, the element a row's focus move starts from. */
export const railElement = (doc: Document): HTMLElement | null =>
  doc.querySelector<HTMLElement>(".mdv-toc");

/** Focus one row of the rail: the roving tab stop moved where the Model says. */
export const focusRailRow = (node: HTMLElement, index: number): void => {
  node.querySelectorAll<HTMLElement>(".mdv-toc__link")[index]?.focus();
};

/**
 * One diagram region, found from the block the server drew it in: the region
 * element carries the family and the reservation, never the hash or the source,
 * so the block's wrapper is the anchor. The two constructors are the shared
 * `paint.ts`'s, which is the only module that writes the region.
 */
export const diagramRegion = (doc: Document, blockId: string): RegionElements | null => {
  const region = doc.querySelector<HTMLElement>(`[data-block-id="${blockId}"] [data-mdv-diagram]`);
  if (region === null) return null;
  const source = region.querySelector<HTMLElement>("pre");
  if (source === null) return null;
  return {
    region,
    skeleton: region.querySelector<HTMLElement>("[data-mdv-diagram-state='pending']"),
    source,
    createElement: (tagName) => doc.createElement(tagName),
    parseSvg,
  };
};

/**
 * Back to the server's body before an attempt: no stale drawing, error line or
 * revealed source survives, as the React arm's effect clears and hides first.
 */
export const resetDiagramRegion = (elements: RegionElements): void => {
  clearSettled(elements.region);
  hideSource(elements);
};

/** The settled state, painted where the shared pipeline decided it. */
export const installDiagram = (
  elements: RegionElements,
  state: DiagramState,
  markup?: string,
): void => applyState(elements, state, markup);

/**
 * The page's one outgoing frame, bound once the socket exists. A Command runs
 * where the effect lives and cannot name the socket, so the entry hands the
 * send over here: the same seam the content actions use for their link frame.
 */
let sendFrame: ((message: ClientMessage) => void) | null = null;

/** The entry's one binding: every frame a Command sends leaves through here. */
export const connectPageFrames = (send: (message: ClientMessage) => void): void => {
  sendFrame = send;
};

/** Done: one page export, with the two code slots the page shows. */
export const startExportHere = (
  format: ExportFormat,
  code: { readonly light: string; readonly dark: string },
): void => {
  sendFrame?.({
    _tag: "export",
    format,
    codeThemeLight: code.light,
    codeThemeDark: code.dark,
  });
};

/** Escape or Cancel while a request is in flight: the page's one cancel frame. */
export const cancelExportHere = (): void => {
  sendFrame?.({ _tag: "exportCancel" });
};

/**
 * A written result is announced: the banner is a glyph and a sentence on the
 * page, and the polite region is what a reader hears. Today's page announces
 * the same frame through the same function.
 */
export const announceExportHere = (fileName: string): void => {
  announceStatus(
    {
      status: document.querySelector(".preview-status") ?? { textContent: null },
      timers: {
        setTimeout: (callback, ms) => window.setTimeout(callback, ms),
        clearTimeout: (handle) => {
          if (typeof handle === "number") window.clearTimeout(handle);
        },
      },
    },
    exportedSentence(fileName),
  );
};
