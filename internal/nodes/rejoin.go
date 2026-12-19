package nodes

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/pki"
	"github.com/the-asmit/nook/internal/store"
)

// rejoin gives a node whose certificate expired a new one, as the same
// node: its ID, name, labels, apps and database server stay. It needs what
// a new node needs (a single-use join token an admin created, over a TLS
// connection pinned to the CA) plus proof that the machine holds the key
// of the node's last certificate, which must be on record, not revoked,
// and expired (a valid one is renewed, not rejoined), on a node that was
// not removed. The old certificate is revoked; the node becomes ready
// again with its first heartbeat.
func (r *Registry) rejoin(ctx context.Context, req *JoinRequest) (Joined, error) {
	old, nodeID, err := r.ca.VerifyRejoin(req.RejoinCert, req.RejoinSignature, req.Token, req.CSR)
	if errors.Is(err, pki.ErrBadRejoinProof) {
		return Joined{}, apperr.Unauthenticated("%v", err)
	}
	if err != nil {
		return Joined{}, err
	}
	if time.Now().Before(old.NotAfter) {
		return Joined{}, apperr.Invalid("certificate_still_valid",
			"this node's certificate is valid until %s; start the agent and it renews it", old.NotAfter.UTC().Format(time.RFC3339))
	}
	serial := pki.SerialHex(old)
	var res Joined
	txErr := r.store.InTx(ctx, func(q *store.Queries) error {
		tokenID, err := q.ConsumeJoinToken(ctx, auth.Hash(req.Token))
		if store.IsNotFound(err) {
			return errBadJoinToken()
		}
		if err != nil {
			return fmt.Errorf("consume join token: %w", err)
		}
		row, err := q.GetNodeCertificate(ctx, serial)
		if store.IsNotFound(err) || err == nil && row.NodeID != nodeID {
			return apperr.Unauthenticated("the certificate was not issued to a node of this installation")
		}
		if err != nil {
			return fmt.Errorf("look up certificate: %w", err)
		}
		if row.NodeStatus == store.NodeStatusRemoved {
			return apperr.Invalid("node_removed",
				"node %q was removed, so it cannot join again as itself; move the agent's state directory away and join this machine as a new node", row.NodeName)
		}
		if row.RevokedAt != nil {
			return apperr.Unauthenticated("the certificate is not node %q's current one (it was replaced or revoked)", row.NodeName)
		}
		node, err := q.LockLiveNode(ctx, nodeID)
		if err != nil {
			return fmt.Errorf("lock node: %w", err)
		}
		cert, err := r.issue(ctx, q, nodeID, req.CSR)
		if err != nil {
			return err
		}
		if _, err := q.RevokeNodeCertificate(ctx, serial); err != nil {
			return fmt.Errorf("revoke the expired certificate: %w", err)
		}
		res = Joined{Node: node, Cert: cert}
		return audit.Record(ctx, q, &audit.Entry{
			IP: req.IP, Action: audit.ActionNodeRejoin, TargetType: audit.TargetNode, TargetID: nodeID.String(),
			Metadata: map[string]any{"name": node.Name, "join_token_id": tokenID.String(), "old_serial": serial,
				"new_serial": pki.SerialHex(cert.Cert), "expired_at": old.NotAfter, "not_after": cert.Cert.NotAfter},
		})
	})
	if txErr != nil {
		return Joined{}, txErr
	}
	return res, nil
}
