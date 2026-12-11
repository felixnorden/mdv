import { Array as Arr, String as Str } from "effect";

import { replaceWithPlaceholder, type PlaceholderFactory } from "./placeholder.ts";

/** An image that finished before the listener was installed. */
const failedBeforeInstall = (image: Element): boolean =>
  "complete" in image &&
  "naturalWidth" in image &&
  image.complete === true &&
  image.naturalWidth === 0;

/**
 * One capture-phase listener on the content container: `error` does not bubble
 * from an image, and the first sweep catches images that failed before install.
 */
export const installImageFallback = (
  container: HTMLElement,
  replace: (image: Element, create?: PlaceholderFactory) => void = replaceWithPlaceholder,
): (() => void) => {
  const onError = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    replace(target);
  };

  container.addEventListener("error", onError, true);

  for (const image of container.querySelectorAll("img")) {
    if (failedBeforeInstall(image)) replace(image);
  }

  return () => container.removeEventListener("error", onError, true);
};

/** The scroll boxes that move sideways, and the name each one gets once it
 * becomes a tab stop. A fence scrolls itself: the card's background has to
 * travel with the code. Every other wide block scrolls as a block, so the copy
 * cluster keeps its corner. */
const SCROLLERS: readonly {
  readonly selector: string;
  readonly label: string;
  readonly self: boolean;
}[] = [
  { selector: "pre", label: "Code block", self: true },
  { selector: "table", label: "Table", self: false },
  { selector: "[data-mdv-diagram]", label: "Diagram", self: false },
  { selector: "figure", label: "Figure", self: false },
];

/** The scroller a node belongs to, or `null` when it is not one. `source` is the
 * element whose content is measured: the fence itself, or the table, figure, or
 * diagram the block hides. */
const scrollerOf = (
  node: Element,
): { readonly element: HTMLElement; readonly source: Element; readonly label: string } | null => {
  for (const { selector, label, self } of SCROLLERS) {
    const source = node.closest(selector);
    if (source === null) continue;
    const element = self
      ? node.closest<HTMLElement>(selector)
      : node.closest<HTMLElement>("[data-block-id]");
    if (element !== null) return { element, source, label };
  }
  return null;
};

const SCROLLER_SELECTOR = Arr.join(
  Arr.map(SCROLLERS, ({ selector }) => selector),
  ", ",
);
const MARKER = "data-mdv-scroll";
/** The names this function wrote on one element, so only those come back off. */
const OWNER = "data-mdv-scroll-own";

/** True when the content outgrows the box. The measure is the source's own
 * scroll width, so a copy chip hanging over the block's edge never counts. */
const overflows = (source: Element, box: HTMLElement): boolean =>
  source.scrollWidth > box.clientWidth + 1;

/** The content each marked box was marked for, so the stop can be re-measured. */
const sources = new WeakMap<HTMLElement, Element>();

/** The `tabindex` an element carried before a stop was raised from a negative
 * value, so the author's choice comes back when the stop goes. */
const priorTabIndex = new WeakMap<HTMLElement, string | null>();

const restoreTabIndex = (element: HTMLElement): void => {
  const prior = priorTabIndex.get(element);
  priorTabIndex.delete(element);
  if (prior === null || prior === undefined) element.removeAttribute("tabindex");
  else element.setAttribute("tabindex", prior);
};

/** Mark one outgrowing box and record the source it was measured from. */
const mark = (element: HTMLElement, source: Element, label: string): void => {
  if (!element.hasAttribute(MARKER)) {
    // Only what is absent is written: a fence arrives from the renderer with
    // its own `tabindex`, and a future renderer may name its own role.
    const added: string[] = [];
    // A negative value is a programmatic stop, not a tab stop. The scroll box
    // still needs one, so it is raised and the authored value is kept.
    if (!element.hasAttribute("tabindex") || element.tabIndex < 0) {
      priorTabIndex.set(element, element.getAttribute("tabindex"));
      element.tabIndex = 0;
      added.push("tabindex");
    }
    if (!element.hasAttribute("role")) {
      element.setAttribute("role", "group");
      added.push("role");
    }
    if (!element.hasAttribute("aria-label")) {
      element.setAttribute("aria-label", label);
      added.push("aria-label");
    }
    element.setAttribute(OWNER, Arr.join(added, " "));
    element.setAttribute(MARKER, "true");
  } else if (Str.includes(element.getAttribute(OWNER) ?? "", "aria-label")) {
    // The kind can change in place, so the name this function wrote follows it.
    element.setAttribute("aria-label", label);
  }
  sources.set(element, source);
};

