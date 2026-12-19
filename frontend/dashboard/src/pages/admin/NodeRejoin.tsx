import { Button, buttonClass, CommandBlock, Dialog, RelativeTime } from "@nook/ui";
import { Link } from "react-router";

import type { Schemas } from "../../api/client";

/**
 * How a node whose certificate expired joins again as itself: a new join
 * token, then the join command on the node with its existing state
 * directory. The node keeps its name, apps and database server.
 */
export function RejoinDialog({ node, onClose }: { node: Schemas["Node"]; onClose: () => void }) {
  return (
    <Dialog
      title={`Join ${node.name} again`}
      description={
        <>
          Its certificate expired <RelativeTime at={node.certificate_expires_at} />, so the control plane
          refuses it. Joining again gives it a new certificate. It stays the same node, with its name, apps
          and database server.
        </>
      }
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <ol className="list-decimal space-y-4 pl-5 text-base text-secondary">
        <li>
          <p className="mb-2">Create a join token. Its page shows the join command.</p>
          <Link to="/admin/join-tokens" className={buttonClass("secondary")}>
            Create a join token
          </Link>
        </li>
        <li>
          <p>
            On {node.hostname || node.name}, run that command as the user that runs nook-agent, with the
            agent&apos;s environment. It uses the agent&apos;s state directory (NOOK_AGENT_STATE_DIR, by
            default /var/lib/nook-agent), where the expired identity is. If the agent uses another directory,
            add <code className="font-mono text-sm">--state-dir</code> with it.
          </p>
        </li>
        <li>
          <p className="mb-2">Start the agent again (or restart its service):</p>
          <CommandBlock command="nook-agent run" />
        </li>
      </ol>
    </Dialog>
  );
}
