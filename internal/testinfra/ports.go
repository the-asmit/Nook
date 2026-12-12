//go:build integration

package testinfra

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"math/rand/v2"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"syscall"
)

// Ports for tests come from reservedLow to reservedHigh, below the
// kernel's ephemeral range (Linux defaults to 32768-60999, macOS to
// 49152-65535): neither the OS nor Docker hands out ports there when a
// program or a published container asks for any free port, so nothing
// takes a reserved port implicitly between reserving and using it.
const (
	reservedLow  = 20000
	reservedHigh = 30000
)

// held keeps the reservation locks for the life of the process.
var held []*os.File

// ReservePort returns a TCP port that stays this process's until it
// exits, for a listener or a published container port that must be
// known in advance (registered with Dex, or set before an agent starts).
// The reservation is a lock on a file every Nook test process honors,
// taken only when the port is also free to bind, so test packages
// running in parallel never pick the same one. FreePort's pattern (bind
// port 0, read it, release it) let any program take the port before its
// use, because the kernel hands such ports out to everyone.
func ReservePort() (int, error) {
	dir := filepath.Join(os.TempDir(), "nook-test-ports")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return 0, fmt.Errorf("port reservations: %w", err)
	}
	if err := checkBelowEphemeral(); err != nil {
		return 0, err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return 0, fmt.Errorf("port reservations: %w", err)
	}
	defer func() { _ = root.Close() }()
	for range 200 {
		port := reservedLow + rand.IntN(reservedHigh-reservedLow) //nolint:gosec // a port number, not a secret
		f, err := root.OpenFile(strconv.Itoa(port)+".lock", os.O_CREATE|os.O_RDWR, 0o600)
		if err != nil {
			return 0, fmt.Errorf("port reservation: %w", err)
		}
		if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
			_ = f.Close()
			continue // another test process holds it
		}
		if !bindable(port) {
			_ = f.Close() // in use by something else: try another
			continue
		}
		held = append(held, f)
		return port, nil
	}
	return 0, errors.New("no free port to reserve between 20000 and 30000")
}

// bindable reports whether nothing listens on port, on any address.
func bindable(port int) bool {
	var lc net.ListenConfig
	ln, err := lc.Listen(context.Background(), "tcp", ":"+strconv.Itoa(port))
	if err != nil {
		return false
	}
	return ln.Close() == nil
}

// checkBelowEphemeral refuses to reserve when this machine's ephemeral
// range overlaps the reserved one, where the guarantee would not hold.
func checkBelowEphemeral() error {
	data, err := os.ReadFile("/proc/sys/net/ipv4/ip_local_port_range")
	if errors.Is(err, fs.ErrNotExist) {
		return nil // not Linux: the defaults elsewhere start higher
	}
	if err != nil {
		return fmt.Errorf("read the ephemeral port range: %w", err)
	}
	var lo, hi int
	if _, err := fmt.Sscanf(string(data), "%d %d", &lo, &hi); err != nil {
		return fmt.Errorf("read the ephemeral port range: %w", err)
	}
	if lo < reservedHigh && hi >= reservedLow {
		return fmt.Errorf("the ephemeral port range %d-%d overlaps the test ports %d-%d", lo, hi, reservedLow, reservedHigh-1)
	}
	return nil
}
