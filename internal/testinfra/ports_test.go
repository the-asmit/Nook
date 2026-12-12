//go:build integration

package testinfra

import (
	"context"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"syscall"
	"testing"
)

// TestReservedPortsStayReserved: reserved ports are distinct, lie below
// the ephemeral range, can be bound by the caller, and their lock cannot
// be taken again (as another test process would try).
func TestReservedPortsStayReserved(t *testing.T) {
	seen := map[int]bool{}
	for range 5 {
		port, err := ReservePort()
		if err != nil {
			t.Fatal(err)
		}
		if seen[port] || port < reservedLow || port >= reservedHigh {
			t.Fatalf("port %d repeated or out of range", port)
		}
		seen[port] = true
		var lc net.ListenConfig
		ln, err := lc.Listen(context.Background(), "tcp", "127.0.0.1:"+strconv.Itoa(port))
		if err != nil {
			t.Fatalf("bind the reserved port: %v", err)
		}
		_ = ln.Close()
		f, err := os.OpenFile(filepath.Join(os.TempDir(), "nook-test-ports", strconv.Itoa(port)+".lock"), os.O_RDWR, 0)
		if err != nil {
			t.Fatal(err)
		}
		if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err == nil { //nolint:gosec // G115: a file descriptor
			t.Errorf("port %d: its reservation could be taken again", port)
		}
		_ = f.Close()
	}
}
