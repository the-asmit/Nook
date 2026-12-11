/**
 * The instance admin pages, one chunk that only admins need. The router
 * loads it on first use; the sidebar starts loading it on hover or focus
 * of an admin link, so the click itself rarely waits.
 */
export const loadAdminPages = () => import("../pages/admin");
