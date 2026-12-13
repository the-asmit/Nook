import { createHmac } from "node:crypto";

import { mailpitURL } from "./env";

interface Found {
  messages: { ID: string }[];
}

/**
 * Waits for the newest email to address whose subject contains subject,
 * through Mailpit's API, and returns its text.
 */
export async function waitForMail(address: string, subject: string, timeoutMs = 30_000): Promise<string> {
  const query = `to:"${address}" subject:"${subject}"`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await fetch(`${mailpitURL}/api/v1/search?query=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error(`Mailpit search: ${res.status}`);
    const found = (await res.json()) as Found;
    const id = found.messages[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${mailpitURL}/api/v1/message/${id}`)).json()) as { Text: string };
      return message.Text;
    }
    if (Date.now() > deadline) throw new Error(`no email to ${address} about "${subject}"`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** The first link to path in an email's text. */
export function linkIn(text: string, path: string): string {
  const match = new RegExp(`https?://\\S+${path.replace(/[?]/g, "\\?")}\\S*`).exec(text);
  if (!match) throw new Error(`no ${path} link in:\n${text}`);
  return match[0];
}

/** An authenticator app (RFC 6238: SHA-1, 6 digits, 30 seconds). */
export class Authenticator {
  private readonly secret: Buffer;
  private last = 0;

  constructor(base32Key: string) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bits = "";
    for (const c of base32Key.replace(/\s/g, "").toUpperCase()) {
      const v = alphabet.indexOf(c);
      if (v < 0) throw new Error(`not base32: ${c}`);
      bits += v.toString(2).padStart(5, "0");
    }
    const bytes = bits.match(/.{8}/g) ?? [];
    this.secret = Buffer.from(bytes.map((b) => parseInt(b, 2)));
  }

  /**
   * A code for a time step no earlier code used: the server accepts each
   * step once and allows one step of clock skew ahead.
   */
  code(): string {
    const now = Math.floor(Date.now() / 30_000);
    const step = Math.max(now, this.last + 1);
    if (step > now + 1) throw new Error("no unused time step left; the test signs in too often");
    this.last = step;
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const mac = createHmac("sha1", this.secret).update(counter).digest();
    const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
    const value = mac.readUInt32BE(offset) & 0x7fffffff;
    return String(value % 1_000_000).padStart(6, "0");
  }
}