/** Remove only the attributes this function wrote. */
const unmark = (element: HTMLElement): void => {
  sources.delete(element);
  for (const name of Str.split(element.getAttribute(OWNER) ?? "", " ")) {
    if (name === "") continue;
    if (name === "tabindex") restoreTabIndex(element);
    else element.removeAttribute(name);
  }
  element.removeAttribute(OWNER);
  element.removeAttribute(MARKER);
};

/** Mark or unmark one scroller from its current width. */
const apply = (node: Element): void => {
  const scroller = scrollerOf(node);
  if (scroller === null) return;
  if (overflows(scroller.source, scroller.element)) {
    mark(scroller.element, scroller.source, scroller.label);
    return;
  }
  if (scroller.element.hasAttribute(MARKER)) unmark(scroller.element);
};

/** Every scroller in these subtrees. */
const sweep = (roots: Iterable<Element>): void => {
  for (const root of roots) {
    if (root.matches(SCROLLER_SELECTOR)) apply(root);
    for (const node of root.querySelectorAll(SCROLLER_SELECTOR)) apply(node);
  }
};

/** Re-measure one marked box from the content it was marked for. Without a
 * record the stop goes: the sweep that follows marks it again if it still
 * overflows, so the state settles correct either way. */
const reconcile = (element: HTMLElement): void => {
  const source = sources.get(element);
  if (source !== undefined && overflows(source, element)) return;
  unmark(element);
};

/** A marked box whose content shrank has no scroller left to find, so the stop
 * is released from the marker rather than from a kind. */
const recheck = (block: Element | null): void => {
  if (block === null) return;
  for (const element of block.querySelectorAll<HTMLElement>(`[${MARKER}]`)) {
    reconcile(element);
  }
  const marked = block.closest<HTMLElement>(`[${MARKER}]`);
  if (marked === block) reconcile(marked);
  sweep([block]);
};

/**
 * A scroll box is invisible to a keyboard until it can take focus. Every block
 * that outgrows the column becomes a labelled tab stop: `Tab` reaches it and the
 * arrow keys scroll it. A block that fits again gives the stop back, so ordinary
 * prose keeps a short tab order. The page's own scroll position is untouched.
 */
export const installScrollableBlocks = (container: HTMLElement): (() => void) => {
  // A resize can narrow the column, and a font-scale change redraws every block.
  const resized = new ResizeObserver(() => {
    sweep([container]);
    recheck(container);
  });
  resized.observe(container);

  // A patch arrives one block at a time: sweep what arrived, and recheck only the
  // block the change landed in. A sweep of the whole document on every patch is
  // a forced layout per block per patch.
  const mutated = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof Element) sweep([node]);
      }
      if (record.target instanceof Element) {
        recheck(record.target.closest("[data-block-id]"));
      }
    }
  });
  mutated.observe(container, { childList: true, subtree: true });
  sweep([container]);

  return () => {
    resized.disconnect();
    mutated.disconnect();
  };
};

export type ControlDeps = {
  readonly clipboard: { writeText(text: string): Promise<void> };
  readonly location: { readonly href: string };
  readonly status: { textContent: string | null };
  readonly timers: {
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  };
  /** SS-7: the mapped route, sent through the page's one socket edge. */
  readonly sendLink: (href: string) => void;
};

const COPY_CODE = "[data-mdv-copy-code]";
const COPY_TABLE = "[data-mdv-copy-table]";
const COPY_DIAGRAM = "[data-mdv-copy-diagram]";
const COPY_LINK = "[data-mdv-copy-link]";
const LINK_INTENT = "[data-mdv-link='markdown']";
const FAILED_LABEL = "Copy failed";
const EMPTY_LABEL = "Nothing to copy";
const FLASH_MS = 1200;
const STATUS_MS = 4000;

/** Success is announced too: the glyph swap alone is a visual signal. */
const KIND_STATUS: Record<Kind, string> = {
  code: "Copied code",
  table: "Copied table",
  link: "Copied link",
  diagram: "Copied source",
};

const STATE_ATTRIBUTE = "data-mdv-state";

type Kind = "code" | "table" | "link" | "diagram";
type FlashState = "copied" | "failed" | "empty";
type Flash = { readonly generation: number; readonly handle?: unknown };

/** One timer per control, so a double click cannot leave a stale restore pending. */
const flashes = new WeakMap<Element, Flash>();

const closestControl = (target: unknown, selector: string): Element | null => {
  if (target === null || typeof target !== "object") return null;
  const candidate = target as { closest?: (selector: string) => Element | null };
  return typeof candidate.closest === "function" ? candidate.closest(selector) : null;
};

