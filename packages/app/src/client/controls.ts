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

/** The scroller a node belongs to, or `null` when it is not one. */
const scrollerOf = (
  node: Element,
): { readonly element: HTMLElement; readonly label: string } | null => {
  for (const { selector, label, self } of SCROLLERS) {
    if (node.closest(selector) === null) continue;
    const element = self
      ? node.closest<HTMLElement>(selector)
      : node.closest<HTMLElement>("[data-block-id]");
    if (element !== null) return { element, label };
  }
  return null;
};

/**
 * A scroll box is invisible to a keyboard until it can take focus. Every block
 * that outgrows the column becomes a labelled tab stop: `Tab` reaches it and the
 * arrow keys scroll it. A block that fits again gives the stop back, so ordinary
 * prose keeps a short tab order. The page's own scroll position is untouched.
 */
export const installScrollableBlocks = (container: HTMLElement): (() => void) => {
  // Only the stops this function created are removed again: a fence arrives
  // from the renderer with its own `tabindex`.
  const added = new WeakSet<HTMLElement>();

  const sweep = (): void => {
    for (const node of container.querySelectorAll("pre, table, [data-mdv-diagram], figure")) {
      const scroller = scrollerOf(node);
      if (scroller === null) continue;
      const { element, label } = scroller;
      const overflows = element.scrollWidth > element.clientWidth + 1;
      const marked = element.hasAttribute("data-mdv-scroll");
      if (overflows && !marked) {
        if (!element.hasAttribute("tabindex")) {
          element.tabIndex = 0;
          added.add(element);
        }
        element.setAttribute("data-mdv-scroll", "true");
        element.setAttribute("role", "group");
        element.setAttribute("aria-label", label);
      } else if (!overflows && marked) {
        element.removeAttribute("data-mdv-scroll");
        element.removeAttribute("role");
        element.removeAttribute("aria-label");
        if (added.delete(element)) element.removeAttribute("tabindex");
      }
    }
  };

  // A patch can widen a block, and a resize can narrow the column.
  const resized = new ResizeObserver(sweep);
  resized.observe(container);
  const mutated = new MutationObserver(sweep);
  mutated.observe(container, { childList: true, subtree: true });
  sweep();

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

  const lines = [...rows].map((row) =>
    [...row.querySelectorAll("td, th")].map((cell) => (cell.textContent ?? "").trim()).join("\t"),
  );
  return lines.join("\n");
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
    },
    () => {
      flash(control, deps, generation, "failed");
      announce(deps, FAILED_LABEL);
    },
  );
};
