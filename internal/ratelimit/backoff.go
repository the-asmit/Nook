package ratelimit

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

// Backoff slows down repeated failures (a wrong password, a wrong code)
// for one key: the first Free failures cost nothing, then each makes the
// next attempt wait twice as long as the one before, from Base up to Max.
// A success clears the count, and failures older than Forget no longer
// count. Nothing is ever locked for good: someone guessing at an account
// can slow it down, never lock its owner out for longer than Max.
type Backoff struct {
	// Name namespaces the keys, e.g. "signin_account".
	Name   string
	Free   int
	Base   time.Duration
	Max    time.Duration
	Forget time.Duration
}

// backoffKeyPrefix keeps backoff state apart from other Redis data.
const backoffKeyPrefix = "nook:backoff:"

// failScript counts a failure and, past the free ones, sets when the next
// attempt may come, using Redis' clock so every instance agrees. It
// returns the delay in milliseconds.
var failScript = goredis.NewScript(`
local t = redis.call("TIME")
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local n = redis.call("HINCRBY", KEYS[1], "n", 1)
local free, base, cap, forget = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4])
local delay = 0
if n > free then
  delay = base * 2 ^ (n - free - 1)
  if delay > cap then delay = cap end
  redis.call("HSET", KEYS[1], "until", now + delay)
end
redis.call("PEXPIRE", KEYS[1], forget)
return delay
`)

// attemptScript refuses while key waits; otherwise it counts the attempt
// (as a failure, until Succeed clears it) and, past the free ones, sets the
// next wait. Checking and counting in one step means a burst of parallel
// attempts cannot all pass before the first failure is counted. It returns
// {1, 0} when the attempt may go ahead and {0, milliseconds left} when not.
var attemptScript = goredis.NewScript(`
local t = redis.call("TIME")
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local u = tonumber(redis.call("HGET", KEYS[1], "until") or "0")
if u > now then return {0, u - now} end
local n = redis.call("HINCRBY", KEYS[1], "n", 1)
local free, base, cap, forget = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4])
if n > free then
  local delay = base * 2 ^ (n - free - 1)
  if delay > cap then delay = cap end
  redis.call("HSET", KEYS[1], "until", now + delay)
end
redis.call("PEXPIRE", KEYS[1], forget)
return {1, 0}
`)

// waitScript returns how many milliseconds remain before the next attempt.
var waitScript = goredis.NewScript(`
local u = redis.call("HGET", KEYS[1], "until")
if not u then return 0 end
local t = redis.call("TIME")
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local left = tonumber(u) - now
if left < 0 then return 0 end
return left
`)

func (b *Backoff) key(key string) string { return backoffKeyPrefix + b.Name + ":" + key }

// Wait returns how long key must wait before its next attempt (0: now).
func (l *Limiter) Wait(ctx context.Context, b *Backoff, key string) (time.Duration, error) {
	ms, err := waitScript.Run(ctx, l.client, []string{b.key(key)}).Int64()
	if err != nil {
		return 0, fmt.Errorf("backoff %s: %w", b.Name, err)
	}
	return time.Duration(ms) * time.Millisecond, nil
}

// Fail records a failure for key and returns the wait it causes.
func (l *Limiter) Fail(ctx context.Context, b *Backoff, key string) (time.Duration, error) {
	ms, err := failScript.Run(ctx, l.client, []string{b.key(key)}, b.Free, b.Base.Milliseconds(), b.Max.Milliseconds(), b.Forget.Milliseconds()).Int64()
	if err != nil {
		return 0, fmt.Errorf("backoff %s: %w", b.Name, err)
	}
	return time.Duration(ms) * time.Millisecond, nil
}

// Attempt starts an attempt for key: it returns the time left to wait (and
// counts nothing) while key is slowed down, and otherwise 0 after counting
// the attempt as a failure, which Succeed clears when it turns out right.
func (l *Limiter) Attempt(ctx context.Context, b *Backoff, key string) (time.Duration, error) {
	res, err := attemptScript.Run(ctx, l.client, []string{b.key(key)}, b.Free, b.Base.Milliseconds(), b.Max.Milliseconds(), b.Forget.Milliseconds()).Int64Slice()
	if err != nil {
		return 0, fmt.Errorf("backoff %s: %w", b.Name, err)
	}
	if len(res) != 2 {
		return 0, fmt.Errorf("backoff %s: unexpected answer %v", b.Name, res)
	}
	if res[0] == 1 {
		return 0, nil
	}
	return time.Duration(max(res[1], 1)) * time.Millisecond, nil
}

// Succeed clears key's failures.
func (l *Limiter) Succeed(ctx context.Context, b *Backoff, key string) error {
	if err := l.client.Del(ctx, b.key(key)).Err(); err != nil {
		return fmt.Errorf("backoff %s: %w", b.Name, err)
	}
	return nil
}

// EmailKey turns an email address into a key that does not store the
// address itself in Redis.
func EmailKey(email string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(email))))
	return hex.EncodeToString(sum[:16])
}
