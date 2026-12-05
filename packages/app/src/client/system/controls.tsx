import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from "react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { cx } from "./cx";
import { ChevronIcon } from "./icons";

export type ButtonVariant = "primary" | "secondary" | "plain" | "destructive";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly variant?: ButtonVariant;
  readonly size?: "md" | "sm";
};

/**
 * One button recipe, four roles. The visual size is 32–36px; an icon button
 * carries a 44px hit region through its own class. HIG: one prominent button
 * per view, style rather than size carries the hierarchy.
 */
export const Button = ({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...rest
}: ButtonProps) => (
  <button
    type={type}
    className={cx(
      "mdv-button",
      `mdv-button--${variant}`,
      size === "sm" && "mdv-button--sm",
      className,
    )}
    {...rest}
  />
);

export type IconButtonProps = Omit<ButtonProps, "children" | "aria-label"> & {
  /** The accessible name; an icon button has no visible text. */
  readonly label: string;
  /** Present for a toggle; absent for a plain action. */
  readonly pressed?: boolean;
  /** The native tooltip pointer users see. */
  readonly title?: string;
  readonly children: ReactNode;
};

/** An icon-only control: the name comes from `aria-label` alone. */
export const IconButton = ({
  label,
  pressed,
  title,
  className,
  variant = "plain",
  ...rest
}: IconButtonProps) => (
  <Button
    variant={variant}
    aria-label={label}
    aria-pressed={pressed}
    title={title}
    className={cx("mdv-button--icon", className)}
    {...rest}
  />
);

export type SegmentedOption = {
  readonly value: string;
  /** The accessible name of the segment. */
  readonly label: string;
  /** What the segment shows; the label when omitted. */
  readonly content?: ReactNode;
};

export type SegmentedProps = {
  /** The visible field label; it also names the group. */
  readonly label: string;
  readonly value: string;
  readonly options: readonly SegmentedOption[];
  readonly onChange: (value: string) => void;
  readonly dataAttributes?: Readonly<Record<string, string>>;
  readonly disabled?: boolean;
};

/**
 * One choice among closely related values, all visible. The fieldset names the
 * group; each segment is a pressed button, so no keyboard model is invented.
 */
export const Segmented = ({
  label,
  value,
  options,
  onChange,
  dataAttributes,
  disabled = false,
}: SegmentedProps) => (
  <fieldset className="mdv-field">
    <legend className="mdv-field__label">{label}</legend>
    <div className="mdv-segmented" {...dataAttributes}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="mdv-segment"
          aria-label={option.label}
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          <span className="preview-preset-glyph" aria-hidden="true">
            {option.content ?? option.label}
          </span>
        </button>
      ))}
    </div>
  </fieldset>
);

export type DropdownOption = {
  readonly value: string;
  readonly label: string;
};

export type DropdownProps = {
  /** The visible field label; it names the trigger and the listbox. */
  readonly label: string;
  readonly value: string;
  readonly options: readonly DropdownOption[];
  readonly onChange: (value: string) => void;
  readonly dataAttributes?: Readonly<Record<string, string>>;
  readonly disabled?: boolean;
};

/** The visual gap between the trigger and its list, matching `--space-1`. */
const LIST_GAP = 4;

/**
 * One closed trigger and one listbox, always in the DOM. The panel scrolls, so
 * an open list is fixed to the trigger's rect; while closed it is `hidden`,
 * which keeps `aria-controls` resolvable and the DOM inert.
 */
