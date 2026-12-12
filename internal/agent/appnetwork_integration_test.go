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
	d, err := newDocker()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = d.close() })
	m := &instances{
		docker: d, logger: slog.New(slog.NewTextHandler(io.Discard, nil)), nodeID: func() string { return "n1" },
		advertise: netip.MustParseAddr("127.0.0.1"), publish: netip.MustParseAddr("127.0.0.1"),
		m: map[string]*instance{}, logs: map[string]context.CancelFunc{},
	}
	appID := uuid.NewV7().String()
	name, _ := appNetwork(appID)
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
