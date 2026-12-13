import { Icon, LogOut, Menu, Monitor, Moon, Spinner, Sun, useToast } from "@nook/ui";

import { usePreference } from "../../lib/preferences";
import { useSession, useSignOut } from "../../lib/session";
import { useServerInfo, versionLabel } from "../../lib/version";
import { ThemeToggle } from "./ThemeToggle";

/** Two letters for the avatar fallback: "Alice Smith" becomes "AS". */
export function initials(name: string, email: string): string {
  const parts = (name.trim() || email).split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/**
 * The signed-in user: profile, theme and the installation's version, with
 * signing out beside it.
 */
export function AccountMenu({ collapsed }: { collapsed: boolean }) {
  const signOut = useSignOut();
  const notify = useToast();
  const me = useSession();
  const server = useServerInfo();
  const [theme, setTheme] = usePreference("theme");
  const avatar = me.user.avatar_url.startsWith("https://") ? me.user.avatar_url : "";
  return (
    <div className={`flex gap-1.5 ${collapsed ? "flex-col items-center" : "items-center"}`}>
      <div className="min-w-0 flex-1">
        <Menu
          label="Account"
          side="top"
          align="start"
          menuClassName="w-64"
          buttonClassName={`flex w-full items-center gap-2.5 rounded-md text-left transition-colors duration-150 hover:bg-hover ${
            collapsed ? "size-9 justify-center" : "h-12 px-2"
          }`}
          items={[
            { kind: "heading", label: me.user.email },
            { kind: "link", to: "/account", label: "Profile and API tokens" },
            { kind: "separator" },
            {
              kind: "segmented",
              label: "Theme",
              options: [
                { value: "system", label: "System", icon: <Icon icon={Monitor} /> },
                { value: "light", label: "Light", icon: <Icon icon={Sun} /> },
                { value: "dark", label: "Dark", icon: <Icon icon={Moon} /> },
              ],
              value: theme,
              onChange: (value) => {
                setTheme(value === "light" || value === "dark" ? value : "system");
              },
            },
            ...(server.data
              ? [
                  { kind: "separator" as const },
                  {
                    kind: "heading" as const,
                    label: versionLabel(server.data),
                  },
                ]
              : []),
          ]}
          button={
            <>
              {avatar ? (
                <img src={avatar} alt="" className="size-7 rounded-full" referrerPolicy="no-referrer" />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-xs font-semibold text-secondary"
                >
                  {initials(me.user.name, me.user.email)}
                </span>
              )}
              {collapsed ? null : (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-fg">{me.user.name || me.user.email}</span>
                  <span className="block truncate text-xs text-muted">{me.user.email}</span>
                </span>
              )}
            </>
          }
        />
      </div>
      <ThemeToggle />
      <button
        type="button"
        onClick={() => {
          signOut.mutate(undefined, {
            onError: (e) => {
              notify(`You are still signed in: ${e.message}. Try again.`, "danger");
            },
          });
        }}
        disabled={signOut.isPending}
        aria-label="Sign out"
        title="Sign out"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-bad/30 bg-bad-surface text-bad transition-colors hover:bg-bad hover:text-bad-fg"
      >
        {signOut.isPending ? <Spinner /> : <Icon icon={LogOut} />}
      </button>
    </div>
  );
}
