//go:build integration

package server

import (
	"context"
	"strconv"
	"testing"
	"time"
)

// heartbeatAge is how long ago the node last sent a heartbeat, by the
// control plane's clock (Redis TIME).
func (b *buildEnv) heartbeatAge(node string) time.Duration {
	b.t.Helper()
	var id string
	if err := b.db.QueryRow(context.Background(), "SELECT id::text FROM nodes WHERE name = $1", node).Scan(&id); err != nil {
		b.t.Fatal(err)
	}
	rdb := redisClient(b.t)
	seen, err := rdb.ZScore(context.Background(), "nook:nodes:last_seen", id).Result()
	if err != nil {
		b.t.Fatal(err)
	}
	now, err := rdb.Time(context.Background()).Result()
	if err != nil {
		b.t.Fatal(err)
	}
	return now.Sub(time.UnixMilli(int64(seen)))
}

// TestControlPlaneOutageKeepsHealthyNodesAndTheirBuilds: when every
// control-plane instance is down for longer than the dead threshold (an
// upgrade, a crash), the node keeps building; the instance that comes back
// must not call it dead from heartbeats nobody could hear. Doing so lost
// the build (it ran a second time) and would fail over every app.
func TestControlPlaneOutageKeepsHealthyNodesAndTheirBuilds(t *testing.T) {
	const accept = "2m"
	b := startQueueOnly(t, map[string]string{"NOOK_BUILD_ACCEPT_TIMEOUT": accept})
	grpcAddr := b.primary.grpc
	b.agent = b.joinBuilder("builder-1", grpcAddr)
	// Only the outage is judged: a node whose agent takes longer than the
	// tests' 4 s dead threshold to prepare (helper containers on a slow
	// Docker engine) is declared dead once before it first connects.
	deadBefore := b.count("SELECT count(*) FROM node_events WHERE to_status = 'dead'")
	b.createApp(b.alice, b.ws, "web")
	n := b.deploy(b.alice, b.ws, "web", project(t, slowDockerfile("outage", 25)))
	b.waitStatus(b.alice, b.ws, "web", n, 2*time.Minute, "building")
	b.waitAccepted()

	b.primary.stop()
	eventually(t, time.Minute, "the node's last heartbeat to be older than the dead threshold", func() bool {
		return b.heartbeatAge("builder-1") > 5*time.Second
	})
	next := b.startInstance(map[string]string{"NOOK_HTTP_ADDR": "127.0.0.1:0", "NOOK_GRPC_ADDR": grpcAddr, "NOOK_BUILD_ACCEPT_TIMEOUT": accept})
	b.base = next.base

	d := b.waitStatus(b.alice, b.ws, "web", n, 3*time.Minute, "built", "failed")
	if d.Status != "built" || len(d.Builds) != 1 {
		t.Fatalf("deployment after the outage: %+v", d)
	}
	if dead := b.count("SELECT count(*) FROM node_events WHERE to_status = 'dead'") - deadBefore; dead != 0 {
		t.Fatalf("the healthy node was declared dead %d times", dead)
	}
}

// TestStaleBuildIsStoppedWhenTheNodeReturns: a node the control plane
// could not hear for longer than the dead threshold (here: its only
// reachable instance is gone, while the leader runs on) has its build
// declared lost and retried. When it reconnects, the attempt it is still
// running must be stopped, not finished as a second build of the
// deployment.
func TestStaleBuildIsStoppedWhenTheNodeReturns(t *testing.T) {
	const accept = "2m"
	b := startQueueOnly(t, map[string]string{"NOOK_BUILD_ACCEPT_TIMEOUT": accept})
	reach := b.startInstance(map[string]string{"NOOK_HTTP_ADDR": "127.0.0.1:0", "NOOK_BUILD_ACCEPT_TIMEOUT": accept})
	b.agent = b.joinBuilder("builder-1", reach.grpc)
	b.createApp(b.alice, b.ws, "web")
	n := b.deploy(b.alice, b.ws, "web", project(t, slowDockerfile("stale", 120)))
	b.waitStatus(b.alice, b.ws, "web", n, 2*time.Minute, "building")
	var first string
	eventually(t, time.Minute, "the first attempt to start", func() bool {
		return b.db.QueryRow(context.Background(), "SELECT id::text FROM builds WHERE attempt = 1 AND started_at IS NOT NULL").Scan(&first) == nil
	})

	reach.stop()
	eventually(t, time.Minute, "the first attempt to be declared lost", func() bool {
		return b.count("SELECT count(*) FROM builds WHERE id = $1 AND result = 'lost'", first) == 1
	})
	if state := containerState(t, "nook-build-"+first); state != "running" {
		t.Fatalf("the test wants the lost attempt still running on the node, got %q", state)
	}
	back := b.startInstance(map[string]string{"NOOK_HTTP_ADDR": "127.0.0.1:0", "NOOK_GRPC_ADDR": reach.grpc, "NOOK_BUILD_ACCEPT_TIMEOUT": accept})
	eventually(t, time.Minute, "the lost attempt to be stopped on the node", func() bool {
		return containerState(t, "nook-build-"+first) != "running"
	})
	if v := metricValue(t, back.base+"/metrics", "nook_builds_stale_canceled_total"); v != 1 {
		t.Fatalf("stale builds stopped: %v", v)
	}
	if out := b.count("SELECT count(*) FROM builds WHERE attempt = 1 AND result = 'lost'"); out != 1 {
		t.Fatal("the lost attempt's outcome changed after it was stopped: " + strconv.Itoa(out))
	}
}
