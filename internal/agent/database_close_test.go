package agent

import (
	"context"
	"runtime"
	"strconv"
	"sync/atomic"
	"testing"
)

// TestClosingWaitsForEveryClaimedOperation: close refuses new operations
// and returns only after the claimed ones ended. Each operation keeps
// running until close has begun, so a close that did not wait would be
// seen returning while it runs. With -race, it also checks that claiming
// never adds to the WaitGroup while close waits on it.
func TestClosingWaitsForEveryClaimedOperation(t *testing.T) {
	for round := range 200 {
		d := &databases{ctx: context.Background(), busy: map[string]string{}, stopping: map[string]bool{}}
		var closeReturned, early atomic.Bool
		closing := func() bool {
			d.mu.Lock()
			defer d.mu.Unlock()
			return d.ctx == nil
		}
		for i := range 4 {
			id := strconv.Itoa(round) + "-" + strconv.Itoa(i)
			if _, ok := d.claim(id, "op"); !ok {
				t.Fatalf("round %d: claim refused before close", round)
			}
			go func() {
				defer d.release(id)
				for !closing() {
					runtime.Gosched()
				}
				if closeReturned.Load() {
					early.Store(true)
				}
			}()
		}
		d.close()
		closeReturned.Store(true)
		if early.Load() {
			t.Fatalf("round %d: close returned while a claimed operation still ran", round)
		}
		if _, ok := d.claim("late", "op"); ok {
			t.Fatal("an operation was claimed after close")
		}
	}
}
