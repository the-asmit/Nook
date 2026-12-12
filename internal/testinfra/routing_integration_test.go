//go:build integration

package testinfra

import (
	"context"
	"net/netip"
	"testing"
	"time"

	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/api/types/network"
	"github.com/moby/moby/client"
)

// TestRouteToNetworkBeatsAMoreSpecificHostRoute recreates what a cloud VM
// does to a metadata stand-in: the host routes the stand-in's address
// (/32) through another interface, so the stand-in network's subnet route
// loses. Here the other interface is a second network's bridge, so no
// real host route is touched. With RouteToNetwork the stand-in answers;
// after its cleanup the host's route applies again.
func TestRouteToNetworkBeatsAMoreSpecificHostRoute(t *testing.T) {
	ctx := context.Background()
	d, err := client.New(client.FromEnv)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = d.Close() })
	// TEST-NET-1: no other integration test uses it, so packages running
	// in parallel never ask Docker for overlapping subnets.
	addr := netip.MustParseAddr("192.0.2.10")
	standIn := testNetwork(t, d, "nook-test-route-standin", "192.0.2.0/26")
	elsewhere := testNetwork(t, d, "nook-test-route-elsewhere", "192.0.2.128/26")
	unroute, err := AllowRouting(ctx, standIn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(unroute)
	runHTTPStandIn(t, d, standIn, addr)

	// The host's own, more specific route for the address.
	br, err := bridgeName(ctx, d, elsewhere)
	if err != nil {
		t.Fatal(err)
	}
	if err = runHostHelper(ctx, d, BusyboxImage, `ip route add "$NOOK_ADDR/32" dev "$NOOK_BRIDGE" metric 100`,
		[]string{"NOOK_ADDR=" + addr.String(), "NOOK_BRIDGE=" + br}); err != nil {
		t.Fatal(err)
	}
	url := "http://" + addr.String() + "/"
	if probe(t, d, url) {
		t.Fatal("the stand-in answers despite the host's /32 route; the test proves nothing")
	}

	undo, err := RouteToNetwork(ctx, standIn, addr)
	if err != nil {
		t.Fatal(err)
	}
	if !probe(t, d, url) {
		t.Fatal("the stand-in does not answer with RouteToNetwork")
	}
	undo()
	if probe(t, d, url) {
		t.Fatal("the route to the stand-in outlived its cleanup")
	}
}

// testNetwork creates a bridge network with subnet, removed at cleanup
// (with any route on its bridge).
func testNetwork(t *testing.T, d *client.Client, name, subnet string) string {
	t.Helper()
	ctx := context.Background()
	_, _ = d.NetworkRemove(ctx, name, client.NetworkRemoveOptions{})
	if _, err := d.NetworkCreate(ctx, name, client.NetworkCreateOptions{
		Driver:  "bridge",
		IPAM:    &network.IPAM{Config: []network.IPAMConfig{{Subnet: netip.MustParsePrefix(subnet)}}},
		Options: map[string]string{"com.docker.network.bridge.gateway_mode_ipv4": "nat-unprotected"},
	}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		_, _ = d.NetworkRemove(ctx, name, client.NetworkRemoveOptions{})
	})
	return name
}

// runHTTPStandIn serves HTTP on port 80 at addr in network nw until
// cleanup.
func runHTTPStandIn(t *testing.T, d *client.Client, nw string, addr netip.Addr) {
	t.Helper()
	ctx := context.Background()
	if err := EnsureImage(ctx, BusyboxImage); err != nil {
		t.Fatal(err)
	}
	created, err := d.ContainerCreate(ctx, client.ContainerCreateOptions{
		Config:     &container.Config{Image: BusyboxImage, Cmd: []string{"sh", "-c", "mkdir /w && echo ok > /w/index.html && httpd -f -p 80 -h /w"}},
		HostConfig: &container.HostConfig{NetworkMode: container.NetworkMode(nw)},
		NetworkingConfig: &network.NetworkingConfig{EndpointsConfig: map[string]*network.EndpointSettings{
			nw: {IPAMConfig: &network.EndpointIPAMConfig{IPv4Address: addr}},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	// Registered before the start so a failed start still removes it; it
	// runs before the network's own cleanup (registered earlier).
	t.Cleanup(func() {
		rmCtx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		_, _ = d.ContainerRemove(rmCtx, created.ID, client.ContainerRemoveOptions{Force: true, RemoveVolumes: true})
	})
	if _, err := d.ContainerStart(ctx, created.ID, client.ContainerStartOptions{}); err != nil {
		t.Fatal(err)
	}
	// The probe below must not race the server's start.
	deadline := time.Now().Add(time.Minute)
	for !probe(t, d, "http://"+addr.String()+"/", nw) {
		if time.Now().After(deadline) {
			t.Fatal("the stand-in never answered on its own network")
		}
	}
}

// probe fetches url with wget from a throwaway container on the default
// bridge network (or on nw[0]) and reports whether it succeeded.
func probe(t *testing.T, d *client.Client, url string, nw ...string) bool {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	mode := "bridge"
	if len(nw) > 0 {
		mode = nw[0]
	}
	created, err := d.ContainerCreate(ctx, client.ContainerCreateOptions{
		Config:     &container.Config{Image: BusyboxImage, Cmd: []string{"wget", "-q", "-T", "3", "-O", "/dev/null", url}},
		HostConfig: &container.HostConfig{NetworkMode: container.NetworkMode(mode)},
	})
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_, _ = d.ContainerRemove(context.WithoutCancel(ctx), created.ID, client.ContainerRemoveOptions{Force: true, RemoveVolumes: true})
	}()
	wait := d.ContainerWait(ctx, created.ID, client.ContainerWaitOptions{Condition: container.WaitConditionNextExit})
	if _, err := d.ContainerStart(ctx, created.ID, client.ContainerStartOptions{}); err != nil {
		t.Fatal(err)
	}
	select {
	case res := <-wait.Result:
		return res.StatusCode == 0
	case err := <-wait.Error:
		t.Fatal(err)
	}
	return false
}
