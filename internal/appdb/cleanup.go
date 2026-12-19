package appdb

import (
	"context"
	"errors"
	"fmt"
	"uuid"

	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"

	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/store"
)

// Volumes of replaced servers.
//
// Every start of the server gets a new volume. A start that fails before
// the server ever runs leaves that volume empty, and nothing would ever
// use it: a later start restores from the backups into a volume of its
// own. Those volumes are removed right away. The volume of a server that
// ran may hold writes it never archived, so it is kept for
// NOOK_APPDB_VOLUME_RETENTION after the server was replaced (an admin can
// remove it earlier) and removed then, once a newer server has a base
// backup.

// cleanupBatch bounds the removals of each kind one leader pass starts.
const cleanupBatch = 20

// Reasons recorded with a removal (audit metadata).
const (
	reasonNeverRan  = "never ran"
	reasonRetention = "retention"
	// reasonNodeRemoved: past its retention, on a node that was removed,
	// reported by the node that now holds its volume.
	reasonNodeRemoved = "retention, node removed"
)

// neverRan reports whether s is a server whose volume can only be empty:
// replaced or failed, and never ran.
func neverRan(s *store.AppDbServer) bool {
	return s.RunningAt == nil &&
		(s.State == store.AppDbServerStateFailed || s.State == store.AppDbServerStateFenced || s.State == store.AppDbServerStateRemoved)
}

// expired reports whether s is a replaced server that ran and is stopped
// (the query checks its age and the newer backup).
func expired(s *store.AppDbServer) bool {
	return s.StoppedAt != nil && ranAndReplaced(s)
}

// ranAndReplaced reports whether s is a replaced or failed server that
// ran. On a removed node it may never have been recorded as stopped: no
// agent was left to stop it (its container is removed by force).
func ranAndReplaced(s *store.AppDbServer) bool {
	return s.RunningAt != nil && (s.State == store.AppDbServerStateFailed || s.State == store.AppDbServerStateFenced)
}

// removeVolume asks the node that holds the server's volume to delete it
// (and any container left), then records the server as removed, audited
// with the reason.
func (c *Controller) removeVolume(ctx context.Context, nodeID uuid.UUID, srv *store.AppDbServer, reason string) error {
	switch {
	case reason == reasonNeverRan && !neverRan(srv):
		return errors.New("the server ran; its volume is kept")
	case reason == reasonRetention && !expired(srv):
		return errors.New("the server is not a stopped, replaced server that ran")
	case reason == reasonNodeRemoved && !ranAndReplaced(srv):
		return errors.New("the server is not a replaced server that ran")
	}
	cmd := &agentv1.Command{Kind: &agentv1.Command_StopDatabase{StopDatabase: &agentv1.StopDatabaseCommand{
		ServerId: srv.ID.String(), Remove: true,
	}}}
	res, err := c.Commander.Dispatch(ctx, nodeID, cmd, dispatchTimeout)
	if err == nil && res.GetError() != nil {
		err = errors.New(res.GetError().GetMessage())
	}
	if err != nil {
		return fmt.Errorf("remove the volume of server %s: %w", srv.ID, err)
	}
	if srv.State == store.AppDbServerStateRemoved {
		return nil // recorded already; this was a volume left on a node
	}
	err = c.Store.InTx(ctx, func(q *store.Queries) error {
		if _, markErr := q.MarkDBServerRemoved(ctx, srv.ID); markErr != nil {
			if store.IsNotFound(markErr) {
				return nil // changed meanwhile (removed by an admin)
			}
			return fmt.Errorf("mark the server removed: %w", markErr)
		}
		return audit.Record(ctx, q, &audit.Entry{
			Action: audit.ActionDatabaseRemoveServer, TargetType: audit.TargetDBServer, TargetID: srv.ID.String(),
			Metadata: map[string]any{"node": srv.NodeName, "generation": srv.Generation, "reason": reason},
		})
	})
	if err != nil {
		return err
	}
	c.Logger.InfoContext(ctx, "removed the volume of a replaced database server", "server", srv.ID.String(),
		"node", srv.NodeName, "generation", srv.Generation, "reason", reason)
	return nil
}

// planNeverRan removes the volumes of servers that never ran, and of
// servers past their volume retention, on nodes that are up (the leader's
// pass; a node that is down is retried later, or, for volumes of servers
// that never ran, cleaned when its agent reconnects).
func (c *Controller) planNeverRan(ctx context.Context, q *store.Queries) ([]followUp, error) {
	neverRanList, err := q.ListNeverRanDBServers(ctx, cleanupBatch)
	if err != nil {
		return nil, fmt.Errorf("list servers that never ran: %w", err)
	}
	expiredList, err := q.ListExpiredDBServerVolumes(ctx, store.ListExpiredDBServerVolumesParams{
		ReplacedBefore: c.now().Add(-c.cfg.VolumeRetention), RowLimit: cleanupBatch,
	})
	if err != nil {
		return nil, fmt.Errorf("list servers past their volume retention: %w", err)
	}
	after := make([]followUp, 0, len(neverRanList)+len(expiredList))
	add := func(list []store.AppDbServer, reason string) {
		for i := range list {
			s := list[i]
			if s.NodeID == nil {
				continue
			}
			after = append(after, func(ctx context.Context, _ With) {
				if err := c.removeVolume(ctx, *s.NodeID, &s, reason); err != nil {
					c.Logger.WarnContext(ctx, "could not remove the volume of a replaced database server; retrying",
						"reason", reason, "error", err.Error())
				}
			})
		}
	}
	add(neverRanList, reasonNeverRan)
	add(expiredList, reasonRetention)
	return after, nil
}

// volumesConnected handles the database volumes a (re)connected agent
// reports: those of this installation's servers that never ran are
// removed, whichever node the server was placed on (a node that rejoined
// under a new identity keeps the old one's volumes), and so are those of
// servers that ran on a node since removed, once past their retention
// (the leader's pass only reaches nodes that are up). Other volumes of
// servers that ran, and those of servers this installation does not know
// (another installation on the same Docker engine), are left alone.
func (c *Controller) volumesConnected(ctx context.Context, nodeID uuid.UUID, volumes []string) {
	removed := 0
	for _, v := range volumes {
		id, err := uuid.Parse(v)
		if err != nil {
			continue
		}
		srv, err := c.Store.GetDBServer(ctx, id)
		if err != nil {
			if !store.IsNotFound(err) {
				c.Logger.WarnContext(ctx, "could not read a database server for its volume", "error", err.Error())
			}
			continue
		}
		reason := reasonNeverRan
		if !neverRan(&srv) {
			srv, err = c.Store.GetExpiredDBServerOnRemovedNode(ctx, store.GetExpiredDBServerOnRemovedNodeParams{
				ID: id, ReplacedBefore: c.now().Add(-c.cfg.VolumeRetention),
			})
			if err != nil {
				if !store.IsNotFound(err) {
					c.Logger.WarnContext(ctx, "could not check a database volume's retention", "error", err.Error())
				}
				continue
			}
			reason = reasonNodeRemoved
		}
		if err := c.removeVolume(ctx, nodeID, &srv, reason); err != nil {
			c.Logger.WarnContext(ctx, "could not remove a database volume reported by a node", "reason", reason, "error", err.Error())
			continue
		}
		removed++
	}
	if removed > 0 {
		c.Logger.InfoContext(ctx, "removed database volumes reported by a node", "node", nodeID.String(), "volumes", removed)
	}
}
