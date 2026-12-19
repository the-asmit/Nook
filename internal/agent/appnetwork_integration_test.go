//go:build integration

package agent

import (
	"context"
	"io"
	"log/slog"
	"net/netip"
	"strings"
	"testing"
	"uuid"

	"github.com/moby/moby/client"

	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// TestFailedStartLeavesNoAppNetwork: when the container cannot be created
// after the app's network was (here: the image is missing; in practice
// also a start canceled because the agent stops), the network is removed
// again instead of being left without a container, which over time
// exhausts the engine's address pools.
func TestFailedStartLeavesNoAppNetwork(t *testing.T) {
	m, d := testInstances(t)
	appID := uuid.NewV7().String()
	name, _ := appNetwork(m.bridgePrefix, appID)
	t.Cleanup(func() { _, _ = d.client.NetworkRemove(context.Background(), name, client.NetworkRemoveOptions{}) })
	cmd := &agentv1.StartInstanceCommand{InstanceId: uuid.NewV7().String(), AppId: appID, Port: 8080}
	missing := "nook-test-missing@sha256:" + strings.Repeat("0", 64)
	if _, err := m.createOrReuse(t.Context(), cmd, missing); err == nil {
		t.Fatal("a container was created from an image that does not exist")
	}
	if _, err := d.client.NetworkInspect(t.Context(), name, client.NetworkInspectOptions{}); err == nil {
		t.Fatalf("the network %s outlived the failed start", name)
	}
}

// TestCanceledStartLeavesNoAppNetwork: a start canceled while it creates
// the network (the agent stops) may still have created it, since the
// request can reach the engine before the cancellation; the failed start
// removes it. The network made beforehand stands in for that case.
func TestCanceledStartLeavesNoAppNetwork(t *testing.T) {
	m, d := testInstances(t)
	appID := uuid.NewV7().String()
	name, _ := appNetwork(m.bridgePrefix, appID)
	if _, err := m.ensureAppNetwork(t.Context(), appID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = d.client.NetworkRemove(context.Background(), name, client.NetworkRemoveOptions{}) })
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	cmd := &agentv1.StartInstanceCommand{InstanceId: uuid.NewV7().String(), AppId: appID, Port: 8080}
	if _, err := m.createOrReuse(ctx, cmd, "nook-test-missing@sha256:"+strings.Repeat("0", 64)); err == nil {
		t.Fatal("a canceled start succeeded")
	}
	if _, err := d.client.NetworkInspect(t.Context(), name, client.NetworkInspectOptions{}); err == nil {
		t.Fatalf("the network %s outlived the canceled start", name)
	}
}

// TestNetworkCreationIsNotCanceled: creating the app's network finishes
// even when the start was canceled, so the start knows whether it exists
// (a canceled request can otherwise create it after the start gave up,
// out of reach of the cleanup).
func TestNetworkCreationIsNotCanceled(t *testing.T) {
	m, d := testInstances(t)
	appID := uuid.NewV7().String()
	name, _ := appNetwork(m.bridgePrefix, appID)
	t.Cleanup(func() { _, _ = d.client.NetworkRemove(context.Background(), name, client.NetworkRemoveOptions{}) })
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := m.ensureAppNetwork(ctx, appID); err != nil {
		t.Fatalf("create the network for a canceled start: %v", err)
	}
	if _, err := d.client.NetworkInspect(t.Context(), name, client.NetworkInspectOptions{}); err != nil {
		t.Fatalf("the network was not created: %v", err)
	}
}

// testInstances is an instance manager on the local engine.
func testInstances(t *testing.T) (*instances, *docker) {
	t.Helper()
	d, err := newDocker(testOwner(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = d.close() })
	return &instances{
		docker: d, logger: slog.New(slog.NewTextHandler(io.Discard, nil)), nodeID: func() string { return "n1" },
		advertise: netip.MustParseAddr("127.0.0.1"), publish: netip.MustParseAddr("127.0.0.1"),
		m: map[string]*instance{}, logs: map[string]context.CancelFunc{}, bridgePrefix: "nkt" + randomHex(t, 1),
	}, d
}
