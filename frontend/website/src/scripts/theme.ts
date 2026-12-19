const key = "nook-site-theme";
const dark = "(prefers-color-scheme: dark)";

/** The theme on screen: the one picked, or the system's. */
export function shownTheme(): "light" | "dark" {
  const picked = document.documentElement.dataset["theme"];
  if (picked === "light" || picked === "dark") return picked;
  return matchMedia(dark).matches ? "dark" : "light";
}

function remember(theme: "light" | "dark") {
  try {
    // eslint-disable-next-line no-restricted-globals -- the theme choice only, no user data.
    localStorage.setItem(key, theme);
  } catch {
    // Not remembered (private window, blocked site data); it still applies.
  }
}

function render(button: HTMLButtonElement) {
  const theme = shownTheme();
  const next = theme === "dark" ? "light" : "dark";
  button.setAttribute("aria-label", `Switch to ${next}`);
  button.title = `Switch to ${next}`;
  // The icon shows where the button leads: a sun in dark, a moon in light.
  button.querySelector('[data-icon="sun"]')?.toggleAttribute("data-hidden", theme !== "dark");
  button.querySelector('[data-icon="moon"]')?.toggleAttribute("data-hidden", theme !== "light");
}

/** Wires every theme switch on the page. */
export function initThemeToggle() {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
    render(button);
    button.addEventListener("click", () => {
      const next = shownTheme() === "dark" ? "light" : "dark";
      const apply = () => {
        document.documentElement.dataset["theme"] = next;
        render(button);
      };
      remember(next);
      // The page crossfades into the other theme (off under reduced motion).
      if (typeof document.startViewTransition === "function") document.startViewTransition(apply);
      else apply();
    });
  }
  const renderAll = () => {
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) render(b);
  };
  matchMedia(dark).addEventListener("change", renderAll);
  // theme-init.js applied the stored theme again (another tab switched it,
  // or the page came back from the back/forward cache).
  document.addEventListener("nook-theme", renderAll);
}
