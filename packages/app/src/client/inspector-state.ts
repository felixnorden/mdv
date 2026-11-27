/** The stored inspector choice: docked open, or closed behind the toolbar button. */
export const INSPECTOR_KEY = "preview-inspector";

export type InspectorState = "open" | "closed";

const isInspectorState = (value: string | null): value is InspectorState =>
  value === "open" || value === "closed";

/** Anything unknown, including a first visit, takes the caller's default. */
export const readInspectorState = (deps: {
  readonly storage: Storage;
  readonly defaultState?: InspectorState;
}): InspectorState => {
  const value = deps.storage.getItem(INSPECTOR_KEY);
  if (isInspectorState(value)) return value;
  return deps.defaultState ?? "closed";
};

/** The one write site: flips the state, stores it, and returns the new value. */
export const toggleInspectorState = (
  state: InspectorState,
  deps: { readonly storage: Storage },
): InspectorState => {
  const next: InspectorState = state === "open" ? "closed" : "open";
  deps.storage.setItem(INSPECTOR_KEY, next);
  return next;
};
