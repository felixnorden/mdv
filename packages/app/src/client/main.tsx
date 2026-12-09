import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { normalizeSeed } from "../appearance-seed.ts";
import { App } from "./app.tsx";
import { resolveAppearance } from "./appearance.ts";
import { applyView, type View } from "./axes.ts";
import { bootView } from "./boot.ts";
import {
  handleContentClick,
  installImageFallback,
  installScrollableBlocks,
  type ControlDeps,
} from "./controls.ts";
import { readDisplay, toggleLineNumbers, withTheme } from "./display.ts";
import {
  closeChromeState,
  readChromeState,
  toggleChromeState,
  type ChromeState,
} from "./inspector-state.ts";
import {
  pageThemeOf,
  readStoredColorMode,
  setPageTheme,
  systemColorMode,
  toggleColorMode,
} from "./page-theme.ts";
import { THEME_MODE_KEY, headingOf, resolveSessionTheme, sheetLinks } from "./session.ts";
import { connectClient } from "./socket.ts";
import { announceStatus } from "./controls.ts";
import { exportedSentence } from "./export-copy.ts";
import {
  applyServerMessage,
  cancelExport,
  closeExport,
  connectionClosed,
  connectionOpened,
  emptyPreviewState,
  openExport,
  requestExport,
  type ExportFormat,
} from "./store.ts";
import { Specimen } from "./system/specimen.tsx";
import { syncThemeSheets } from "./theme-sheets.ts";
import { useCursorPlacement, useScrollAnchor } from "./scroll.ts";
import { setPreset } from "./view-presets.ts";
// The framework layers sit under the app rules; the app variables must still win.
// oxlint-disable-next-line import/no-unassigned-import
import "./daisyui.css";
// The KaTeX stylesheet ships the math fonts; the app variables must still win.
// oxlint-disable-next-line import/no-unassigned-import
import "katex/dist/katex.min.css";
// oxlint-disable-next-line import/no-unassigned-import
import "./styles.css";

declare global {
  interface Window {
    readonly __mdvAppearance?: unknown;
  }
}

const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("missing #root");

// The served page may carry the configured appearance, so the first frame is
// the reader's theme; without it the shipped pair paints and the first session
// frame repaints, which is the flash the seed removes.
const seed = normalizeSeed(window.__mdvAppearance);

// The head snippet already painted these attributes; boot resolves the same
// values for React state and stays the source of truth.
const booted = bootView({
  matchMedia: (query) => window.matchMedia(query),
  storage: window.sessionStorage,
  display: readDisplay({
    storage: window.sessionStorage,
    ...(seed === null ? {} : { configured: seed.code }),
  }),
  root: document.documentElement,
  seed,
});

// The stored code-theme sheets load from the head, so they are requested before
// the first frame. A choice updates them through the effect below.
syncThemeSheets(document, sheetLinks(booted.display, null));

const storage = (): Storage => window.sessionStorage;

const matchMedia = (query: string): { readonly matches: boolean } => window.matchMedia(query);

