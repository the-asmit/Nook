package appdb

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/store"
	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// Codes of agentlink's dispatch errors after which the agent learns the
// endpoint from its next connection handshake, which it applies before
// accepting any command (agentlink.ErrNodeNotConnected and
// ErrAgentDisconnected; a test keeps them equal).
const (
	codeNodeNotConnected  = "node_not_connected"
	codeAgentDisconnected = "agent_disconnected"
)

// delivery is an endpoint every connected agent acknowledged, and when.
type delivery struct {
	ep *agentv1.DatabaseEndpoint
	at time.Time
}

// endpointOf is where apps reach a running server.
func endpointOf(s *store.AppDbServer) *agentv1.DatabaseEndpoint {
	if s.Address == "" || s.Port == 0 {
		return nil
	}
	return &agentv1.DatabaseEndpoint{Address: s.Address, Port: s.Port}
}

// CurrentEndpoint is the endpoint agents allow apps to reach (nil: none),
// for agents that (re)connect.
func (c *Controller) CurrentEndpoint(ctx context.Context) *agentv1.DatabaseEndpoint {
	if !c.cfg.Enabled() {
		return nil
	}
	s, err := c.Store.CurrentDBServer(ctx)
	if err != nil || s.State != store.AppDbServerStateRunning {
		return nil
	}
	return endpointOf(&s)
}

// endpointFollowUp sends ep to every agent unless it was delivered less
// than broadcastEvery ago, so app containers can reach the current server
// and no other. A failed delivery is retried on the next pass.
func (c *Controller) endpointFollowUp(ep *agentv1.DatabaseEndpoint) followUp {
	return func(ctx context.Context, _ With) {
		c.mu.Lock()
		fresh := c.delivered != nil && sameEndpoint(c.delivered.ep, ep) && c.now().Sub(c.delivered.at) < broadcastEvery
		c.mu.Unlock()
		if fresh {
			return
		}
		nodes, err := c.Store.ListLiveNodes(ctx)
		if err != nil {
			c.Logger.WarnContext(ctx, "could not list nodes for the database endpoint", "error", err.Error())
			c.recordDelivery(ep, false)
			return
		}
		c.recordDelivery(ep, c.broadcastEndpoint(ctx, nodes, ep))
	}
}

// broadcastEndpoint sends ep to the agent of every node that can run
// apps and reports whether each one either applied it or will apply it
// when it connects.
func (c *Controller) broadcastEndpoint(ctx context.Context, nodes []store.ListLiveNodesRow, ep *agentv1.DatabaseEndpoint) bool {
	var failed atomic.Bool
	var wg sync.WaitGroup
	for _, n := range nodes {
		if n.Status == store.NodeStatusDead || n.Status == store.NodeStatusRemoved || n.Status == store.NodeStatusJoining {
			continue
		}
		wg.Go(func() {
			// One command per node: Dispatch fills in its ID.
			cmd := &agentv1.Command{Kind: &agentv1.Command_SetDatabaseEndpoint{SetDatabaseEndpoint: &agentv1.SetDatabaseEndpointCommand{Endpoint: ep}}}
			res, err := c.Commander.Dispatch(ctx, n.ID, cmd, dispatchTimeout)
			switch {
			case err == nil && res.GetError() == nil:
			case err == nil:
				failed.Store(true)
				c.Logger.WarnContext(ctx, "an agent refused the database endpoint", "node", n.Name, "error", res.GetError().GetMessage())
			case learnsOnConnect(err):
			default:
				failed.Store(true)
				c.Logger.WarnContext(ctx, "could not send the database endpoint", "node", n.Name, "error", err.Error())
			}
		})
	}
	wg.Wait()
	return !failed.Load()
}

// learnsOnConnect reports whether a dispatch failed because the agent is
// not connected, so its next handshake carries the endpoint.
func learnsOnConnect(err error) bool {
	e, ok := apperr.As(err)
	return ok && (e.Code == codeNodeNotConnected || e.Code == codeAgentDisconnected)
}

// recordDelivery remembers ep as delivered, or forgets any delivery.
func (c *Controller) recordDelivery(ep *agentv1.DatabaseEndpoint, ok bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if ok {
		c.delivered = &delivery{ep: ep, at: c.now()}
	} else {
		c.delivered = nil
	}
}

// mayPointApps reports whether every agent allows apps to reach srv, so
// an app released with its DATABASE_URL can connect at once.
func (c *Controller) mayPointApps(srv *store.AppDbServer) bool {
	ep := endpointOf(srv)
	c.mu.Lock()
	defer c.mu.Unlock()
	return ep != nil && c.delivered != nil && sameEndpoint(c.delivered.ep, ep)
}

func sameEndpoint(a, b *agentv1.DatabaseEndpoint) bool {
	return a.GetAddress() == b.GetAddress() && a.GetPort() == b.GetPort()
}
