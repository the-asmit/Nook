//go:build integration

package ratelimit

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	goredis "github.com/redis/go-redis/v9"

	"github.com/the-asmit/nook/internal/testinfra"
)

func TestFixedWindowLimit(t *testing.T) {
	_, url := testinfra.RedisT(t)
	opts, parseErr := goredis.ParseURL(url)
	if parseErr != nil {
		t.Fatal(parseErr)
	}
	client := goredis.NewClient(opts)
	t.Cleanup(func() { _ = client.Close() })
	l := New(client)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	rule := Rule{Name: "test", Limit: 3, Window: time.Hour}
	for i := range 3 {
		res, err := l.Allow(ctx, rule, "10.0.0.1")
		if err != nil || !res.Allowed {
			t.Fatalf("event %d: %+v %v", i, res, err)
		}
	}
	res, err := l.Allow(ctx, rule, "10.0.0.1")
	if err != nil || res.Allowed || res.RetryAfter <= 0 || res.RetryAfter > time.Hour {
		t.Fatalf("4th event: %+v %v", res, err)
	}
	// Other keys and other rules have their own counters.
	if res, _ := l.Allow(ctx, rule, "10.0.0.2"); !res.Allowed {
		t.Fatal("another key was limited")
	}
	if res, _ := l.Allow(ctx, Rule{Name: "other", Limit: 1, Window: time.Hour}, "10.0.0.1"); !res.Allowed {
		t.Fatal("another rule was limited")
	}
	// Every counter expires with its window.
	keys := client.Keys(ctx, keyPrefix+"*").Val()
	if len(keys) == 0 {
		t.Fatal("no counters stored")
	}
	for _, k := range keys {
		if ttl := client.PTTL(ctx, k).Val(); ttl <= 0 {
			t.Errorf("key %s has no expiry", k)
		}
	}
}

// TestBackoffGrowsAndClears: free failures cost nothing, then each one
// doubles the wait up to the cap; a success clears it; keys are separate.
func TestBackoffGrowsAndClears(t *testing.T) {
	_, url := testinfra.RedisT(t)
	opts, err := goredis.ParseURL(url)
	if err != nil {
		t.Fatal(err)
	}
	client := goredis.NewClient(opts)
	t.Cleanup(func() { _ = client.Close() })
	l := New(client)
	ctx := context.Background()
	b := &Backoff{Name: "test", Free: 2, Base: time.Second, Max: 4 * time.Second, Forget: time.Hour}
	key := EmailKey("Ada@Example.com ")
	if key != EmailKey("ada@example.com") || len(key) != 32 {
		t.Fatalf("email keys must ignore case and spaces: %q", key)
	}
	var delays []time.Duration
	for range 6 {
		d, err := l.Fail(ctx, b, key)
		if err != nil {
			t.Fatal(err)
		}
		delays = append(delays, d)
	}
	want := []time.Duration{0, 0, time.Second, 2 * time.Second, 4 * time.Second, 4 * time.Second}
	for i := range want {
		if delays[i] != want[i] {
			t.Fatalf("delays %v, want %v", delays, want)
		}
	}
	if w, err := l.Wait(ctx, b, key); err != nil || w <= 3*time.Second || w > 4*time.Second {
		t.Fatalf("wait %v, %v", w, err)
	}
	if w, _ := l.Wait(ctx, b, EmailKey("other@example.com")); w != 0 {
		t.Fatalf("another key waits %v", w)
	}
	if err := l.Succeed(ctx, b, key); err != nil {
		t.Fatal(err)
	}
	if w, _ := l.Wait(ctx, b, key); w != 0 {
		t.Fatalf("after success, wait %v", w)
	}
	if d, _ := l.Fail(ctx, b, key); d != 0 {
		t.Fatalf("after success the count restarted at %v", d)
	}
}

// TestAttemptsCountBeforeTheyAreChecked: a burst of parallel attempts gets
// only the free ones and the one that starts the wait; the rest wait.
func TestAttemptsCountBeforeTheyAreChecked(t *testing.T) {
	_, url := testinfra.RedisT(t)
	opts, err := goredis.ParseURL(url)
	if err != nil {
		t.Fatal(err)
	}
	client := goredis.NewClient(opts)
	t.Cleanup(func() { _ = client.Close() })
	l := New(client)
	ctx := context.Background()
	b := &Backoff{Name: "burst", Free: 5, Base: time.Minute, Max: time.Hour, Forget: time.Hour}
	var wg sync.WaitGroup
	var allowed atomic.Int32
	for range 200 {
		wg.Go(func() {
			w, err := l.Attempt(ctx, b, "victim")
			if err != nil {
				t.Error(err)
				return
			}
			if w == 0 {
				allowed.Add(1)
			}
		})
	}
	wg.Wait()
	if n := allowed.Load(); n != 6 {
		t.Fatalf("%d of 200 parallel attempts went ahead, want 6", n)
	}
	if err := l.Succeed(ctx, b, "victim"); err != nil {
		t.Fatal(err)
	}
	if w, err := l.Attempt(ctx, b, "victim"); err != nil || w != 0 {
		t.Fatalf("after a success: wait %v, %v", w, err)
	}
}
