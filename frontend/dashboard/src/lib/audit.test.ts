import { describe, expect, it } from "vitest";

import type { Schemas } from "../api/client";
import { visibleAdminPages } from "./adminPages";
import { type AuditEntry, actionLabel, auditQuery, entryApp, entryDetails } from "./audit";

function entry(
  action: string,
  metadata: Record<string, unknown>,
  target_type = "app",
  target_id = "",
): AuditEntry {
  return {
    id: "0190a1b2-0000-7000-8000-000000000000",
    created_at: "2026-12-19T09:41:00Z",
    workspace: "team",
    actor: null,
    action,
    target_type,
    target_id,
    metadata,
    ip: null,
  };
}

function workspace(slug: string, role: Schemas["Role"]): Schemas["Workspace"] {
  return { id: slug, slug, name: slug, personal: false, role, created_at: "2026-12-01T00:00:00Z" };
}

describe("audit log", () => {
  it("names actions in words, and unknown ones by their name", () => {
    expect(actionLabel("deployment.rollback")).toBe("Rolled back");
    expect(actionLabel("future.thing")).toBe("future.thing");
  });

  it("finds the app an entry is about, by slug", () => {
    expect(entryApp(entry("app.create", { slug: "web" }))).toBe("web");
    expect(entryApp(entry("deployment.create", { app: "web", number: 4 }, "deployment"))).toBe("web");
    expect(entryApp(entry("member.remove", { role: "admin" }, "membership"))).toBeUndefined();
    // A slug that is not the target app's (a workspace's slug) is not an app.
    expect(entryApp(entry("workspace.create", { slug: "team" }, "workspace"))).toBeUndefined();
  });

  it("sums up the details without secrets", () => {
    expect(
      entryDetails(entry("deployment.rollback", { app: "web", number: 5, rollback_to: 3 }, "deployment")),
    ).toBe("#5 from #3");
    expect(entryDetails(entry("env.set", { app: "web", keys: ["SMTP_PASSWORD"], secret: true }))).toBe(
      "SMTP_PASSWORD (secret)",
    );
    expect(
      entryDetails(
        entry("access.grant", {
          app: "web",
          emails: ["a@x.example", "b@x.example", "c@x.example", "d@x.example"],
        }),
      ),
    ).toBe("a@x.example, b@x.example, c@x.example and 1 more");
    expect(
      entryDetails(entry("member.role_change", { old_role: "member", new_role: "admin" }, "membership")),
    ).toBe("member to admin");
    expect(
      entryDetails(entry("visitor.sign_in", { issuer: "https://login.example" }, "visitor", "kim@x.example")),
    ).toBe("kim@x.example");
    expect(entryDetails(entry("app.allow_root", { app: "web", allowed: false }))).toBe("not allowed");
    expect(entryDetails(entry("app.create", { slug: "web" }))).toBe("");
  });

  it("asks for whole local days, the last one included", () => {
    const q = auditQuery({
      workspace: "",
      actor: " kim@x.example ",
      action: "env",
      app: "Web",
      from: "2026-12-01",
      to: "2026-12-03",
    });
    expect(q.actor).toBe("kim@x.example");
    expect(q.action).toBe("env");
    expect(q.app).toBe("web");
    expect(q.since).toBe(new Date(2026, 11, 1).toISOString());
    expect(q.until).toBe(new Date(2026, 11, 4).toISOString());
    expect(auditQuery({ workspace: "", actor: "", action: "", app: "", from: "yesterday", to: "" })).toEqual(
      {},
    );
  });

  it("shows the audit log to workspace admins and every admin page to instance admins", () => {
    const pages = (instance: boolean, ws: Schemas["Workspace"][]) =>
      visibleAdminPages(instance, ws).map((p) => p.label);
    expect(pages(true, [])).toContain("Nodes");
    expect(pages(true, [])).toContain("Audit log");
    expect(pages(false, [workspace("team", "admin")])).toEqual(["Audit log"]);
    expect(pages(false, [workspace("team", "owner")])).toEqual(["Audit log"]);
    expect(pages(false, [workspace("team", "member")])).toEqual([]);
  });
});
