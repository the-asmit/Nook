import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "danger-outline";
type Size = "sm" | "md";

// One accent fill, for the screen's primary action; everything else is a
// quiet surface. Danger is reserved for confirming a destructive action.
const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover border border-transparent",
  secondary: "bg-surface text-fg border border-line-strong hover:bg-hover",
  ghost: "text-secondary border border-transparent hover:bg-hover hover:text-fg",
  danger: "bg-bad text-bad-fg border border-transparent hover:brightness-95",
  // A destructive action that opens a confirmation (row actions): outlined
  // like secondary, in the status color, so it reads as dangerous without
  // competing with the screen's primary action.
  "danger-outline": "bg-surface text-bad border border-line-strong hover:bg-bad-surface hover:border-bad",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 gap-1.5",
  md: "h-9 px-3.5 gap-2",
};

const base =
  "inline-flex shrink-0 items-center justify-center rounded-md text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color] duration-150 ease-out";

/** The classes of a button, for router links that should look like one. */
export function buttonClass(variant: Variant = "secondary", size: Size = "md"): string {
  return `${base} ${variants[variant]} ${sizes[size]}`;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and disables the button while an action runs. */
  loading?: boolean;
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** A button; type="button" unless it submits a form explicitly. */
export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      className={`${buttonClass(variant, size)} disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...rest}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}

/** A link that looks like a button (for opening an app in a new tab). */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  icon,
  className = "",
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size; icon?: ReactNode }) {
  return (
    <a className={`${buttonClass(variant, size)} ${className}`} {...rest}>
      {children}
      {icon}
    </a>
  );
}

/**
 * A square button holding one icon. The label is required: it is what
 * screen readers announce and the tooltip shows.
 */
export function IconButton({
  label,
  children,
  className = "",
  ref,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-hover hover:text-fg ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/** A small spinner, only while something really is in progress. */
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-3.5 animate-spin rounded-full border-[1.5px] border-current border-r-transparent ${className}`}
    />
  );
}
