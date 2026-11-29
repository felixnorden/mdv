import type { ExportStage } from "@mdv/core/protocol";

import { stageSentence } from "./export-copy.ts";
import type { ExportFormat } from "./store.ts";
import { Sheet } from "./system/chrome.tsx";
import { Button, Segmented } from "./system/controls.tsx";
import { Progress, percentageOf } from "./system/progress.tsx";

/** The destination's base name: the displayed stem plus the chosen extension. */
export const destinationLine = (input: {
  readonly fileName: string;
  readonly format: ExportFormat;
}): string => {
  const dot = input.fileName.lastIndexOf(".");
  const stem = dot <= 0 ? input.fileName : input.fileName.slice(0, dot);
  return `${stem}.${input.format}`;
};

const STARTING = "Starting…";

const stageText = (stage: ExportStage | null): string =>
  stage === null ? STARTING : stageSentence(stage);

export type ExportSheetProps = {
  /** The page uses the one id its trigger names; the specimen gives each a distinct one. */
  readonly id?: string;
  /** False in the specimen, where no page sits behind the sheet. */
  readonly scrim?: boolean;
  readonly open: boolean;
  readonly format: ExportFormat;
  /** The displayed name only; the page never learns a destination path. */
  readonly fileName: string | null;
  /** The body: the idle format form, or the running bar. */
  readonly pending: boolean;
  /** Between a cancel press and its frame: Done, Cancel and the dismissals wait. */
  readonly cancelling: boolean;
  readonly progress: { readonly stage: ExportStage; readonly fraction: number } | null;
  readonly onFormatChange: (format: ExportFormat) => void;
  readonly onDone: () => void;
  /** Escape, Close, the scrim and the idle Cancel all land here. */
  readonly onDismiss: () => void;
};

/**
 * One scoped task in the system's sheet: the format pair and the derived
 * destination when idle, one determinate bar and the stage while running. It
 * renders no live region: success is announced by the shell's one seam.
 */
export const ExportSheet = ({
  id = "preview-export",
  scrim = true,
  open,
  format,
  fileName,
  pending,
  cancelling,
  progress,
  onFormatChange,
  onDone,
  onDismiss,
}: ExportSheetProps) => (
  <Sheet
    id={id}
    title="Export"
    open={open}
    scrim={scrim}
    onDismiss={cancelling ? () => undefined : onDismiss}
    returnFocusTo="[data-export-toggle]"
    className="mdv-export"
    headClassName="mdv-export__head"
    headingClassName="mdv-export__title"
    closeClassName="mdv-export__close"
  >
    {pending ? (
      <div className="mdv-export__body mdv-export__body--running">
        <Progress
          label="Export"
          valueText={stageText(progress?.stage ?? null)}
          percentage={progress === null ? 0 : percentageOf(progress.fraction)}
        />
        <p className="mdv-export__stage">{stageText(progress?.stage ?? null)}</p>
        <div className="mdv-export__actions">
          <Button
            variant="secondary"
            onClick={cancelling ? () => undefined : onDismiss}
            disabled={cancelling}
          >
            Cancel
          </Button>
        </div>
      </div>
    ) : (
      <div className="mdv-export__body mdv-export__body--idle">
        <Segmented
          label="Format"
          value={format}
          options={[
            { value: "pdf", label: "PDF" },
            { value: "html", label: "HTML" },
          ]}
          onChange={(value) => onFormatChange(value === "html" ? "html" : "pdf")}
          disabled={cancelling}
        />
        <p className="mdv-export__destination" aria-label="Destination">
          {fileName === null ? "" : destinationLine({ fileName, format })}
        </p>
        <div className="mdv-export__actions">
          <Button
            variant="secondary"
            onClick={cancelling ? () => undefined : onDismiss}
            disabled={cancelling}
          >
            Cancel
          </Button>
          <Button variant="primary" onClick={onDone} disabled={cancelling}>
            Done
          </Button>
        </div>
      </div>
    )}
  </Sheet>
);
