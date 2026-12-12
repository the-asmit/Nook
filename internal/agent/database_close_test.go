package agent

import (
	"context"
	"runtime"
	"strconv"
	"sync/atomic"
	"testing"

	"google.golang.org/protobuf/types/known/timestamppb"

	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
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

// TestDuplicateBackupIsBusy: a backup command for a server whose backup
// already runs (sent again by a new leader) answers BUSY, which the
// control plane takes as confirmation, not FAILED.
func TestDuplicateBackupIsBusy(t *testing.T) {
	m, err := newAgentMetrics()
	if err != nil {
		t.Fatal(err)
	}
	id := "01a26a3c-2de6-7a22-9c87-d4513d81c7aa"
	a := &Agent{metrics: m, databases: &databases{
		ctx: context.Background(), busy: map[string]string{"backup:" + id: "backup"}, stopping: map[string]bool{},
	}}
	cmd := &agentv1.Command{CommandId: "c1", Kind: &agentv1.Command_BackupDatabase{BackupDatabase: &agentv1.BackupDatabaseCommand{
		ServerId: id, RetainAfter: timestamppb.Now(),
	}}}
	res := a.execute(context.Background(), cmd)
	if res.GetError().GetCode() != agentv1.CommandErrorCode_COMMAND_ERROR_CODE_BUSY {
		t.Fatalf("result %v, want BUSY", res)
	}
	cmd.Kind = &agentv1.Command_BackupDatabase{BackupDatabase: &agentv1.BackupDatabaseCommand{ServerId: "bad"}}
	if res := a.execute(context.Background(), cmd); res.GetError().GetCode() != agentv1.CommandErrorCode_COMMAND_ERROR_CODE_FAILED {
		t.Fatalf("invalid command: %v, want FAILED", res)
	}
}
