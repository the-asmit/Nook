package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/the-asmit/nook/internal/agentlink"
	"github.com/the-asmit/nook/internal/nodes"
	"github.com/the-asmit/nook/internal/pki"
	"github.com/the-asmit/nook/internal/platform/config"
	"github.com/the-asmit/nook/internal/platform/postgres"
	"github.com/the-asmit/nook/internal/store"
)

// joinTokenConfig is what `join-token` needs: the database and the CA,
// the same values the server uses.
type joinTokenConfig struct {
	Postgres postgres.Config
	GRPC     agentlink.Config
}

// Validate checks the configuration.
func (c *joinTokenConfig) Validate() error {
	return errors.Join(c.Postgres.Validate(), c.GRPC.Validate())
}

// joinTokenTimeout bounds the whole command.
const joinTokenTimeout = 30 * time.Second

// runJoinToken implements `nook-server join-token`: it creates a
// single-use join token with the server's own database credentials, for
// the first node of an installation nobody has signed in to yet. It prints
// what `nook-agent join` needs as NAME=value lines.
func runJoinToken(args []string, environ map[string]string, stdout, stderr io.Writer) int {
	fail := func(code int, err error) int {
		_, _ = fmt.Fprintf(stderr, "join-token: %v\n", err)
		return code
	}
	flags := flag.NewFlagSet("join-token", flag.ContinueOnError)
	flags.SetOutput(stderr)
	ttl := flags.Duration("ttl", 10*time.Minute, "how long the token can be used")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	cfg, err := config.Load[joinTokenConfig](environ)
	if err != nil {
		return fail(2, fmt.Errorf("invalid configuration: %w", err))
	}
	// Loaded, never created: a token for a CA the running server does not
	// use would send the agent to a server it then refuses.
	if _, err = os.Stat(cfg.GRPC.CAPath); err != nil {
		return fail(1, fmt.Errorf("start nook-server once first, it creates its CA: %w", err))
	}
	ca, _, err := pki.LoadOrCreateCA(cfg.GRPC.CAPath)
	if err != nil {
		return fail(1, err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, joinTokenTimeout)
	defer cancel()
	pool, err := postgres.NewPool(ctx, &cfg.Postgres, "nook-server-join-token")
	if err != nil {
		return fail(1, err)
	}
	defer pool.Close()
	token, err := nodes.CreateOperatorJoinToken(ctx, store.NewStore(pool), *ttl)
	if err != nil {
		return fail(1, err)
	}
	_, _ = fmt.Fprintf(stdout, "NOOK_JOIN_TOKEN=%s\nNOOK_JOIN_CA_HASH=%s\n", token, ca.Fingerprint())
	return 0
}
