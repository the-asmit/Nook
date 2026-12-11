package appdb

import (
	"testing"
	"time"

	"github.com/the-asmit/nook/internal/store"
)

// TestNeverRanKeepsEveryVolumeThatHeldData: only replaced or failed servers
// that never ran have their volumes removed; the current server's volume
// and any volume a server ran on are kept.
func TestNeverRanKeepsEveryVolumeThatHeldData(t *testing.T) {
	ran := time.Now()
	for _, c := range []struct {
		state store.AppDbServerState
		ran   bool
		want  bool
	}{
		{store.AppDbServerStateFailed, false, true},
		{store.AppDbServerStateFenced, false, true},
		{store.AppDbServerStateRemoved, false, true},
		{store.AppDbServerStateFailed, true, false},
		{store.AppDbServerStateFenced, true, false},
		{store.AppDbServerStateRemoved, true, false},
		{store.AppDbServerStateStarting, false, false},
		{store.AppDbServerStateRunning, true, false},
		{store.AppDbServerStateStopping, true, false},
	} {
		s := &store.AppDbServer{State: c.state}
		if c.ran {
			s.RunningAt = &ran
		}
		if got := neverRan(s); got != c.want {
			t.Errorf("%s, ran %v: %v, want %v", c.state, c.ran, got, c.want)
		}
	}
}