/** The three kinds, in the order a click is routed. */
const controlAt = (target: unknown): { readonly control: Element; readonly kind: Kind } | null => {
  for (const [kind, selector] of [
    ["link", COPY_LINK],
    ["code", COPY_CODE],
    ["table", COPY_TABLE],
    ["diagram", COPY_DIAGRAM],
  ] as const) {
    const control = closestControl(target, selector);
    if (control !== null) return { control, kind };
  }
  return null;
};

/** One fragment, no doubled `#`, and the browser decodes the id back for the jump. */
const headingUrl = (href: string, id: string): string => {
  const url = new URL(href);
  url.hash = id;
  return url.href;
};

/** Rows tab-separated, rows newline-separated. */
const rowsOf = (block: Element | null): string | null => {
  const rows = block?.querySelectorAll("tr") ?? [];
  if (rows.length === 0) return null;

  const lines = Arr.map([...rows], (row) =>
    Arr.join(
      Arr.map([...row.querySelectorAll("td, th")], (cell) => Str.trim(cell.textContent ?? "")),
      "\t",
    ),
  );
  return Arr.join(lines, "\n");
};

/** The payload for a kind, or null when there is nothing to copy. */
const payloadOf = (control: Element, kind: Kind, deps: ControlDeps): string | null => {
  if (kind === "link") {
    const id = control.getAttribute("data-mdv-copy-link");
    return id === null ? null : headingUrl(deps.location.href, id);
  }

  const block = control.closest("[data-block-id]");
  if (kind === "code" || kind === "diagram") {
    const text = block?.querySelector("code")?.textContent ?? "";
    return text === "" ? null : text;
  }
  return rowsOf(block);
};

/** Every copy affordance is an icon chip: the flash swaps the glyph. */
const showState = (control: Element, state: FlashState | null): void => {
  if (state === null) control.removeAttribute(STATE_ATTRIBUTE);
  else control.setAttribute(STATE_ATTRIBUTE, state);
};

/** Write the live region and clear it after 4s; the latest message owns the clear. */
let announced = 0;

export type StatusDeps = {
  readonly status: { textContent: string | null };
  readonly timers: {
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  };
};

/**
 * The page's one announcement path: a copy result and an export result write the
 * same clipped polite region, and the latest message owns the clear.
 */
export const announceStatus = (deps: StatusDeps, message: string): void => {
  announced += 1;
  const generation = announced;
  deps.status.textContent = message;
  deps.timers.setTimeout(() => {
    if (generation === announced) deps.status.textContent = "";
  }, STATUS_MS);
};

const announce = (deps: ControlDeps, message: string): void =>
  announceStatus({ status: deps.status, timers: deps.timers }, message);

/** Start a generation and cancel the pending restore it supersedes. */
const beginFlash = (control: Element, deps: ControlDeps): number => {
  const current = flashes.get(control);
  if (current?.handle !== undefined) deps.timers.clearTimeout(current.handle);
  const generation = (current?.generation ?? 0) + 1;
  flashes.set(control, { generation });
  return generation;
};

/** Show a state, then clear it unless a newer flash won. */
const flash = (
  control: Element,
  deps: ControlDeps,
  generation: number,
  state: FlashState,
): void => {
  if (flashes.get(control)?.generation !== generation) return;
  showState(control, state);

  const handle = deps.timers.setTimeout(() => {
    if (flashes.get(control)?.generation !== generation) return;
    showState(control, null);
    flashes.delete(control);
  }, FLASH_MS);
  flashes.set(control, { generation, handle });
};

/** The delegated click handler: every control is a sibling of the content it copies. */
export const handleContentClick = (
  event: { readonly target: unknown; readonly preventDefault?: () => void },
  deps: ControlDeps,
): void => {
  const found = controlAt(event.target);

  if (found === null) {
    // A marked reference is an intent: it never navigates the preview tab.
    const intent = closestControl(event.target, LINK_INTENT);
    if (intent === null) return;
    event.preventDefault?.();
    const href = intent.getAttribute("href");
    if (href !== null) deps.sendLink(href);
    return;
  }

  const { control, kind } = found;
  const payload = payloadOf(control, kind, deps);
  const generation = beginFlash(control, deps);

  if (payload === null) {
    flash(control, deps, generation, "empty");
    announce(deps, EMPTY_LABEL);
    return;
  }

  void deps.clipboard.writeText(payload).then(
    () => {
      flash(control, deps, generation, "copied");
      announce(deps, KIND_STATUS[kind]);
      return undefined;
    },
    () => {
      flash(control, deps, generation, "failed");
      announce(deps, FAILED_LABEL);
      return undefined;
    },
  );
};
