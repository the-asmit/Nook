package agent

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	cerrdefs "github.com/containerd/errdefs"
	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/client"
)

// Helper containers are the agent's one-shot containers (firewall rules,
// DNS resolvers, the build probe, database tasks). Each carries the
// helper label with its agent's owner (the firewall chain, unique per
// agent on an engine), so an agent finds and removes the ones it left
// behind without touching another agent's or another program's.
const (
	helperLabel = "nook.helper"
	// legacyFirewallLabel marked firewall helpers before the helper
	// label existed; the chain in their environment names the owner.
	legacyFirewallLabel = "nook.firewall"
)

// helperRemoveTimeout bounds the removal of one helper container.
const helperRemoveTimeout = time.Minute

// helperSpec returns spec with a name of its own and the helper labels
// added, so the container can be found again by name or label even when
// creating it reported an error.
func (d *docker) helperSpec(spec client.ContainerCreateOptions) (client.ContainerCreateOptions, error) {
	if d.owner == "" {
		return spec, errors.New("helper containers need an owner (the agent's firewall chain)")
	}
	suffix := make([]byte, 6)
	if _, err := rand.Read(suffix); err != nil {
		return spec, fmt.Errorf("name helper container: %w", err)
	}
	spec.Name = "nook-helper-" + strings.ToLower(d.owner) + "-" + hex.EncodeToString(suffix)
	cfg := container.Config{}
	if spec.Config != nil {
		cfg = *spec.Config
	}
	labels := maps.Clone(cfg.Labels)
	if labels == nil {
		labels = map[string]string{}
	}
	labels[ManagedLabel] = "true"
	labels[helperLabel] = d.owner
	cfg.Labels = labels
	spec.Config = &cfg
	return spec, nil
}

// removeHelper removes a helper container (by ID or name) with its
// anonymous volumes. It runs on a context of its own: the caller's may
// be the one that just ended.
func (d *docker) removeHelper(ctx context.Context, ref string) error {
	rmCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), helperRemoveTimeout)
	defer cancel()
	_, err := d.client.ContainerRemove(rmCtx, ref, client.ContainerRemoveOptions{Force: true, RemoveVolumes: true})
	return err
}

// removeLeftoverHelpers removes this agent's helper containers that are
// not running: left behind when the agent stopped between creating and
// removing one. Running ones are left alone (a `nook-agent firewall`
// command on the same node may be using one). It returns how many it
// removed.
func (d *docker) removeLeftoverHelpers(ctx context.Context) (int, error) {
	var candidates []container.Summary
	seen := map[string]bool{}
	for _, label := range []string{helperLabel + "=" + d.owner, legacyFirewallLabel + "=true"} {
		listCtx, cancel := context.WithTimeout(ctx, dockerTimeout)
		list, err := d.client.ContainerList(listCtx, client.ContainerListOptions{All: true, Filters: client.Filters{}.Add("label", label)})
		cancel()
		if err != nil {
			return 0, fmt.Errorf("list helper containers: %w", err)
		}
		for j := range list.Items {
			if id := list.Items[j].ID; !seen[id] {
				seen[id] = true
				candidates = append(candidates, list.Items[j])
			}
		}
	}
	removed := 0
	var errs []string
	for i := range candidates {
		c := &candidates[i]
		if c.State == container.StateRunning || c.State == container.StateRestarting || c.State == container.StatePaused {
			continue
		}
		if !d.ownsHelper(ctx, c) {
			continue
		}
		if err := d.removeHelper(ctx, c.ID); err != nil {
			errs = append(errs, err.Error())
			continue
		}
		removed++
	}
	if len(errs) > 0 {
		return removed, fmt.Errorf("remove leftover helper containers: %s", strings.Join(errs, "; "))
	}
	return removed, nil
}

// ownsHelper reports whether c is one of this agent's helpers: labeled
// with its owner, or an older firewall helper whose chain is its own.
func (d *docker) ownsHelper(ctx context.Context, c *container.Summary) bool {
	if owner, ok := c.Labels[helperLabel]; ok {
		return owner == d.owner
	}
	if c.Labels[legacyFirewallLabel] != "true" {
		return false
	}
	inspectCtx, cancel := context.WithTimeout(ctx, dockerTimeout)
	defer cancel()
	info, err := d.client.ContainerInspect(inspectCtx, c.ID, client.ContainerInspectOptions{})
	if err != nil || info.Container.Config == nil {
		return false
	}
	return slices.Contains(info.Container.Config.Env, "NOOK_CHAIN="+d.owner)
}

// isNotFound reports whether err is the engine's "no such container" or
// "no such volume" (the client marks errors with the errdefs kinds).
func isNotFound(err error) bool {
	return cerrdefs.IsNotFound(err)
}
