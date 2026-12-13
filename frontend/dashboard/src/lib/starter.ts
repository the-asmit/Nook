import type { Schemas } from "../api/client";

type Cause = Schemas["NookCause"];

const causes: Record<Exclude<Cause, "">, string> = {
  database_created: "database created",
  database_moved: "database moved",
  database_removed: "database removed",
  database_password: "new database password",
};

/**
 * Who started a deployment: a person's email, or Nook with the reason when
 * it released the app itself (its DATABASE_URL changed). Only rows the
 * backfill could not attribute (no audit entry) name nobody.
 */
export function startedBy(d: { created_by: string | null; nook_cause: Cause }): string {
  if (d.created_by) return d.created_by;
  if (d.nook_cause) return `Nook, ${causes[d.nook_cause]}`;
  return "Not recorded";
}
