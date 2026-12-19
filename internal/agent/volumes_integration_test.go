//go:build integration

package agent

import (
	"context"
	"testing"
	"uuid"

	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/api/types/mount"
	"github.com/moby/moby/client"

	"github.com/the-asmit/nook/internal/testinfra"
)

// anonymousVolumeSpec is a busybox container with an anonymous volume, as
// an image that declares a VOLUME gets one; the label finds it afterwards.
func anonymousVolumeSpec(label string) client.ContainerCreateOptions {
	return client.ContainerCreateOptions{
		Config: &container.Config{Image: testinfra.BusyboxImage, Cmd: []string{"true"}},
		HostConfig: &container.HostConfig{Mounts: []mount.Mount{{
			Type: mount.TypeVolume, Target: "/scratch",
			VolumeOptions: &mount.VolumeOptions{Labels: map[string]string{"nook.test.volume": label}},
		}}},
	}
}

func volumesLabeled(t *testing.T, d *docker, label string) int {
	t.Helper()
	list, err := d.client.VolumeList(context.Background(), client.VolumeListOptions{Filters: client.Filters{}.Add("label", "nook.test.volume="+label)})
	if err != nil {
		t.Fatal(err)
	}
	return len(list.Items)
}

// TestHelperAndAppContainersLeaveNoVolumes: the agent's one-shot helpers
// (the BuildKit start-up check among them) and removed app containers take
// their anonymous volumes with them; they used to pile up by the thousand.
func TestHelperAndAppContainersLeaveNoVolumes(t *testing.T) {
	ctx := context.Background()
	d, err := newDocker(testOwner(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = d.close() })
	err = testinfra.EnsureImage(ctx, testinfra.BusyboxImage)
	if err != nil {
		t.Fatal(err)
	}

	helper := uuid.NewV7().String()
	code, _, err := d.runOnce(ctx, anonymousVolumeSpec(helper))
	if err != nil || code != 0 {
		t.Fatalf("run the helper: %d, %v", code, err)
	}
	if n := volumesLabeled(t, d, helper); n != 0 {
		t.Fatalf("the helper left %d volumes", n)
	}

	app := uuid.NewV7().String()
	created, err := d.client.ContainerCreate(ctx, anonymousVolumeSpec(app))
	if err != nil {
		t.Fatal(err)
	}
	if n := volumesLabeled(t, d, app); n != 1 {
		t.Fatalf("the container has %d volumes, want 1", n)
	}
	m, _ := testInstances(t)
	m.removeContainer(ctx, created.ID, "")
	if n := volumesLabeled(t, d, app); n != 0 {
		t.Fatalf("the removed app container left %d volumes", n)
	}
}
