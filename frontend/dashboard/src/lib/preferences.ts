import { useCallback, useSyncExternalStore } from "react";

/**
 * UI preferences, the only things the dashboard keeps in the browser: the
 * theme and whether the sidebar is collapsed. Never tokens, never user
 * data. Storage can be unavailable (private windows, blocked site data), so
 * every access falls back to the default.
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

function read<K extends keyof Preferences>(key: K): Preferences[K] {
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
  if (key === "theme") applyTheme(value as Preferences["theme"]);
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
