import { Button, Dialog, InlineError, TextField, useToast } from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type SubmitEvent, useId, useState } from "react";

import { client, unwrap } from "../../api/client";
import { keys } from "../../lib/queries";

// The server's rules (internal/password): length only, plus a list of
// common passwords it checks itself.
const minLength = 12;
const maxLength = 128;
const hint = `At least ${minLength} characters. A few unrelated words are easy to remember and hard to guess.`;

/** The new password twice; mismatch is reported before anything is sent. */
function NewPassword({
  value,
  again,
  onChange,
  onAgain,
  label = "New password",
}: {
  value: string;
  again: string;
  onChange: (v: string) => void;
  onAgain: (v: string) => void;
  label?: string;
}) {
  const mismatch = again !== "" && again !== value;
  return (
    <>
      <TextField
        label={label}
        hint={hint}
        type="password"
        autoComplete="new-password"
        minLength={minLength}
        maxLength={maxLength}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        required
      />
      <TextField
        label="Repeat it"
        type="password"
        autoComplete="new-password"
        maxLength={maxLength}
        value={again}
        error={mismatch ? "The two passwords are not the same" : undefined}
        onChange={(e) => {
          onAgain(e.target.value);
        }}
        required
      />
    </>
  );
}

/** Adds a password to an account that signs in with providers only. */
export function AddPasswordDialog({ email, onClose }: { email: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const formId = useId();
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const add = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/me/password", { body: { password: pw } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.signIn });
      notify("Password added");
      onClose();
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (pw.length >= minLength && pw === again) add.mutate();
  };
  return (
    <Dialog
      title="Add a password"
      description={`Then you can also sign in with ${email} and this password.`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" form={formId} variant="primary" loading={add.isPending}>
            Add password
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <NewPassword label="Password" value={pw} again={again} onChange={setPw} onAgain={setAgain} />
        <InlineError error={add.error} />
      </form>
    </Dialog>
  );
}

/**
 * Changes the password. It needs the current one, keeps this session and
 * signs out every other.
 */
export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const notify = useToast();
  const formId = useId();
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const change = useMutation({
    mutationFn: () => unwrap(client.PUT("/api/v1/me/password", { body: { current, new: pw } })),
    onSuccess: () => {
      notify("Password changed. Your other sessions were signed out.");
      onClose();
    },
  });
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (current !== "" && pw.length >= minLength && pw === again) change.mutate();
  };
  return (
    <Dialog
      title="Change your password"
      description="Every other browser where you are signed in is signed out."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" form={formId} variant="primary" loading={change.isPending}>
            Change password
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          maxLength={maxLength}
          value={current}
          onChange={(e) => {
            setCurrent(e.target.value);
          }}
          required
        />
        <NewPassword value={pw} again={again} onChange={setPw} onAgain={setAgain} />
        <InlineError error={change.error} />
      </form>
    </Dialog>
  );
}