const Live = () => {
  const [state, setState] = useState(emptyPreviewState);
  const [display, setDisplay] = useState(() => booted.display);
  // The socket effect binds once, so the export send reads the live display here.
  const displayRef = useRef(display);
  const [slots, setSlots] = useState(() => booted.slots);
  const [view, setView] = useState<View>(() => booted.view);
  // The document is the task, so no card starts open. The toolbar buttons are
  // always visible, which keeps both cards discoverable.
  const [chrome, setChrome] = useState<ChromeState>(() =>
    readChromeState({ storage: storage(), defaultState: "nothing" }),
  );
  // One counter for the banner, counted on the close and reset by the same event
  // that resets the socket's delay: the first decoded message.
  const [reconnecting, setReconnecting] = useState<{ attempts: number } | null>(null);

  const container = useRef<HTMLElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // The socket effect fills this; the click effect reads it. One direction, no
  // reordering, and the click route still holds no socket.
  const sendLink = useRef<(href: string) => void>(() => {});
  // The export sheet's two wire intents; the socket effect fills them.
  const sendExport = useRef<(format: ExportFormat) => void>(() => {});
  const sendExportCancel = useRef<() => void>(() => {});
  const beginPatch = useScrollAnchor(container, state.lastSeq);
  useCursorPlacement(container, state.cursor, state.session, state.lastSeq);

  // The tab names the document, not the app. The toolbar keeps the same string.
  useEffect(() => {
    document.title = headingOf(state.session, state.title, state.fileName) ?? "Preview";
  }, [state.fileName, state.session, state.title]);

  const toggleSettings = (): void => {
    setChrome((current) => toggleChromeState(current, "settings", { storage: storage() }));
  };

  const toggleIssues = (): void => {
    setChrome((current) => toggleChromeState(current, "issues", { storage: storage() }));
  };

  const closeChrome = (): void => {
    setChrome(closeChromeState({ storage: storage() }));
  };

  // A ref updated in an effect keeps the socket's export send current without
  // writing during render, where React may discard the whole pass.
  useEffect(() => {
    displayRef.current = display;
  }, [display]);

  // The view is the one source of the four root attributes.
  useEffect(() => {
    applyView(view, document.documentElement);
  }, [view]);

  // The head owns the stylesheet links; React must not re-render them.
  useEffect(() => {
    syncThemeSheets(document, sheetLinks(display, state.session));
  }, [display, state.session]);

  // One rule resolves both axes: a configured member wins over a pick stamped
  // under another default, and the mode axis is resolved beside them.
  useEffect(() => {
    if (state.session === null) return;
    const page = {
      light: state.session.pageThemeLight ?? null,
      dark: state.session.pageThemeDark ?? null,
    };
    const code = {
      light: state.session.codeThemeLight ?? null,
      dark: state.session.codeThemeDark ?? null,
    };
    const appearance = resolveAppearance({ page, code, storage: storage() });
    const colorMode = resolveSessionTheme({
      configured: state.session.themeMode,
      stored: readStoredColorMode({ storage: storage() }),
      storedMode: storage().getItem(THEME_MODE_KEY),
      system: systemColorMode({ matchMedia }),
    });
    setSlots(appearance.page);
    setDisplay(readDisplay({ storage: storage(), configured: code }));
    setView((current) =>
      current.colorMode === colorMode && current.pageTheme === appearance.page[colorMode]
        ? current
        : { ...current, colorMode, pageTheme: appearance.page[colorMode] },
    );
  }, [state.session]);

  // The export sheet is modal, so the document behind it must not scroll.
  const sheetOpen = state.export.sheet;
  useEffect(() => {
    if (!sheetOpen) return undefined;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [sheetOpen]);

  useEffect(() => {
    const element = container.current;
    if (element === null) return undefined;

    const deps: ControlDeps = {
      clipboard: navigator.clipboard,
      location: window.location,
      status: status.current ?? { textContent: null },
      timers: {
        setTimeout: (callback, ms) => window.setTimeout(callback, ms),
        clearTimeout: (handle) => {
          if (typeof handle === "number") window.clearTimeout(handle);
        },
      },
      sendLink: (href) => sendLink.current(href),
    };
    const removeFallback = installImageFallback(element);
    const removeScrollables = installScrollableBlocks(element);
    const onClick = (event: MouseEvent): void => handleContentClick(event, deps);
    element.addEventListener("click", onClick);

    return () => {
      removeFallback();
      removeScrollables();
      element.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    const client = connectClient({
      onOpen: () => setState((current) => connectionOpened(current)),
      onClose: () => {
        setReconnecting((current) => ({ attempts: (current?.attempts ?? 0) + 1 }));
        setState((current) => connectionClosed(current));
      },
      onMessage: (message) => {
        setReconnecting(null);
        // Success is the one announced export frame; the bar never announces.
        if (message._tag === "exportResult" && message.outcome === "written") {
          announceStatus(
            {
              status: status.current ?? { textContent: null },
              timers: {
                setTimeout: (callback, ms) => window.setTimeout(callback, ms),
                clearTimeout: (handle) => {
                  if (typeof handle === "number") window.clearTimeout(handle);
                },
              },
            },
            exportedSentence(message.fileName),
          );
        }
        // A snapshot rebuilds everything, so only a patch has a usable anchor.
        if (message._tag === "patch") beginPatch();
        setState((current) => applyServerMessage(current, message));
      },
    });
    sendLink.current = (href) => client.send({ _tag: "link", href });
    sendExport.current = (format) =>
      client.send({
        _tag: "export",
        format,
        codeThemeLight: displayRef.current.light.id,
        codeThemeDark: displayRef.current.dark.id,
      });
    sendExportCancel.current = () => client.send({ _tag: "exportCancel" });
    // `pageshow` fires on the first load too; only a reported restore re-handshakes.
    const onPageShow = (event: PageTransitionEvent): void => {
      if (event.persisted) client.rehandshake();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      client.close();
    };
  }, [beginPatch]);

  return (
    <App
      state={state}
      display={display}
      chrome={chrome}
      onToggleSettings={toggleSettings}
      onToggleIssues={toggleIssues}
      onCloseChrome={closeChrome}
      onExportOpen={() => {
        if (chrome !== "nothing") closeChrome();
        setState((current) => openExport(current, current.session?.exportFormat ?? "pdf"));
      }}
      onExportFormatChange={(format) => setState((current) => openExport(current, format))}
      onExportDone={() => {
        const format = state.export.format;
        setState((current) => requestExport(current));
        sendExport.current(format);
      }}
      onExportDismiss={() => {
        if (state.export.cancelling) return;
        if (state.export.pending !== null) {
          setState((current) => cancelExport(current));
          sendExportCancel.current();
          return;
        }
        setState((current) => closeExport(current));
      }}
      containerRef={container}
      statusRef={status}
      reconnecting={reconnecting}
      mode={view.colorMode}
      pageTheme={view.pageTheme}
      presets={{ width: view.width, scale: view.scale }}
      onToggleLineNumbers={() =>
        setDisplay((current) => toggleLineNumbers(current, { storage: storage() }))
      }
      onThemeChange={(slot, id) =>
        setDisplay((current) =>
          withTheme(current, slot, id, {
            storage: storage(),
            configured:
              (slot === "light" ? state.session?.codeThemeLight : state.session?.codeThemeDark) ??
              null,
          }),
        )
      }
      onToggleMode={() => {
        const colorMode = toggleColorMode(view.colorMode, { storage: storage() });
        storage().setItem(THEME_MODE_KEY, state.session?.themeMode ?? "system");
        setView({ ...view, colorMode, pageTheme: pageThemeOf(slots, colorMode) });
      }}
      onPageThemeChange={(name) => {
        const session = state.session;
        const configured =
          (view.colorMode === "light" ? session?.pageThemeLight : session?.pageThemeDark) ?? null;
        const next = setPageTheme(slots, view.colorMode, name, {
          storage: storage(),
          configured,
        });
        if (next === slots) return;
        setSlots(next);
        setView({ ...view, pageTheme: pageThemeOf(next, view.colorMode) });
      }}
      onPresetChange={(axis, value) => {
        const next = setPreset({ width: view.width, scale: view.scale }, axis, value, {
          storage: storage(),
        });
        setView({ ...view, width: next.width, scale: next.scale });
      }}
    />
  );
};

// The specimen is a review surface, not a second app: no socket, no document.
const specimen = new URLSearchParams(window.location.search).has("specimen");
if (specimen) document.title = "mdv design system";

createRoot(rootElement).render(specimen ? <Specimen /> : <Live />);
