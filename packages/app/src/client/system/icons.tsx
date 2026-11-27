import type { ReactNode, SVGProps } from "react";

/** The system's glyphs. One stroke weight, one 16px box, no emoji. */

type IconProps = SVGProps<SVGSVGElement>;

const IconFrame = ({ children, ...rest }: { readonly children: ReactNode } & IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    {children}
  </svg>
);

/** A panel and the page beside it: the inspector toggle. */
export const PanelIcon = () => (
  <IconFrame>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16" />
  </IconFrame>
);

export const SunIcon = (props: IconProps) => (
  <IconFrame {...props}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </IconFrame>
);

export const MoonIcon = (props: IconProps) => (
  <IconFrame {...props}>
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
  </IconFrame>
);

export const HashIcon = () => (
  <IconFrame>
    <path d="M9 3 7 21M17 3l-2 18M3 9h18M2 15h18" />
  </IconFrame>
);

export const CloseIcon = () => (
  <IconFrame>
    <path d="M6 6l12 12M18 6 6 18" />
  </IconFrame>
);

/** A chevron pointing down: a dropdown's disclosure. */
export const ChevronIcon = () => (
  <IconFrame>
    <path d="m6 9 6 6 6-6" />
  </IconFrame>
);

/** Two offset sheets: copy the block's payload. */
export const CopyIcon = (props: IconProps) => (
  <IconFrame {...props}>
    <rect x="9" y="9" width="12" height="12" rx="2.5" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </IconFrame>
);

/** The confirmation that follows a copy. */
export const CheckIcon = (props: IconProps) => (
  <IconFrame {...props}>
    <path d="M20 6 9 17l-5-5" />
  </IconFrame>
);

/** A ringed exclamation: the copy control could not write. */
export const AlertIcon = (props: IconProps) => (
  <IconFrame {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16h.01" />
  </IconFrame>
);

/** Three rules with leading ticks: the outline rail. */
export const ListIcon = () => (
  <IconFrame>
    <path d="M4 6h.01M4 12h.01M4 18h.01M8 6h12M8 12h12M8 18h12" />
  </IconFrame>
);

/** Three rules of increasing length: a width preset as a picture. */
export const WidthGlyph = ({ lines }: { readonly lines: readonly [number, number, number] }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
    {lines.map((width, index) => (
      <rect
        key={index}
        x={(16 - width) / 2}
        y={4 + index * 4}
        width={width}
        height="1.5"
        rx="0.75"
      />
    ))}
  </svg>
);
