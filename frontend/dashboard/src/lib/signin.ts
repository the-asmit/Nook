import type { Schemas } from "../api/client";

/** A sign-in method as people read it. */
export type Method = Schemas["SignInMethod"]["method"];

const names: Record<Method, string> = {
  password: "Email and password",
  google: "Google",
  github: "GitHub",
  oidc: "Single sign-on",
};

/**
 * The name of a sign-in method: the installation's own label for its
 * single sign-on provider when it is known.
 */
export function methodName(method: Method, providers: Schemas["SignIn"]["providers"] = []): string {
  if (method === "oidc") return providers.find((p) => p.method === "oidc")?.label ?? names.oidc;
  return names[method];
}

/** The short names of the methods an account has, for a table cell. */
export function methodList(methods: Method[]): string {
  if (methods.length === 0) return "None";
  return methods.map((m) => (m === "password" ? "Password" : names[m])).join(", ");
}

/**
 * Where to sign in again for changes that need a recent sign-in, coming
 * back to path.
 */
export function reauthURL(path: string): string {
  return `/signin?${new URLSearchParams({ notice: "reauth", return_to: path }).toString()}`;
}

/**
 * Whether changes that need a recent sign-in can be made at now (the
 * server's answer, which expires).
 */
export function signedInRecently(info: Schemas["SignIn"], now: number): boolean {
  return info.recent_sign_in && Date.parse(info.recent_until) > now;
}

/** The QR code's dark modules as one SVG path, offset by the quiet zone. */
export function qrPath(rows: string[], quiet: number): string {
  let d = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === "1") d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }
  });
  return d;
}
