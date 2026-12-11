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

// Volumes of servers that never ran.
//
// Every start of the server gets a new volume. A start that fails before
// the server ever runs leaves that volume empty, and nothing would ever
// use it: a later start restores from the backups into a volume of its
// own. Those volumes are removed; the volume of a server that ran is
// kept until an admin removes it (it may hold writes not yet archived).

// neverRanBatch bounds the removals one leader pass starts.
const neverRanBatch = 20

// neverRan reports whether s is a server whose volume can only be empty:
// replaced or failed, and never ran.
func neverRan(s *store.AppDbServer) bool {
	return s.RunningAt == nil &&
		(s.State == store.AppDbServerStateFailed || s.State == store.AppDbServerStateFenced || s.State == store.AppDbServerStateRemoved)
}

// removeNeverRan asks the node that holds the server's volume to delete it
// (and any container left), then records the server as removed.
func (c *Controller) removeNeverRan(ctx context.Context, nodeID uuid.UUID, srv *store.AppDbServer) error {
	if !neverRan(srv) {
		return errors.New("the server ran; its volume is kept")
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
			Metadata: map[string]any{"node": srv.NodeName, "generation": srv.Generation, "reason": "never ran"},
		})
	})
	if err != nil {
		return err
	}
	c.Logger.InfoContext(ctx, "removed the empty volume of a database server that never ran", "server", srv.ID.String(), "node", srv.NodeName)
	return nil
}

// planNeverRan removes the volumes of servers that never ran on nodes that
// are up (the leader's pass; a node that is down is retried later, or
// cleaned when its agent reconnects).
func (c *Controller) planNeverRan(ctx context.Context, q *store.Queries) ([]followUp, error) {
	list, err := q.ListNeverRanDBServers(ctx, neverRanBatch)
	if err != nil {
		return nil, fmt.Errorf("list servers that never ran: %w", err)
	}
	after := make([]followUp, 0, len(list))
	for i := range list {
		s := list[i]
		if s.NodeID == nil {
			continue
		}
		after = append(after, func(ctx context.Context, _ With) {
			if err := c.removeNeverRan(ctx, *s.NodeID, &s); err != nil {
				c.Logger.WarnContext(ctx, "could not remove the volume of a database server that never ran; retrying", "error", err.Error())
			}
		})
	}
	return after, nil
}

// volumesConnected handles the database volumes a (re)connected agent
// reports: those of this installation's servers that never ran are
// removed, whichever node the server was placed on (a node that rejoined
// under a new identity keeps the old one's volumes). Volumes of servers
// that ran, and of servers this installation does not know (another
// installation on the same Docker engine), are left alone.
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
		if !neverRan(&srv) {
			continue
		}
		if err := c.removeNeverRan(ctx, nodeID, &srv); err != nil {
			c.Logger.WarnContext(ctx, "could not remove the volume of a database server that never ran", "error", err.Error())
			continue
		}
		removed++
	}
	if removed > 0 {
		c.Logger.InfoContext(ctx, "removed empty database volumes reported by a node", "node", nodeID.String(), "volumes", removed)
	}
}
