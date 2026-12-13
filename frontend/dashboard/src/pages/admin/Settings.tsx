import {
  Button,
  Checkbox,
  ErrorState,
  InlineError,
  PageHeader,
  Panel,
  SkeletonPanel,
  Tag,
  useToast,
} from "@nook/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";

type Settings = Schemas["SignInSettings"];

/** The form, starting from the saved settings. */
function SettingsForm({ saved }: { saved: Settings }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [form, setForm] = useState(saved);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        client.PUT("/api/v1/admin/settings", {
          // Only the switches: the methods come from the server's configuration.
          body: { open_signup: form.open_signup, require_two_factor: form.require_two_factor },
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(keys.settings, data);
      notify("Settings saved");
    },
  });
  const changed =
    form.open_signup !== saved.open_signup || form.require_two_factor !== saved.require_two_factor;
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (changed) save.mutate();
  };
  return (
    <form onSubmit={submit}>
      <Panel title="Accounts and sign-in">
        <div className="space-y-5">
          <Checkbox
            label="Open sign-up"
            description="Anyone with a verified email address can create an account. When off, only people with an invitation, an allowed email domain or a bootstrap admin address can."
            checked={form.open_signup}
            onChange={(e) => {
              setForm({ ...form, open_signup: e.target.checked });
            }}
          />
          <Checkbox
            label="Require two-factor for password accounts"
            description="Accounts that sign in with a password must set up two-factor at their next sign-in before they can do anything else. Google, GitHub and single sign-on accounts are not affected."
            checked={form.require_two_factor}
            onChange={(e) => {
              setForm({ ...form, require_two_factor: e.target.checked });
            }}
          />
          <InlineError error={save.error} />
          <div className="flex justify-end gap-2">
            <Button
              disabled={!changed}
              onClick={() => {
                setForm(saved);
              }}
            >
              Reset
            </Button>
            <Button type="submit" variant="primary" loading={save.isPending} disabled={!changed}>
              Save settings
            </Button>
          </div>
        </div>
      </Panel>
    </form>
  );
}

/** The sign-in methods the installation offers: set in its configuration, shown here. */
function MethodsPanel({ methods }: { methods: Settings["methods"] }) {
  return (
    <Panel
      title="Sign-in methods"
      description="Set with NOOK_AUTH_METHODS in the server's configuration; a change takes effect when the server restarts."
    >
      {methods.length === 0 ? (
        <p className="text-base text-secondary">None.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label="Enabled sign-in methods">
          {methods.map((m) => (
            <li key={m.method}>
              <Tag>{m.label}</Tag>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Installation-wide settings an admin can change at runtime. */
export function AdminSettings() {
  const settings = useQuery({
    queryKey: keys.settings,
    queryFn: () => unwrap(client.GET("/api/v1/admin/settings")),
  });
  return (
    <>
      <PageHeader
        title="Sign-in settings"
        description="Who can create an account and how password accounts sign in. Changes apply at once and are audited."
      />
      {settings.isPending ? (
        <SkeletonPanel label="Loading settings" />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      ) : (
        <div className="space-y-6">
          <MethodsPanel methods={settings.data.methods} />
          {/* Keyed by the saved values, so the form restarts from them after a save. */}
          <SettingsForm
            key={`${settings.data.open_signup}-${settings.data.require_two_factor}`}
            saved={settings.data}
          />
        </div>
      )}
    </>
  );
}
