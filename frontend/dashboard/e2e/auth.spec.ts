import { randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";

import { appHost, emails, password, stateOf } from "./env";
import { checkAccessibility, expect, screenshot, settle, test } from "./fixtures";
import { Authenticator, linkIn, waitForMail } from "./mail";

/**
 * Email and password accounts from sign-up to two-factor, a reset and a
 * linked provider, through the real pages, emails (read in the suite's
 * Mailpit) and authenticator codes. The tests build on each other.
 */
test.describe.configure({ mode: "serial" });
// Refused forms answer with their status (400, 401), which Chrome logs.
test.use({ allowedConsoleErrors: [/the server responded with a status of 40[01]/] });

const address = `pw-carol-${randomBytes(4).toString("hex")}@nook.test`;
const first = "harbor lantern quiet 4127";
const second = "amber compass valley 9083";
let authenticator: Authenticator;
let recovery: string[] = [];

/** Saves the page at 1440 and 390 pixels wide, each in both themes. */
async function shots(page: Page, name: string) {
  await screenshot(page, `${name}-1440`);
  await page.setViewportSize({ width: 390, height: 844 });
  await settle(page);
  await screenshot(page, `${name}-390`);
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function signInWithPassword(page: Page, pw: string, email = address) {
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("the sign-in page offers the enabled methods and works by keyboard", async ({ page }) => {
  await page.goto("/signin");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Nook" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Dex (development)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveCount(0);
  await checkAccessibility(page);
  await shots(page, "signin");

  // The address has focus; then Tab goes to the reset link, the password, the button.
  const focused = () =>
    page.evaluate(
      () => document.activeElement?.getAttribute("name") ?? document.activeElement?.textContent.trim() ?? "",
    );
  expect(await focused()).toBe("email");
  const order: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Tab");
    order.push(await focused());
  }
  expect(order).toEqual(["Forgot your password?", "password", "Sign in"]);
});

test("a new account works only after its address is confirmed", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Email address").fill("not an address");
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await checkAccessibility(page);
  await shots(page, "signup-error");

  await page.getByLabel("Email address").fill(address);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();
  await shots(page, "signup-sent");

  // The password is chosen on the emailed link's page.
  await page.goto(linkIn(await waitForMail(address, "Confirm your email address"), "/verify?token="));
  await expect(page.getByText(address)).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(first);
  await page.getByLabel("Password again").fill(`${first}x`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toHaveText("The two passwords are not the same.");
  await checkAccessibility(page);
  await shots(page, "verify-error");
  await page.getByLabel("Password", { exact: true }).fill(first);
  await page.getByLabel("Password again").fill(first);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Your email address is verified");

  // The address is filled in and the password has focus: type it, then Enter.
  await expect(page.getByLabel("Email address")).toHaveValue(address);
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  expect(page.url()).not.toContain("token");
  await page.keyboard.type(first);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/w\//);
});

test("two-factor is set up on the account page and asked for at sign-in", async ({ page, browser }) => {
  await signInWithPassword(page, first);
  await page.waitForURL(/\/w\//);
  await page.goto("/account");
  await expect(page.getByRole("table", { name: "Sign-in methods" })).toContainText("Email and password");
  await page.getByRole("button", { name: "Set up two-factor" }).click();
  const dialog = page.getByRole("dialog", { name: "Set up two-factor" });
  await expect(dialog.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  authenticator = new Authenticator((await dialog.locator("code").innerText()).trim());
  await checkAccessibility(page);
  await shots(page, "two-factor-setup");

  await dialog.getByLabel("Code from the app").fill("000000");
  await dialog.getByRole("button", { name: "Turn on two-factor" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel("Code from the app").fill(authenticator.code());
  await dialog.getByRole("button", { name: "Turn on two-factor" }).click();
  const done = page.getByRole("dialog", { name: "Two-factor is on" });
  const codes = done.getByRole("list", { name: "Recovery codes" }).getByRole("listitem");
  await expect(codes).toHaveCount(10);
  recovery = await codes.allInnerTexts();
  await shots(page, "two-factor-codes");
  await done.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("10 left")).toBeVisible();
  await checkAccessibility(page);
  await shots(page, "account");

  const other = await browser.newContext();
  const next = await other.newPage();
  await signInWithPassword(next, first);
  await next.waitForURL(/\/signin\/two-factor/);
  await next.getByLabel("Code").fill("123456");
  await next.getByRole("button", { name: "Continue" }).click();
  await expect(next.getByRole("alert")).toContainText("not right");
  await checkAccessibility(next);
  await shots(next, "two-factor-signin");
  await next.getByLabel("Code").fill(authenticator.code());
  await next.getByRole("button", { name: "Continue" }).click();
  await next.waitForURL(/\/w\//);
  await other.close();
});

test("a reset sets a new password; a recovery code stands in for the phone", async ({ page }) => {
  await page.goto("/forgot");
  await checkAccessibility(page);
  await shots(page, "forgot");
  await page.getByLabel("Email address").fill(address);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();

  await page.goto(linkIn(await waitForMail(address, "Reset your Nook password"), "/reset?token="));
  await expect(page).toHaveURL(/\/reset$/);
  await page.getByLabel("New password", { exact: true }).fill(second);
  await page.getByLabel("New password again").fill(second);
  await checkAccessibility(page);
  await shots(page, "reset");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status")).toContainText("Your password was changed");
  await waitForMail(address, "Your Nook password was changed");

  await signInWithPassword(page, second);
  await page.waitForURL(/\/signin\/two-factor/);
  await page.getByLabel("Code").fill(recovery[0] ?? "");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/w\//);
});

test("a provider account is linked and unlinked on the account page", async ({ page }) => {
  // A fresh sign-in: linking needs one from the last 10 minutes.
  await signInWithPassword(page, second);
  await page.getByLabel("Code").fill(recovery[1] ?? "");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/w\//);
  await page.goto("/account");
  await page.getByRole("button", { name: "Link Dex (development)" }).click();
  await page.locator('input[name="login"]').fill(emails.mallory);
  await page.locator('input[name="password"]').fill(password("mallory"));
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/account$/);
  await expect(page.getByText("Dex (development) linked")).toBeVisible();
  const methods = page.getByRole("table", { name: "Sign-in methods" });
  await expect(methods).toContainText(emails.mallory);
  await shots(page, "account-linked");

  await page.getByRole("button", { name: "Unlink Dex (development)" }).click();
  const confirm = page.getByRole("dialog", { name: "Unlink Dex (development)?" });
  await confirm.getByRole("button", { name: "Unlink" }).click();
  await expect(methods).not.toContainText(emails.mallory);
  await expect(page.getByRole("button", { name: "Remove Email and password" })).toBeDisabled();
});

test("app visitors choose how to sign in on the auth host", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(appHost("/"));
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to open the app" })).toBeVisible();
  await expect(page.getByLabel("Password of your Nook account")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Dex (development)" })).toBeVisible();
  await checkAccessibility(page);
  await shots(page, "app-signin");
  await context.close();
});

test("with two-factor required, a password account without it sees only the setup", async ({
  browser,
  page,
}) => {
  const dan = `pw-dan-${randomBytes(4).toString("hex")}@nook.test`;
  await page.goto("/signup");
  await page.getByLabel("Email address").fill(dan);
  await page.getByRole("button", { name: "Send the link" }).click();
  await page.goto(linkIn(await waitForMail(dan, "Confirm your email address"), "/verify?token="));
  await page.getByLabel("Password", { exact: true }).fill(first);
  await page.getByLabel("Password again").fill(first);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Your email address is verified");

  const admin = await browser.newContext({ storageState: stateOf("alice") });
  const settings = await admin.newPage();
  const required = async (on: boolean) => {
    await settings.goto("/admin/settings");
    const box = settings.getByLabel("Require two-factor for password accounts");
    await box.setChecked(on);
    await settings.getByRole("button", { name: "Save settings" }).click();
    await expect(settings.getByRole("button", { name: "Save settings" })).toBeDisabled();
  };
  await required(true);
  try {
    await signInWithPassword(page, first, dan);
    await page.waitForURL(/\/account\/two-factor$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Set up two-factor to continue" }),
    ).toBeVisible();
    await checkAccessibility(page);
    await shots(page, "required-two-factor");
  } finally {
    await required(false);
    await admin.close();
  }
});

test.describe("instance admins", () => {
  test.use({ storageState: stateOf("alice") });

  test("see how people sign in and change the sign-in settings", async ({ page }) => {
    await page.goto("/admin/users");
    const row = page.getByRole("row", { name: new RegExp(address) });
    await expect(row).toContainText("Password");
    await expect(row).toContainText("Two-factor on");
    await page.goto("/admin/settings");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Sign-in settings");
    const methods = page.getByRole("list", { name: "Enabled sign-in methods" });
    await expect(methods).toContainText("Email and password");
    await expect(methods).toContainText("Dex (development)");
    const open = page.getByLabel("Open sign-up");
    await expect(open).not.toBeChecked();
    await checkAccessibility(page);
    await shots(page, "admin-settings");
    await open.check();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved")).toBeVisible();
    await open.uncheck();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByRole("button", { name: "Save settings" })).toBeDisabled();
  });
});
