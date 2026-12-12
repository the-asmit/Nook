package appdb

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"slices"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/the-asmit/nook/internal/agentlink"
	"github.com/the-asmit/nook/internal/store"
	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// fakeCommander answers each node's dispatch as configured and records
// which nodes it was asked to reach.
type fakeCommander struct {
	mu      sync.Mutex
	answers map[uuid.UUID]func() (*agentv1.CommandResult, error)
	reached []uuid.UUID
}

func (f *fakeCommander) Dispatch(_ context.Context, nodeID uuid.UUID, cmd *agentv1.Command, _ time.Duration) (*agentv1.CommandResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if cmd.GetSetDatabaseEndpoint() == nil {
		return nil, errors.New("unexpected command")
	}
	f.reached = append(f.reached, nodeID)
	if a, ok := f.answers[nodeID]; ok {
		return a()
	}
	return &agentv1.CommandResult{}, nil
}

func testController(cmd Commander) *Controller {
	return &Controller{Deps: Deps{Commander: cmd, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}, now: time.Now}
}

func node(status store.NodeStatus) store.ListLiveNodesRow {
	return store.ListLiveNodesRow{ID: uuid.NewV7(), Name: string(status), Status: status}
}

// TestEndpointCountsAsDeliveredOnlyWhenEveryAgentHasIt: an endpoint is
// delivered when every agent that can run apps applied it or will get it
// with its next connection; a timeout, a refusal or any other failure
// means some node may still refuse the server.
func TestEndpointCountsAsDeliveredOnlyWhenEveryAgentHasIt(t *testing.T) {
	ok := func() (*agentv1.CommandResult, error) { return &agentv1.CommandResult{}, nil }
	for _, c := range []struct {
		name   string
		answer func() (*agentv1.CommandResult, error)
		want   bool
	}{
		{"applied", ok, true},
		{"not connected", func() (*agentv1.CommandResult, error) { return nil, agentlink.ErrNodeNotConnected }, true},
		{"disconnected while sending", func() (*agentv1.CommandResult, error) { return nil, agentlink.ErrAgentDisconnected }, true},
		{"timeout", func() (*agentv1.CommandResult, error) { return nil, agentlink.ErrCommandTimeout }, false},
		{"refused", func() (*agentv1.CommandResult, error) {
			return &agentv1.CommandResult{Result: &agentv1.CommandResult_Error{Error: &agentv1.CommandError{Message: "invalid database endpoint"}}}, nil
		}, false},
		{"other error", func() (*agentv1.CommandResult, error) { return nil, errors.New("redis down") }, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			ready, other := node(store.NodeStatusReady), node(store.NodeStatusReady)
			f := &fakeCommander{answers: map[uuid.UUID]func() (*agentv1.CommandResult, error){ready.ID: ok, other.ID: c.answer}}
			ctl := testController(f)
			ep := &agentv1.DatabaseEndpoint{Address: "10.0.0.5", Port: 5432}
			if got := ctl.broadcastEndpoint(t.Context(), []store.ListLiveNodesRow{ready, other}, ep); got != c.want {
				t.Fatalf("delivered = %v, want %v", got, c.want)
			}
		})
	}
}

// TestEndpointSkipsNodesThatRunNoApps: dead, removed and joining nodes
// are not sent the endpoint (and do not hold up its delivery).
func TestEndpointSkipsNodesThatRunNoApps(t *testing.T) {
	nodes := []store.ListLiveNodesRow{
		node(store.NodeStatusReady), node(store.NodeStatusDead), node(store.NodeStatusRemoved), node(store.NodeStatusJoining),
	}
	f := &fakeCommander{answers: map[uuid.UUID]func() (*agentv1.CommandResult, error){}}
	for _, n := range nodes[1:] {
		f.answers[n.ID] = func() (*agentv1.CommandResult, error) { return nil, agentlink.ErrCommandTimeout }
	}
	if !testController(f).broadcastEndpoint(t.Context(), nodes, &agentv1.DatabaseEndpoint{Address: "10.0.0.5", Port: 5432}) {
		t.Fatal("not delivered")
	}
	if !slices.Equal(f.reached, []uuid.UUID{nodes[0].ID}) {
		t.Fatalf("reached %v, want only the ready node", f.reached)
	}
}

// TestAppsArePointedOnlyAtADeliveredEndpoint: apps get a server's
// DATABASE_URL only once its endpoint was delivered; a newer server's
// endpoint, a failed delivery or a server without an address keep them
// waiting.
func TestAppsArePointedOnlyAtADeliveredEndpoint(t *testing.T) {
	ctl := testController(&fakeCommander{})
	gen1 := &store.AppDbServer{Address: "10.0.0.5", Port: 5432}
	gen2 := &store.AppDbServer{Address: "10.0.0.6", Port: 5432}
	if ctl.mayPointApps(gen1) {
		t.Fatal("pointable before any delivery")
	}
	ctl.recordDelivery(endpointOf(gen1), true)
	if !ctl.mayPointApps(gen1) || ctl.mayPointApps(gen2) {
		t.Fatal("only the delivered server's endpoint may be used")
	}
	ctl.recordDelivery(endpointOf(gen2), false)
	if ctl.mayPointApps(gen1) || ctl.mayPointApps(gen2) {
		t.Fatal("a failed delivery must not leave an endpoint pointable")
	}
	ctl.recordDelivery(nil, true)
	if ctl.mayPointApps(&store.AppDbServer{}) {
		t.Fatal("a server without an endpoint is never pointable")
	}
}

// TestLearnsOnConnectMatchesTheHub keeps the error codes this package
// relies on equal to the ones agentlink's hub returns.
func TestLearnsOnConnectMatchesTheHub(t *testing.T) {
	if !learnsOnConnect(agentlink.ErrNodeNotConnected) || !learnsOnConnect(agentlink.ErrAgentDisconnected) {
		t.Fatal("not-connected errors must count as delivered on connect")
	}
	if learnsOnConnect(agentlink.ErrCommandTimeout) || learnsOnConnect(errors.New("node_not_connected")) {
		t.Fatal("other errors must not")
	}
}
