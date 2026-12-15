// Applies the theme the visitor picked before the page paints, so a dark
// page never flashes light. Without a choice the site follows the system.
try {
  // eslint-disable-next-line no-restricted-globals -- the theme choice only, no user data.
  const theme = localStorage.getItem("nook-site-theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
  // Storage unavailable (private window, blocked site data): follow the system.
}
