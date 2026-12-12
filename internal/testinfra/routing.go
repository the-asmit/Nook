//go:build integration

package testinfra

import (
	"context"
	"fmt"
	"net/netip"
	"strings"
	"time"

	"github.com/moby/moby/api/pkg/stdcopy"
	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/client"
)

// IPTablesImage ships iptables: the agent's default firewall image (a test
// in internal/agent keeps them equal).
const IPTablesImage = "registry.k8s.io/build-image/distroless-iptables:v0.9.6@sha256:33f27a340efd1f0a0341bd85755f1752af00b27debaf2f2876a3ef5dcc07f84a"

// routingScript adds (or removes) ACCEPT rules at the top of DOCKER-USER
// for traffic into and out of each bridge in $NOOK_BRIDGES, with the
// iptables backend Docker uses.
const routingScript = `set -eu
B=nft
case "$(iptables-nft-save -t filter 2>/dev/null || true)" in
  *":DOCKER"*) ;;
  *) case "$(iptables-legacy-save -t filter 2>/dev/null || true)" in *":DOCKER"*) B=legacy ;; esac ;;
esac
ipt=iptables-$B
if ! $ipt -S DOCKER-USER >/dev/null 2>&1; then echo "no DOCKER-USER chain"; exit 0; fi
for br in $NOOK_BRIDGES; do
  for dir in -i -o; do
    if [ "$NOOK_MODE" = add ]; then
      $ipt -C DOCKER-USER $dir "$br" -j ACCEPT 2>/dev/null || $ipt -I DOCKER-USER 1 $dir "$br" -j ACCEPT
    else
      while $ipt -D DOCKER-USER $dir "$br" -j ACCEPT 2>/dev/null; do :; done
    fi
  done
done
echo "routing $NOOK_MODE with $ipt: $NOOK_BRIDGES"
`

// routeScript puts a host route for $NOOK_ADDR onto bridge $NOOK_BRIDGE
// (metric 0, ahead of routes with the same key), or removes it again.
// Only the route on that bridge is ever touched.
const routeScript = `set -u
ip route del "$NOOK_ADDR/32" dev "$NOOK_BRIDGE" metric 0 2>/dev/null
if [ "$NOOK_MODE" = add ]; then
  ip route prepend "$NOOK_ADDR/32" dev "$NOOK_BRIDGE" metric 0 || exit 1
  ip route get "$NOOK_ADDR"
fi
exit 0
`

// AllowRouting makes the bridges of networks behave like a routed network:
// a native Docker engine (Docker 28 and later) drops traffic between
// bridge networks, which stand-ins for other hosts (a LAN, the registry,
// a metadata service) need, while Docker Desktop lets it through. The
// rules sit at the top of DOCKER-USER, so a Nook agent started afterwards
// still filters this traffic first (its jump is inserted above them). The
// returned function removes them.
func AllowRouting(ctx context.Context, networks ...string) (func(), error) {
	d, err := client.New(client.FromEnv)
	if err != nil {
		return nil, fmt.Errorf("docker client: %w", err)
	}
	parent := ctx
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	var bridges []string
	for _, name := range networks {
		br, err := bridgeName(ctx, d, name)
		if err != nil {
			_ = d.Close()
			return nil, err
		}
		bridges = append(bridges, br)
	}
	run := func(ctx context.Context, mode string) error {
		return runHostHelper(ctx, d, IPTablesImage, routingScript,
			[]string{"NOOK_MODE=" + mode, "NOOK_BRIDGES=" + strings.Join(bridges, " ")})
	}
	if err := run(ctx, "add"); err != nil {
		_ = d.Close()
		return nil, err
	}
	return func() {
		// Runs at cleanup, after the caller's context may have ended.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(parent), 2*time.Minute)
		defer cancel()
		_ = run(ctx, "remove")
		_ = d.Close()
	}, nil
}

