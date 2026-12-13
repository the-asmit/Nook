import { Button, CopyButton, InlineError, TextField } from "@nook/ui";
import { useMutation } from "@tanstack/react-query";
import { type SubmitEvent, useId, useState } from "react";

import { client, type Schemas, unwrap } from "../../api/client";
import { qrPath } from "../../lib/signin";

const quietZone = 4;

/** A QR code from the server's module rows, dark on light in every theme. */
export function QRCode({ rows, label }: { rows: string[]; label: string }) {
  const side = rows.length + 2 * quietZone;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${side} ${side}`}
      shapeRendering="crispEdges"
      className="size-44 shrink-0 rounded-md border border-line"
    >
      <rect width={side} height={side} className="fill-qr-light" />
      <path d={qrPath(rows, quietZone)} className="fill-qr-dark" />
    </svg>
  );
}

/** Starts a setup: a new secret on the server, replacing an unfinished one. */
export function useBeginTwoFactor() {
  return useMutation({ mutationFn: () => unwrap(client.POST("/api/v1/me/two-factor/setup")) });
}

/** Confirms the new secret with a code; the answer is the recovery codes. */
export function useEnableTwoFactor() {
  return useMutation({
    mutationFn: (code: string) =>
      unwrap(client.POST("/api/v1/me/two-factor/enable", { body: { code: code.replace(/\s/g, "") } })),
  });
}

type Enable = ReturnType<typeof useEnableTwoFactor>;

/**
 * The first step: scan the code (or type the key) into an authenticator
 * app, then confirm with a code from it (submitted with enable).
 */
export function ScanStep({
  setup,
  formId,
  enable,
}: {
  setup: Schemas["TwoFactorSetup"];
  formId: string;
  enable: Enable;
}) {
  const [code, setCode] = useState("");
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (code.trim()) enable.mutate(code);
  };
  return (
    <form id={formId} onSubmit={submit} className="space-y-5">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <QRCode rows={setup.qr} label="QR code for your authenticator app" />
        <div className="min-w-0 space-y-3 text-base text-secondary">
          <p>Scan the code with an authenticator app, such as 1Password, Google Authenticator or Authy.</p>
          <div>
            <p className="text-sm">Cannot scan it? Enter this key instead:</p>
            {/* The whole key, wrapped: it is there to be typed. */}
            <span className="mt-1 flex items-start gap-1">
              <code className="min-w-0 font-mono text-sm break-words text-fg">
                {setup.key.replace(/(.{4})/g, "$1 ").trim()}
              </code>
              <CopyButton value={setup.key} label="Copy the key" />
            </span>
          </div>
        </div>
      </div>
      <TextField
        label="Code from the app"
        hint="Six digits; a new one every 30 seconds"
        value={code}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={16}
        onChange={(e) => {
          setCode(e.target.value);
        }}
        required
      />
      <InlineError error={enable.error} />
    </form>
  );
}

/** The new recovery codes, shown once. */
export function RecoveryCodes({ codes }: { codes: string[] }) {
  const listId = useId();
  return (
    <div className="space-y-3">
      <p className="text-base text-secondary">
        Each code signs you in once if you lose your phone. Keep them somewhere safe, apart from your
        authenticator. They are shown only now.
      </p>
      <div className="flex items-start gap-2 rounded-md border border-line bg-raised p-3">
        <ul
          id={listId}
          aria-label="Recovery codes"
          className="grid flex-1 grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2"
        >
          {codes.map((c) => (
            <li key={c} className="font-mono text-sm text-fg">
              {c}
            </li>
          ))}
        </ul>
        <CopyButton value={codes.join("\n")} label="Copy all recovery codes" />
      </div>
    </div>
  );
}

/** The footer button that submits the scan step. */
export function EnableButton({ formId, enable }: { formId: string; enable: Enable }) {
  return (
    <Button type="submit" form={formId} variant="primary" loading={enable.isPending}>
      Turn on two-factor
    </Button>
  );
}