export const Dropdown = ({
  label,
  value,
  options,
  onChange,
  dataAttributes,
  disabled = false,
}: DropdownProps) => {
  const labelId = useId();
  const valueId = useId();
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );
  const [active, setActive] = useState(0);

  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const current = options[selected];

  const place = useCallback((): void => {
    const node = trigger.current;
    if (node === null) return;
    const rect = node.getBoundingClientRect();
    setPlacement({ top: rect.bottom + LIST_GAP, left: rect.left, width: rect.width });
  }, []);

  const close = useCallback((returnFocus: boolean): void => {
    setOpen(false);
    setPlacement(null);
    if (returnFocus) trigger.current?.focus();
  }, []);

  const openAt = useCallback(
    (index: number): void => {
      setActive(index);
      place();
      setOpen(true);
    },
    [place],
  );

  const choose = useCallback(
    (index: number): void => {
      const option = options[index];
      if (option === undefined) return;
      if (option.value !== value) onChange(option.value);
      close(true);
    },
    [close, onChange, options, value],
  );

  // An open list owns the page: outside clicks close it, and it follows its trigger.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (list.current?.contains(target) === true || trigger.current?.contains(target) === true) {
        return;
      }
      close(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [close, open, place]);

  // Focus moves into the list, and the active option stays visible.
  useEffect(() => {
    if (open) list.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${String(active)}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId, open]);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    openAt(selected);
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const last = options.length - 1;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, last));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(last);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab") {
      close(false);
    }
  };

  return (
    <div className="mdv-field mdv-dropdown" data-dropdown={label}>
      <span className="mdv-field__label" id={labelId}>
        {label}
      </span>
      <button
        ref={trigger}
        type="button"
        id={`${listId}-trigger`}
        className="mdv-dropdown__trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-describedby={valueId}
        data-value={value}
        disabled={disabled}
        {...dataAttributes}
        onClick={() => {
          if (open) close(true);
          else openAt(selected);
        }}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="mdv-dropdown__value" id={valueId}>
          {current?.label ?? ""}
        </span>
        <ChevronIcon />
      </button>
      <div
        ref={list}
        id={listId}
        className="mdv-dropdown__popup"
        role="listbox"
        aria-labelledby={labelId}
        aria-activedescendant={`${listId}-${String(active)}`}
        tabIndex={-1}
        hidden={!open}
        style={placement ?? undefined}
        onKeyDown={onListKeyDown}
      >
        {options.map((option, index) => (
          <div
            key={option.value}
            id={`${listId}-${String(index)}`}
            role="option"
            aria-selected={option.value === value}
            data-active={index === active ? "true" : undefined}
            data-option-value={option.value}
            className="mdv-dropdown__option"
            onPointerEnter={() => setActive(index)}
            onClick={() => choose(index)}
          >
            {option.label}
          </div>
        ))}
      </div>
    </div>
  );
};

export type GroupProps = {
  readonly title: string;
  /** Heading rank under the surface's own title. The inspector panel is h2. */
  readonly level?: 2 | 3 | 4;
  readonly children: ReactNode;
};

const GROUP_HEADINGS = { 2: "h2", 3: "h3", 4: "h4" } as const;

/** One titled area of effect in the inspector. */
export const Group = ({ title, level = 3, children }: GroupProps) => {
  const id = useId();
  const Heading = GROUP_HEADINGS[level];

  return (
    <section className="mdv-inspector__group" aria-labelledby={id}>
      <Heading className="mdv-inspector__group-title" id={id}>
        {title}
      </Heading>
      {children}
    </section>
  );
};

export type SwitchProps = {
  /** The setting's name; the row shows it beside the switch. */
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly description?: string;
  readonly disabled?: boolean;
};

/** An on/off setting in a list row: the HIG switch, not an icon toggle. */
export const Switch = ({
  label,
  checked,
  onChange,
  description,
  disabled = false,
}: SwitchProps) => {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;

  return (
    <div className="mdv-field mdv-inspector__row">
      <span className="mdv-field">
        <label className="mdv-inspector__title" htmlFor={id} id={labelId}>
          {label}
        </label>
        {description === undefined ? null : (
          <span className="mdv-inspector__description" id={descriptionId}>
            {description}
          </span>
        )}
      </span>
      <button
        type="button"
        id={id}
        role="switch"
        className="mdv-switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
};

/** A decorative count beside an action's accessible name. The raw total, no cap. */
export const CountBadge = ({ count }: { readonly count: number }) =>
  count === 0 ? null : (
    <span className="mdv-badge" aria-hidden="true">
      {count}
    </span>
  );
