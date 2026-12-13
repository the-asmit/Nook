import { useCallback, useSyncExternalStore } from "react";

/**
 * UI preferences, the only things the dashboard keeps in the browser: the
 * theme and whether the sidebar is collapsed. Never tokens, never user
 * data. Storage can be unavailable (private windows, blocked site data), so
 * every access falls back to the default. The theme is also kept in the
 * nook_theme cookie, which the server-rendered pages read and their theme
 * link sets (internal/server/web/theme.go), so both agree.
 */
interface Preferences {
  theme: "system" | "light" | "dark";
  sidebar: "expanded" | "collapsed";
}

const defaults: Preferences = { theme: "system", sidebar: "expanded" };
const allowed: { [K in keyof Preferences]: readonly Preferences[K][] } = {
  theme: ["system", "light", "dark"],
  sidebar: ["expanded", "collapsed"],
};

const themeCookie = "nook_theme";

/** The theme the server-rendered pages remembered, if any. */
function cookieTheme(): Preferences["theme"] | null {
  // eslint-disable-next-line no-restricted-properties -- UI preferences only (see above).
  const match = /(?:^|;\s*)nook_theme=(light|dark)(?:;|$)/.exec(document.cookie);
  return (match?.[1] as "light" | "dark" | undefined) ?? null;
}

function writeThemeCookie(theme: Preferences["theme"]) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  const value = theme === "system" ? "=; Max-Age=0" : `=${theme}; Max-Age=31536000`;
  // eslint-disable-next-line no-restricted-properties -- UI preferences only (see above).
  document.cookie = `${themeCookie}${value}; Path=/; SameSite=Lax${secure}`;
}

function read<K extends keyof Preferences>(key: K): Preferences[K] {
  if (key === "theme") {
    const fromCookie = cookieTheme();
    if (fromCookie) return fromCookie as Preferences[K];
  }
  try {
    // eslint-disable-next-line no-restricted-globals -- UI preferences only (see above).
    const value = localStorage.getItem(`nook.${key}`) as Preferences[K] | null;
    return value !== null && allowed[key].includes(value) ? value : defaults[key];
  } catch {
    return defaults[key];
  }
}

function write<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  try {
    // eslint-disable-next-line no-restricted-globals -- UI preferences only (see above).
    localStorage.setItem(`nook.${key}`, value);
  } catch {
    // Not remembered; it still applies to this page.
  }
}

/** Applies a theme: "system" follows the operating system. */
export function applyTheme(theme: Preferences["theme"]) {
  if (theme === "system") delete document.documentElement.dataset["theme"];
  else document.documentElement.dataset["theme"] = theme;
}

/** Applies the remembered theme before the first render. */
export function applyStoredTheme() {
  applyTheme(read("theme"));
}

// One copy shared by every component, so the sidebar's menu and the
// command palette always agree on the current theme.
const current: Partial<Preferences> = {};
const listeners = new Set<() => void>();

function get<K extends keyof Preferences>(key: K): Preferences[K] {
  return (current[key] ??= read(key));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes, remembers and applies a UI preference. */
export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  current[key] = value;
  write(key, value);
  if (key === "theme") writeThemeCookie(value as Preferences["theme"]);
  if (key === "theme") {
    const apply = () => {
      applyTheme(value as Preferences["theme"]);
    };
    // The page crossfades into the new theme (View Transitions; the CSS
    // turns it off under reduced motion).
    if (typeof document.startViewTransition === "function") document.startViewTransition(apply);
    else apply();
  }
  for (const l of listeners) l();
}

/** A remembered UI preference and its setter. */
export function usePreference<K extends keyof Preferences>(key: K) {
  const value = useSyncExternalStore(subscribe, () => get(key));
  const set = useCallback(
    (v: Preferences[K]) => {
      setPreference(key, v);
    },
    [key],
  );
  return [value, set] as const;
}