// RouteToNetwork sends the host's traffic for addr to the bridge of
// network, ahead of any route the host already has for it. A stand-in at
// addr otherwise loses to a more specific host route: cloud VMs route the
// metadata address 169.254.169.254/32 to their real metadata service
// (Azure, and so GitHub's Azure runners, through DHCP), which beats the
// stand-in network's own subnet route. The returned function removes the
// route (removing the network does too).
func RouteToNetwork(ctx context.Context, network string, addr netip.Addr) (func(), error) {
	if !addr.Is4() {
		return nil, fmt.Errorf("route to %s: only IPv4 addresses are supported", addr)
	}
	d, err := client.New(client.FromEnv)
	if err != nil {
		return nil, fmt.Errorf("docker client: %w", err)
	}
	parent := ctx
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	br, err := bridgeName(ctx, d, network)
	if err != nil {
		_ = d.Close()
		return nil, err
	}
	run := func(ctx context.Context, mode string) error {
		return runHostHelper(ctx, d, BusyboxImage, routeScript,
			[]string{"NOOK_MODE=" + mode, "NOOK_BRIDGE=" + br, "NOOK_ADDR=" + addr.String()})
	}
	if err := run(ctx, "add"); err != nil {
		_ = d.Close()
		return nil, fmt.Errorf("route %s to network %s: %w", addr, network, err)
	}
	return func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(parent), 2*time.Minute)
		defer cancel()
		_ = run(ctx, "remove")
		_ = d.Close()
	}, nil
}

// bridgeName returns the Linux bridge of a Docker bridge network.
func bridgeName(ctx context.Context, d *client.Client, network string) (string, error) {
	nw, err := d.NetworkInspect(ctx, network, client.NetworkInspectOptions{})
	if err != nil {
		return "", fmt.Errorf("inspect network %s: %w", network, err)
	}
	if br := nw.Network.Options["com.docker.network.bridge.name"]; br != "" {
		return br, nil
	}
	return "br-" + nw.Network.ID[:12], nil // Docker's name for a user-defined bridge
}

// runHostHelper runs script with sh in a throwaway container of image in
// the host's network namespace, with NET_ADMIN and NET_RAW only, and fails
// with its output unless it exits 0.
func runHostHelper(ctx context.Context, d *client.Client, image, script string, env []string) error {
	if err := EnsureImage(ctx, image); err != nil {
		return err
	}
	created, err := d.ContainerCreate(ctx, client.ContainerCreateOptions{
		Config: &container.Config{
			Image: image, User: "0:0", Entrypoint: []string{"/bin/sh", "-c", script}, Env: env,
		},
		HostConfig: &container.HostConfig{
			NetworkMode: "host", CapDrop: []string{"ALL"}, CapAdd: []string{"NET_ADMIN", "NET_RAW"},
			SecurityOpt: []string{"no-new-privileges:true"}, ReadonlyRootfs: true,
		},
	})
	if err != nil {
		return fmt.Errorf("create the host network helper: %w", err)
	}
	defer func() {
		_, _ = d.ContainerRemove(context.WithoutCancel(ctx), created.ID, client.ContainerRemoveOptions{Force: true, RemoveVolumes: true})
	}()
	wait := d.ContainerWait(ctx, created.ID, client.ContainerWaitOptions{Condition: container.WaitConditionNextExit})
	if _, err := d.ContainerStart(ctx, created.ID, client.ContainerStartOptions{}); err != nil {
		return fmt.Errorf("start the host network helper: %w", err)
	}
	var code int64
	select {
	case res := <-wait.Result:
		code = res.StatusCode
	case err := <-wait.Error:
		return fmt.Errorf("wait for the host network helper: %w", err)
	}
	if code != 0 {
		var out strings.Builder
		if logs, err := d.ContainerLogs(ctx, created.ID, client.ContainerLogsOptions{ShowStdout: true, ShowStderr: true}); err == nil {
			_, _ = stdcopy.StdCopy(&out, &out, logs)
			_ = logs.Close()
		}
		return fmt.Errorf("host network helper exited %d: %s", code, strings.TrimSpace(out.String()))
	}
	return nil
}
