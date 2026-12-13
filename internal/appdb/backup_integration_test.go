//go:build integration

package appdb

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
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

// backupAgent answers BackupDatabase commands as configured.
type backupAgent struct {
	mu     sync.Mutex
	answer func(ctx context.Context) (*agentv1.CommandResult, error)
	sent   int
}

func (a *backupAgent) Dispatch(ctx context.Context, _ uuid.UUID, cmd *agentv1.Command, _ time.Duration) (*agentv1.CommandResult, error) {
	if cmd.GetBackupDatabase() == nil {
		return nil, errors.New("unexpected command")
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.sent++
	return a.answer(ctx)
}

func accepted(context.Context) (*agentv1.CommandResult, error) {
	return &agentv1.CommandResult{Result: &agentv1.CommandResult_Accepted{Accepted: &agentv1.Accepted{}}}, nil
}

func busy(context.Context) (*agentv1.CommandResult, error) {
	return &agentv1.CommandResult{Result: &agentv1.CommandResult_Error{Error: &agentv1.CommandError{
		Code: agentv1.CommandErrorCode_COMMAND_ERROR_CODE_BUSY, Message: "an operation on this database server is in progress; try again",
	}}}, nil
}

// leaderWith runs queries for a leader whose session ends with ctx, as the
// lock connection does: a deposed leader's writes fail.
func leaderWith(pool *pgxpool.Pool) With {
	return func(ctx context.Context, fn func(DB) error) error {
		if err := ctx.Err(); err != nil {
			return fmt.Errorf("leader session: %w", err)
		}
		return fn(pool)
	}
}

type backupFixture struct {
	pool  *pgxpool.Pool
	agent *backupAgent
	ctl   *Controller
	now   time.Time
	srv   uuid.UUID
}

func newBackupFixture(t *testing.T) *backupFixture {
	t.Helper()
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
	// Postgres keeps microseconds, so the clock does too.
	f := &backupFixture{pool: pool, agent: &backupAgent{answer: accepted}, now: time.Now().Truncate(time.Microsecond)}
	var nodeID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO nodes (name) VALUES ('db-node') RETURNING id`).Scan(&nodeID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO app_db_servers (generation, state, mode, cause, node_id, node_name, memory_mb,
		superuser_password, password_key_version, backup_key_version, address, port, running_at)
		VALUES (1, 'running', 'init', 'first', $1, 'db-node', 256, '\x00', 1, 1, '10.0.0.5', 5432, now()) RETURNING id`, nodeID).Scan(&f.srv); err != nil {
		t.Fatal(err)
	}
	f.ctl = &Controller{
		Deps: Deps{Store: store.NewStore(pool), Commander: f.agent, Logger: quiet},
		cfg:  Config{BackupInterval: 24 * time.Hour, Retention: 7 * 24 * time.Hour},
		now:  func() time.Time { return f.now },
	}
	return f
}

