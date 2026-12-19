//go:build integration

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

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/the-asmit/nook/internal/platform/postgres"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/testinfra"
	"github.com/the-asmit/nook/migrations"
	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// removingAgent accepts StopDatabase commands with Remove and records the
// servers whose volumes it was told to delete.
type removingAgent struct {
	mu      sync.Mutex
	removed []string
}

func (a *removingAgent) Dispatch(_ context.Context, _ uuid.UUID, cmd *agentv1.Command, _ time.Duration) (*agentv1.CommandResult, error) {
	stop := cmd.GetStopDatabase()
	if stop == nil || !stop.GetRemove() {
		return nil, errors.New("unexpected command")
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.removed = append(a.removed, stop.GetServerId())
	return &agentv1.CommandResult{Result: &agentv1.CommandResult_Accepted{Accepted: &agentv1.Accepted{}}}, nil
}

// TestVolumesOfReplacedServersAreRemovedAfterTheirRetention: a replaced
// server that ran keeps its volume until it was replaced longer than the
// retention ago and a newer server has a base backup; then the leader's
// pass removes it, audited with the reason. Servers replaced recently,
// still running (not stopped) or on a node that is down are left alone,
// and so is the current server.
func TestVolumesOfReplacedServersAreRemovedAfterTheirRetention(t *testing.T) {
	ctx := context.Background()
	_, pgURL := testinfra.PostgresT(t)
	pool, err := pgxpool.New(ctx, pgURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err = postgres.Migrate(ctx, pool, migrations.FS, quiet); err != nil {
		t.Fatal(err)
	}
	var ready, dead uuid.UUID
	err = pool.QueryRow(ctx, `INSERT INTO nodes (name, status) VALUES ('up', 'ready') RETURNING id`).Scan(&ready)
	if err != nil {
		t.Fatal(err)
	}
	err = pool.QueryRow(ctx, `INSERT INTO nodes (name, status) VALUES ('down', 'dead') RETURNING id`).Scan(&dead)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	day := 24 * time.Hour
	// generation, state, node, ran, stopped, created (the next generation's
	// creation is when this one was replaced).
	servers := map[string]uuid.UUID{}
	for _, s := range []struct {
		name    string
		gen     int
		state   string
		node    uuid.UUID
		stopped bool
		created time.Duration
	}{
		{"old", 1, "fenced", ready, true, 20 * day},
		{"old on a dead node", 2, "fenced", dead, true, 10 * day},
		{"old, never stopped", 3, "failed", ready, false, 9 * day},
		{"recent", 4, "fenced", ready, true, 8 * day},
		{"current", 5, "running", ready, false, 2 * day},
	} {
		var id uuid.UUID
		err = pool.QueryRow(ctx, `INSERT INTO app_db_servers (generation, state, mode, cause, cause_at, node_id, node_name, memory_mb,
			superuser_password, password_key_version, backup_key_version, running_at, stopped_at)
			VALUES ($1, $2, 'restore', 'failover', $3, $4, 'n', 256, '\x00', 1, 1, $3, CASE WHEN $5 THEN $3::timestamptz END) RETURNING id`,
			s.gen, s.state, now.Add(-s.created), s.node, s.stopped).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		servers[s.name] = id
	}
	agent := &removingAgent{}
	ctl := &Controller{
		Deps: Deps{Store: store.NewStore(pool), Commander: agent, Logger: quiet},
		cfg:  Config{VolumeRetention: 7 * day}, now: time.Now,
	}
	pass := func() {
		t.Helper()
		after, planErr := ctl.planNeverRan(ctx, store.New(pool))
		if planErr != nil {
			t.Fatal(planErr)
		}
		for _, f := range after {
			f(ctx, func(_ context.Context, fn func(DB) error) error { return fn(pool) })
		}
	}

	pass()
	if len(agent.removed) != 0 {
		t.Fatalf("removed %v before any newer server had a base backup", agent.removed)
	}
	if _, err = pool.Exec(ctx, `UPDATE app_db_servers SET last_backup_at = now() WHERE generation = 5`); err != nil {
		t.Fatal(err)
	}
	pass()
	if want := []string{servers["old"].String()}; !slices.Equal(agent.removed, want) {
		t.Fatalf("removed %v, want only the old server %v", agent.removed, want)
	}
	states := map[string]string{}
	rows, err := pool.Query(ctx, `SELECT id::text, state::text FROM app_db_servers`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var id, state string
		if err := rows.Scan(&id, &state); err != nil {
			t.Fatal(err)
		}
		states[id] = state
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"old": "removed", "old on a dead node": "fenced", "old, never stopped": "failed", "recent": "fenced", "current": "running"} {
		if got := states[servers[name].String()]; got != want {
			t.Errorf("%s: state %s, want %s", name, got, want)
		}
	}
	var reason string
	if err := pool.QueryRow(ctx, `SELECT metadata->>'reason' FROM audit_log WHERE action = 'database.remove_server' AND target_id = $1`,
		servers["old"].String()).Scan(&reason); err != nil || reason != reasonRetention {
		t.Fatalf("audit: reason %q, %v", reason, err)
	}
	// The next pass has nothing left to do.
	pass()
	if len(agent.removed) != 1 {
		t.Fatalf("removed again: %v", agent.removed)
	}
}

// TestVolumesOnARemovedNodeAreRemovedAfterTheirRetention: the leader's
// pass only reaches nodes that are up, so the volume of a replaced server
// whose node was removed (the machine rejoined under a new identity) is
// removed when the node now holding it reports it, under the same
// retention rule, audited with its reason. A recent one stays, and so do
// a server on a node that is up (the pass's), the current server and
// volumes this installation does not know.
func TestVolumesOnARemovedNodeAreRemovedAfterTheirRetention(t *testing.T) {
	ctx := context.Background()
	_, pgURL := testinfra.PostgresT(t)
	pool, err := pgxpool.New(ctx, pgURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err = postgres.Migrate(ctx, pool, migrations.FS, quiet); err != nil {
		t.Fatal(err)
	}
	var here, gone uuid.UUID
	if err = pool.QueryRow(ctx, `INSERT INTO nodes (name, status) VALUES ('here', 'ready') RETURNING id`).Scan(&here); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, `INSERT INTO nodes (name, status, removed_at) VALUES ('gone', 'removed', now()) RETURNING id`).Scan(&gone); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	day := 24 * time.Hour
	// A server is replaced when the next generation is created; the old one
	// on the removed node was never recorded as stopped.
	servers := map[string]uuid.UUID{}
	for _, s := range []struct {
		name    string
		gen     int
		state   string
		node    uuid.UUID
		stopped bool
		created time.Duration
	}{
		{"old on a node that is up", 1, "fenced", here, true, 20 * day},
		{"old on the removed node", 2, "fenced", gone, false, 12 * day},
		{"recent on the removed node", 3, "failed", gone, true, 10 * day},
		{"current", 4, "running", here, false, 3 * day},
	} {
		var id uuid.UUID
		err = pool.QueryRow(ctx, `INSERT INTO app_db_servers (generation, state, mode, cause, cause_at, node_id, node_name, memory_mb,
			superuser_password, password_key_version, backup_key_version, running_at, stopped_at, last_backup_at)
			VALUES ($1, $2::text::app_db_server_state, 'restore', 'failover', $3, $4, 'n', 256, '\x00', 1, 1, $3, CASE WHEN $5 THEN $3::timestamptz END,
			CASE WHEN $2::text = 'running' THEN now() END) RETURNING id`,
			s.gen, s.state, now.Add(-s.created), s.node, s.stopped).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		servers[s.name] = id
	}
	agent := &removingAgent{}
	ctl := &Controller{
		Deps: Deps{Store: store.NewStore(pool), Commander: agent, Logger: quiet},
		cfg:  Config{VolumeRetention: 7 * day}, now: time.Now,
	}
	reported := []string{uuid.New().String(), "not-a-server"}
	for _, id := range servers {
		reported = append(reported, id.String())
	}
	ctl.volumesConnected(ctx, here, reported)
	if want := []string{servers["old on the removed node"].String()}; !slices.Equal(agent.removed, want) {
		t.Fatalf("removed %v, want only the old server on the removed node %v", agent.removed, want)
	}
	var state, reason string
	if err := pool.QueryRow(ctx, `SELECT state::text FROM app_db_servers WHERE id = $1`, servers["old on the removed node"]).Scan(&state); err != nil || state != "removed" {
		t.Fatalf("state %q, %v", state, err)
	}
	if err := pool.QueryRow(ctx, `SELECT metadata->>'reason' FROM audit_log WHERE action = 'database.remove_server' AND target_id = $1`,
		servers["old on the removed node"].String()).Scan(&reason); err != nil || reason != reasonNodeRemoved {
		t.Fatalf("audit: reason %q, %v", reason, err)
	}
	// Reported again (the next connection): nothing more to remove.
	ctl.volumesConnected(ctx, here, reported)
	if len(agent.removed) != 1 {
		t.Fatalf("removed again: %v", agent.removed)
	}
}
