//go:build integration

package mail

import (
	"context"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	goredis "github.com/redis/go-redis/v9"

	"github.com/the-asmit/nook/internal/secrets"
	"github.com/the-asmit/nook/internal/testinfra"
)

// TestQueueDeliversSealedMessagesAndRetries: a queued email sits sealed in
// Redis (its link is not readable there), a refused attempt is retried,
// and a delivered one leaves the queue.
func TestQueueDeliversSealedMessagesAndRetries(t *testing.T) {
	ctx := context.Background()
	_, redisURL := testinfra.RedisT(t)
	opts, err := goredis.ParseURL(redisURL)
	if err != nil {
		t.Fatal(err)
	}
	rdb := goredis.NewClient(opts)
	t.Cleanup(func() { _ = rdb.Close() })
	line, err := secrets.NewKeyLine(1)
	if err != nil {
		t.Fatal(err)
	}
	ring, err := secrets.ParseKeyring(line)
	if err != nil {
		t.Fatal(err)
	}
	q := NewQueue(rdb, ring)
	link := "https://nook.example.test/verify?token=secret-link-value"
	m, err := Render(KindVerify, "ada@example.com", &Data{Site: "https://nook.example.test", Link: link, Action: "Confirm", Expires: "24 hours"})
	if err != nil {
		t.Fatal(err)
	}
	if err = q.Enqueue(ctx, &m); err != nil {
		t.Fatal(err)
	}
	entries, err := rdb.XRange(ctx, queueStream, "-", "+").Result()
	if err != nil || len(entries) != 1 {
		t.Fatalf("queue: %v %v", entries, err)
	}
	for _, v := range entries[0].Values {
		if s, _ := v.(string); strings.Contains(s, "secret-link-value") || strings.Contains(s, "ada@example.com") {
			t.Fatal("the queued email is readable in Redis")
		}
	}

	srv := startSMTP(t, 1) // the first attempt is refused
	cfg := testConfig(srv.port())
	w, err := NewWorker(q, NewSender(&cfg), "test", slog.New(slog.NewTextHandler(io.Discard, nil)), prometheus.NewRegistry())
	if err != nil {
		t.Fatal(err)
	}
	w.retryAfter = 200 * time.Millisecond
	runCtx, stop := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() { w.Run(runCtx); close(done) }()
	t.Cleanup(func() { stop(); <-done })

	deadline := time.Now().Add(30 * time.Second)
	for len(srv.messages()) == 0 {
		if time.Now().After(deadline) {
			t.Fatal("the email was never delivered after the refused attempt")
		}
		time.Sleep(50 * time.Millisecond)
	}
	got := srv.messages()[0]
	if !strings.Contains(got, "Confirm your email address") || !strings.Contains(got, "secret-link-value") {
		t.Fatalf("delivered %q", got)
	}
	for time.Now().Before(deadline) {
		n, _ := rdb.XLen(ctx, queueStream).Result()
		if n == 0 {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("the delivered email stayed in the queue")
}
