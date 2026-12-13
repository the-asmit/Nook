import { Icon, Moon, Sun, Tooltip } from "@nook/ui";
import { useId, useSyncExternalStore } from "react";

import { usePreference } from "../../lib/preferences";

const dark = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
  const query = matchMedia(dark);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

/** The theme on screen: the chosen one, or the system's under "system". */
export function useShownTheme(): "light" | "dark" {
  const [theme] = usePreference("theme");
  const systemDark = useSyncExternalStore(subscribe, () => matchMedia(dark).matches);
  if (theme === "system") return systemDark ? "dark" : "light";
  return theme;
}

/**
 * The quick theme switch in the sidebar: one icon button that shows where
 * it goes (a sun in dark, a moon in light), turning one icon into the
 * other. The account menu keeps the full System, Light and Dark choice.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const shown = useShownTheme();
  const [, setTheme] = usePreference("theme");
  const tipId = useId();
  const next = shown === "dark" ? "light" : "dark";
  const label = `Switch to ${next}`;
  return (
    <Tooltip id={tipId} text={label}>
      <button
        type="button"
        aria-label={label}
        aria-describedby={tipId}
        onClick={() => {
          setTheme(next);
        }}
        className={`inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-secondary shadow-card transition-[color,background-color,border-color,transform] duration-150 hover:border-line-strong hover:bg-hover hover:text-fg active:scale-[0.94] active:duration-100 ${className}`}
      >
        <span className="nook-swap" aria-hidden="true">
          <span data-hidden={shown === "dark" ? undefined : true}>
            <Icon icon={Sun} />
          </span>
          <span data-hidden={shown === "light" ? undefined : true}>
            <Icon icon={Moon} />
          </span>
        </span>
      </button>
    </Tooltip>
  );
}