func (f *backupFixture) server(t *testing.T, ctx context.Context) store.AppDbServer {
	t.Helper()
	s, err := store.New(f.pool).GetDBServer(ctx, f.srv)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// pass runs the backup part of a leader's pass: decide, then the follow-up.
func (f *backupFixture) pass(t *testing.T, ctx context.Context) bool {
	t.Helper()
	srv := f.server(t, context.WithoutCancel(ctx))
	fu, err := f.ctl.planBackup(ctx, store.New(f.pool), &srv)
	if err != nil {
		t.Fatal(err)
	}
	if fu == nil {
		return false
	}
	fu(ctx, leaderWith(f.pool))
	return true
}

// TestBackupClaimSurvivesLosingLeadershipWhileSending: the leader claims
// the first base backup and loses leadership while the command is on its
// way, so it can neither learn whether the agent got it nor release the
// claim. The next leader leaves the claim alone for a minute, then sends
// it again: the agent answers BUSY (it did get the first one) or accepts
// it (it did not), and either confirms the claim; nothing waits 13 hours.
func TestBackupClaimSurvivesLosingLeadershipWhileSending(t *testing.T) {
	for _, tc := range []struct {
		name   string
		answer func(context.Context) (*agentv1.CommandResult, error)
	}{
		{"agent got the first command", busy},
		{"agent never got it", accepted},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newBackupFixture(t)
			leaderA, lose := context.WithCancel(context.Background())
			f.agent.answer = func(ctx context.Context) (*agentv1.CommandResult, error) {
				lose() // the lock connection fails exactly now
				return nil, fmt.Errorf("wait for command result: %w", ctx.Err())
			}
			if !f.pass(t, leaderA) {
				t.Fatal("no backup was claimed")
			}
			s := f.server(t, context.Background())
			if s.BackupStartedAt == nil || s.BackupConfirmedAt != nil || s.LastBackupError != "" {
				t.Fatalf("after losing leadership: started %v, confirmed %v, error %q", s.BackupStartedAt, s.BackupConfirmedAt, s.LastBackupError)
			}

			leaderB := context.Background()
			f.agent.answer = tc.answer
			f.now = f.now.Add(30 * time.Second)
			if f.pass(t, leaderB) || f.agent.sent != 1 {
				t.Fatalf("a claim younger than a minute was sent again (%d commands)", f.agent.sent)
			}
			f.now = f.now.Add(31 * time.Second)
			if !f.pass(t, leaderB) || f.agent.sent != 2 {
				t.Fatalf("the unconfirmed claim was not sent again (%d commands)", f.agent.sent)
			}
			s = f.server(t, context.Background())
			if s.BackupStartedAt == nil || !s.BackupStartedAt.Equal(f.now) || s.BackupConfirmedAt == nil || s.LastBackupError != "" {
				t.Fatalf("after sending again: started %v (want %v), confirmed %v, error %q", s.BackupStartedAt, f.now, s.BackupConfirmedAt, s.LastBackupError)
			}
			// A confirmed claim is the agent's until it reports the end.
			f.now = f.now.Add(10 * time.Minute)
			if f.pass(t, leaderB) || f.agent.sent != 2 {
				t.Fatalf("a confirmed claim was sent again (%d commands)", f.agent.sent)
			}
			if err := store.New(f.pool).DBServerBackupFinished(context.Background(), store.DBServerBackupFinishedParams{ID: f.srv, Ok: true, BackupName: "base_1"}); err != nil {
				t.Fatal(err)
			}
			s = f.server(t, context.Background())
			if s.BackupStartedAt != nil || s.BackupConfirmedAt != nil || s.LastBackupAt == nil {
				t.Fatalf("after the backup ended: started %v, confirmed %v, last %v", s.BackupStartedAt, s.BackupConfirmedAt, s.LastBackupAt)
			}
		})
	}
}

// TestBackupResendFailureReleasesTheClaim: sending an unconfirmed claim
// again can still fail (the agent refuses); that releases the claim with
// the reason, and the next pass claims a fresh backup.
func TestBackupResendFailureReleasesTheClaim(t *testing.T) {
	f := newBackupFixture(t)
	leaderA, lose := context.WithCancel(context.Background())
	f.agent.answer = func(ctx context.Context) (*agentv1.CommandResult, error) {
		lose()
		return nil, fmt.Errorf("wait for command result: %w", ctx.Err())
	}
	f.pass(t, leaderA)
	f.agent.answer = func(context.Context) (*agentv1.CommandResult, error) {
		return &agentv1.CommandResult{Result: &agentv1.CommandResult_Error{Error: &agentv1.CommandError{
			Code: agentv1.CommandErrorCode_COMMAND_ERROR_CODE_FAILED, Message: "the server is not running",
		}}}, nil
	}
	f.now = f.now.Add(61 * time.Second)
	if !f.pass(t, context.Background()) {
		t.Fatal("the unconfirmed claim was not sent again")
	}
	s := f.server(t, context.Background())
	if s.BackupStartedAt != nil || s.LastBackupError != "the server is not running" {
		t.Fatalf("after a refused resend: started %v, error %q", s.BackupStartedAt, s.LastBackupError)
	}
	f.agent.answer = accepted
	if !f.pass(t, context.Background()) || f.server(t, context.Background()).BackupConfirmedAt == nil {
		t.Fatal("the next pass did not claim and confirm a fresh backup")
	}
}
