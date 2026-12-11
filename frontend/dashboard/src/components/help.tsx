import { Help } from "@nook/ui";

// Short explanations of Nook's concepts, shown where they come up. Each is
// a fact about how the platform works; keep them in step with the server.

/** What sleeping means and how to avoid it. */
export function SleepHelp() {
  return (
    <Help topic="sleeping apps">
      An app nobody visits for a while is stopped to free its memory. The next visit starts it again; that
      visitor waits while it starts. When a node runs out of memory, idle apps may sleep earlier. Set “Sleep
      after” to “never” in the app&apos;s settings to keep it running.
    </Help>
  );
}

/** How stopping an app differs from it sleeping on its own. */
export function StopHelp() {
  return (
    <Help topic="stopping and sleeping">
      Stop turns the app off until someone presses Start: visitors see an error page, and visiting does not
      start it. Sleeping is automatic: an app nobody has visited for a while stops to free memory, and the
      next visit starts it again. Both keep its deployments and settings.
    </Help>
  );
}

/** Who gets in under each access mode. */
export function AccessHelp() {
  return (
    <Help topic="access modes">
      Workspace lets every member in, Restricted only admins and owners. Emails granted below get in under
      both. Public lets anyone in without signing in, if this installation allows it.
    </Help>
  );
}

/** What each workspace role may do. */
export function RolesHelp() {
  return (
    <Help topic="roles">
      Members deploy, roll back, start and stop apps and set plain variables. Admins also delete apps and
      manage people, secrets, access and databases. Owners can also delete the workspace and make other
      owners.
    </Help>
  );
}

/** What a join token is for and what happens after joining. */
export function JoinTokenHelp() {
  return (
    <Help topic="join tokens">
      A machine uses the token once, to prove it may join. The command also pins this installation&apos;s
      certificate, so the token is never sent to another server. After that the node has its own certificate:
      expiring or revoking the token does not disconnect it.
    </Help>
  );
}

/** What counts against a workspace's limits. */
export function QuotaHelp() {
  return (
    <Help topic="quotas">
      Memory counts what running instances reserve; sleeping and stopped apps reserve nothing. Builds count
      those running at the same moment. Lowering a limit stops nothing that already runs, it only blocks new
      work.
    </Help>
  );
}

/** How app databases are protected. */
export function BackupHelp() {
  return (
    <Help topic="database backups">
      Every change is archived continuously and a full backup is taken regularly, both encrypted in this
      installation&apos;s object storage. If the server&apos;s machine fails, the server is restored on
      another node; only the last moments not yet archived can be lost.
    </Help>
  );
}
