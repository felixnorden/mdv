import type { CSSProperties } from "react";

type ProgressStyle = CSSProperties & { readonly "--progress": string };

const styleOf = (percentage: number): ProgressStyle => ({
  "--progress": `${percentage}%`,
});

export type ProgressProps = {
  /** The accessible name of the bar. */
  readonly label: string;
  /** The stage sentence; announced as the bar's value text, never as a live region. */
  readonly valueText: string;
  /** Whole percent, 0–100. */
  readonly percentage: number;
};

/**
 * One determinate bar. It carries no live region: progress is not news, and a
 * screen reader would read every frame. The stage is the bar's value text.
 */
export const Progress = ({ label, valueText, percentage }: ProgressProps) => (
  <div
    className="mdv-progress"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={percentage}
    aria-valuetext={valueText}
    style={styleOf(percentage)}
  >
    <span />
  </div>
);

/** Clamp one fraction to a whole percent, so the element's value is an integer. */
export const percentageOf = (fraction: number): number =>
  Math.round(Math.min(1, Math.max(0, fraction)) * 100);
