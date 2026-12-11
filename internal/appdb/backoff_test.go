package appdb

import (
	"testing"
	"time"
)

func TestRetryBackoffDoublesUpToTheCap(t *testing.T) {
	for _, c := range []struct {
		failures int64
		want     time.Duration
	}{
		{0, 30 * time.Second},
		{1, 30 * time.Second},
		{2, time.Minute},
		{3, 2 * time.Minute},
		{7, 30 * time.Minute},
		{447, 30 * time.Minute},
	} {
		if got := retryBackoff(c.failures); got != c.want {
			t.Errorf("%d failures: %s, want %s", c.failures, got, c.want)
		}
	}
	// What the Dec 2 outage would have cost: ten hours of failures.
	attempts, elapsed := int64(0), time.Duration(0)
	for elapsed < 10*time.Hour {
		attempts++
		elapsed += retryBackoff(attempts)
	}
	if attempts > 30 {
		t.Fatalf("%d attempts in ten hours, want at most 30", attempts)
	}
}
