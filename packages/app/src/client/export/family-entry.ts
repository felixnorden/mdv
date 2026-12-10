// Deep import: the barrel would also pull the renderer's shiki, KaTeX, and
// markdown-it into every family bundle, which the export frame must parse.
import { translateFence, translatedOrSource } from "@mdv/core/diagram/translate";

import { realEngine } from "../diagram/engine.ts";
import type { DiagramModule } from "../diagram/loader.ts";
import { sanitizeSvg } from "../diagram/sanitize.ts";

type Draw = (source: string, idPrefix: string, syntax: string) => string;

declare global {
  interface Window {
    __mdvDraw?: Record<string, Draw>;
  }
}

/**
 * The exported file's drawing glue: one family module, registered once, exposed
 * as a synchronous draw that returns sanitized markup. It reuses the preview's
 * engine and sanitiser, so a drawing cannot differ between the page and the file.
 */
export const installFamily = (family: string, module: DiagramModule): void => {
  realEngine.register(module.default);
  const store = (window.__mdvDraw ??= {});
  store[family] = (source, idPrefix, syntax) => {
    const translation = translateFence({ syntax, source });
    const translated = translatedOrSource(translation, source);
    const markup = sanitizeSvg(realEngine.render(translated, { idPrefix, links: false }).svg);
    if (markup === null) throw new Error(`the ${family} drawing was sanitized away`);
    return markup;
  };
};
