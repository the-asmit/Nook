//go:build integration

package server

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	dockerclient "github.com/moby/moby/client"

	"github.com/the-asmit/nook/internal/testinfra"
)

// TestDatabaseStartThatNeverRanLeavesNoVolume: a database server whose
// start fails (the plain PostgreSQL image exits without its own password
// variable) gets an empty volume; the leader removes that volume and marks
// the server removed, audited. A leftover volume of such a server is also
// removed when an agent reconnects and reports it, while a volume this
// installation does not know is left alone.
func TestDatabaseStartThatNeverRanLeavesNoVolume(t *testing.T) {
	d := startDBEnv(t, map[string]string{"NOOK_APPDB_IMAGE": testinfra.PostgresImage})
	d.newRuntimeApp(d.alice, d.ws, "notes", nil)
	expectStatus(t, d.as(d.alice, http.MethodPost, dbURL(d.ws, "notes"), nil), http.StatusAccepted, "create the database")

	var failed serverRow
	eventually(t, 3*time.Minute, "a failed start to be removed with its volume", func() bool {
		for _, s := range d.servers() {
			if s.State == "removed" && s.RunningAt == nil && !volumeExists(t, "nook-db-"+s.ID.String()) {
				failed = s
				return true
			}
		}
		return false
	})
	var lastError, reason string
	if err := d.db.QueryRow(t.Context(), "SELECT last_error FROM app_db_servers WHERE id = $1", failed.ID).Scan(&lastError); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(lastError, "exited") {
		t.Fatalf("the server did not fail by exiting (so its volume may never have existed): %q", lastError)
	}
	if err := d.db.QueryRow(t.Context(), `SELECT metadata->>'reason' FROM audit_log
		WHERE action = 'database.remove_server' AND target_id = $1`, failed.ID.String()).Scan(&reason); err != nil || reason != "never ran" {
		t.Fatalf("audit of the removal: %q, %v", reason, err)
	}
	for _, s := range d.servers() {
		if s.RunningAt != nil {
			t.Fatalf("a server ran with an image that cannot start: %+v", s)
		}
	}

	// A volume left from before (a node that rejoined under a new identity
	// keeps the old one's volumes), and one of another installation.
	docker := dockerClient(t)
	leftover, foreign := "nook-db-"+failed.ID.String(), "nook-db-"+uuid.NewV7().String()
	for _, name := range []string{leftover, foreign} {
		if _, err := docker.VolumeCreate(t.Context(), dockerclient.VolumeCreateOptions{Name: name}); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		_, _ = docker.VolumeRemove(ctx, foreign, dockerclient.VolumeRemoveOptions{Force: true})
	})
	d.agent.stop()
	if ok, _ := d.agent.exited(15 * time.Second); !ok {
		t.Fatal("the agent did not stop")
	}
	cfg := agentConfigWith(t, d.agentState, d.agentOverrides)
	runConfiguredAgent(t, &cfg, agentLogger(t, "restarted"))
	eventually(t, time.Minute, "the reconnected agent's leftover volume to be removed", func() bool {
		return !volumeExists(t, leftover)
	})
	if !volumeExists(t, foreign) {
		t.Fatal("a volume of a server this installation does not know was removed")
	}
}
