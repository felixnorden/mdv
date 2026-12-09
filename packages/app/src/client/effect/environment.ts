/**
 * The environment the ported page reads, as data. One reader of session
 * storage, local storage and the media query, so a model and an ingest edge can
 * take the answer as an input and no view has to touch a global.
 */
import type { SessionMessage } from "@mdv/core/protocol";

import type { AppearanceSeed } from "../../appearance-seed.ts";
import { readChromeState, type ChromeState } from "../inspector-state.ts";
import { readDisplay, type Display } from "../display.ts";
import { sessionAppearance, type SessionAppearance } from "../session-appearance.ts";

/** The two storages and the query, bound once where the page lives. */
export type Environment = {
  readonly storage: Storage;
  readonly persistent: Storage;
  readonly matchMedia: (query: string) => { readonly matches: boolean };
};

/** The page's own globals, taken as fields so nothing below reads them again. */
export type EnvironmentSource = {
  readonly sessionStorage: Storage;
  readonly localStorage: Storage;
  readonly matchMedia: (query: string) => { readonly matches: boolean };
};

export const environmentOf = (source: EnvironmentSource): Environment => ({
  storage: source.sessionStorage,
  persistent: source.localStorage,
  // A method taken off `window` loses its receiver, so the query is called
  // through the source rather than stored as a bare function.
  matchMedia: (query) => source.matchMedia(query),
});

/** The boot values: the display and the stored card, read once per load. */
export const bootOf = (
  environment: Environment,
  seed: AppearanceSeed | null,
): { readonly display: Display; readonly chrome: ChromeState } => ({
  display: readDisplay({
    storage: environment.storage,
    ...(seed === null ? {} : { configured: seed.code }),
  }),
  chrome: readChromeState({ storage: environment.storage }),
});

/** A session's four axes, resolved by the one shared rule. */
export const sessionAppearanceOf = (
  environment: Environment,
  session: SessionMessage,
): SessionAppearance =>
  sessionAppearance({
    session,
    storage: environment.storage,
    matchMedia: environment.matchMedia,
  });
