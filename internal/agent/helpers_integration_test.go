//go:build integration

package agent

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/client"

	"github.com/the-asmit/nook/internal/testinfra"
)

// testOwner is a helper owner of the test's own (shaped like the
// integration tests' firewall chains), so tests never touch another
// agent's helpers. When the test ends, any helper still labeled with it
// is removed: a test's owner never runs again, so no later sweep would.
func testOwner(t *testing.T) string {
	t.Helper()
	owner := "NT" + strings.ToUpper(randomHex(t, 5))
	t.Cleanup(func() { removeHelpersOf(t, owner) })
	return owner
}

// removeHelpersOf removes every container labeled as owner's helper.
func removeHelpersOf(t *testing.T, owner string) {
	t.Helper()
	d, err := newDocker(owner)
	if err != nil {
		t.Error(err)
		return
	}
	defer func() { _ = d.close() }()
	for _, id := range helpersOf(t, d, owner) {
		if err := d.removeHelper(context.Background(), id); err != nil && !isNotFound(err) {
			t.Errorf("remove the test's helper %s: %v", id, err)
		}
	}
}

// helpersOf lists the IDs of every container labeled with owner.
func helpersOf(t *testing.T, d *docker, owner string) []string {
	t.Helper()
	list, err := d.client.ContainerList(context.Background(), client.ContainerListOptions{All: true, Filters: client.Filters{}.Add("label", helperLabel+"="+owner)})
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]string, 0, len(list.Items))
	for i := range list.Items {
		ids = append(ids, list.Items[i].ID)
	}
	return ids
}

// TestHelpersLeaveNoContainersBehind: on a real engine, a helper that ran,
// one whose start failed and one whose context was gone leave no
// container; at startup the agent removes the helpers it left behind
// (and older firewall helpers of its chain) once they are old enough, not
// young or running ones, another agent's or anything else.
func TestHelpersLeaveNoContainersBehind(t *testing.T) {
	ctx := context.Background()
	owner, otherOwner := testOwner(t), testOwner(t)
	d, err := newDocker(owner)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = d.close() })
	if err = d.ensureImage(ctx, testinfra.BusyboxImage); err != nil {
		t.Fatal(err)
	}
	spec := func(cmd ...string) client.ContainerCreateOptions {
		return client.ContainerCreateOptions{Config: &container.Config{Image: testinfra.BusyboxImage, Cmd: cmd}, HostConfig: &container.HostConfig{NetworkMode: "none"}}
	}

	if code, out, runErr := d.runOnce(ctx, spec("sh", "-c", "echo done")); runErr != nil || code != 0 || strings.TrimSpace(out) != "done" {
		t.Fatalf("runOnce() = %d, %q, %v", code, out, runErr)
	}
	if _, _, err = d.runOnce(ctx, spec("/no/such/program")); err == nil {
		t.Fatal("a helper that cannot start succeeded")
	}
	gone, cancel := context.WithCancel(ctx)
	cancel()
	if _, _, err = d.runOnce(gone, spec("true")); err == nil {
		t.Fatal("a helper with an ended context succeeded")
	}
	if left := helpersOf(t, d, owner); len(left) != 0 {
		t.Fatalf("helpers left behind: %v", left)
	}

	// Leftovers as an agent that stopped mid-run leaves them.
	create := func(labels map[string]string, env []string, cmd ...string) string {
		t.Helper()
		created, createErr := d.client.ContainerCreate(ctx, client.ContainerCreateOptions{
			Config:     &container.Config{Image: testinfra.BusyboxImage, Labels: labels, Env: env, Cmd: cmd},
			HostConfig: &container.HostConfig{NetworkMode: "none"},
		})
		if createErr != nil {
			t.Fatal(createErr)
		}
		t.Cleanup(func() { _ = d.removeHelper(ctx, created.ID) })
		return created.ID
	}
	mine := create(map[string]string{helperLabel: owner}, nil, "true")
	running := create(map[string]string{helperLabel: owner}, nil, "sleep", "300")
	if _, err = d.client.ContainerStart(ctx, running, client.ContainerStartOptions{}); err != nil {
		t.Fatal(err)
	}
	others := create(map[string]string{helperLabel: otherOwner}, nil, "true")
	legacyMine := create(map[string]string{legacyFirewallLabel: "true"}, []string{"NOOK_CHAIN=" + owner}, "true")
	legacyOther := create(map[string]string{legacyFirewallLabel: "true"}, []string{"NOOK_CHAIN=" + otherOwner}, "true")
	unrelated := create(map[string]string{"nook.test": owner}, nil, "true")

	if n, sweepErr := d.removeLeftoverHelpers(ctx); sweepErr != nil || n != 0 {
		t.Fatalf("a sweep right after they were created removed %d (%v), want none: they may be about to start", n, sweepErr)
	}
	d.now = func() time.Time { return time.Now().Add(time.Hour) }
	n, err := d.removeLeftoverHelpers(ctx)
	if err != nil {
		t.Fatal(err)
	}
	exists := func(id string) bool {
		_, inspectErr := d.client.ContainerInspect(ctx, id, client.ContainerInspectOptions{})
		return inspectErr == nil
	}
	for _, id := range []string{mine, legacyMine} {
		if exists(id) {
			t.Errorf("leftover %s was not removed", id)
		}
	}
	for _, id := range []string{running, others, legacyOther, unrelated} {
		if !exists(id) {
			t.Errorf("%s was removed, though not a leftover of this agent", id)
		}
	}
	// Other leftovers of this owner may exist only if the test created them.
	if n != 2 {
		t.Errorf("removed %d, want 2", n)
	}
	if left := helpersOf(t, d, owner); !slices.Equal(left, []string{running}) {
		t.Errorf("this agent's helpers after the sweep: %v, want only the running one", left)
	}
}
