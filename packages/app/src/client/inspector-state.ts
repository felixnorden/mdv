/** The one open-card value: two cards, so two cannot be open at once. */
export type ChromeState = "nothing" | "settings" | "issues";

/** The two cards the toolbar's disclosure buttons own. */
export type InspectorCard = Exclude<ChromeState, "nothing">;

/** The widened key; the old inspector key is read once for an existing reader. */
export const CHROME_KEY = "preview-chrome";
export const LEGACY_INSPECTOR_KEY = "preview-inspector";

const isChromeState = (value: string | null): value is ChromeState =>
  value === "nothing" || value === "settings" || value === "issues";

/** Anything unknown, including a first visit, takes the caller's default. */
export const readChromeState = (deps: {
  readonly storage: Storage;
  readonly defaultState?: ChromeState;
}): ChromeState => {
  const value = deps.storage.getItem(CHROME_KEY);
  if (isChromeState(value)) return value;

  // An existing reader's preference was one boolean under the old name.
  const legacy = deps.storage.getItem(LEGACY_INSPECTOR_KEY);
  if (legacy === "open") return "settings";
  if (legacy === "closed") return "nothing";

  return deps.defaultState ?? "nothing";
};

/** The one write site: flips one card against the other and stores the value. */
export const toggleChromeState = (
  state: ChromeState,
  card: InspectorCard,
  deps: { readonly storage: Storage },
): ChromeState => {
  const next: ChromeState = state === card ? "nothing" : card;
  deps.storage.setItem(CHROME_KEY, next);
  return next;
};

/** Closes whichever card is open; Escape, Close, and an outside press land here. */
export const closeChromeState = (deps: { readonly storage: Storage }): ChromeState => {
  deps.storage.setItem(CHROME_KEY, "nothing");
  return "nothing";
};
