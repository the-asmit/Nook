// Applies the theme the visitor picked before the page paints, so a page
// never shows the other theme first. Without a choice the site follows the
// system. It runs again when the page comes back from the back/forward
// cache and when another tab switches the theme, so no open page keeps a
// stale one; the switches redraw on the "nook-theme" event.
(() => {
  const key = "nook-site-theme";
  const apply = () => {
    let theme = null;
    try {
      // eslint-disable-next-line no-restricted-globals -- the theme choice only, no user data.
      theme = localStorage.getItem(key);
    } catch {
      // Storage unavailable (private window, blocked site data): follow the system.
    }
    const root = document.documentElement;
    if (theme === "light" || theme === "dark") root.dataset.theme = theme;
    else delete root.dataset.theme;
    document.dispatchEvent(new Event("nook-theme"));
  };
  apply();
  addEventListener("pageshow", (e) => {
    if (e.persisted) apply();
  });
  addEventListener("storage", (e) => {
    if (e.key === key || e.key === null) apply();
  });
})();
