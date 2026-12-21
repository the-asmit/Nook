package gateway

import (
	"bufio"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/the-asmit/nook/internal/routes"
)

// fastRecheck checks open requests' access every 20 ms.
func fastRecheck(c *Config) { c.AccessCacheTTL = 20 * time.Millisecond }

// expectClosed reads from r until it ends, failing if it is still open
// after a few seconds.
func expectClosed(t *testing.T, r io.Reader, what string) {
	t.Helper()
	done := make(chan error, 1)
	go func() {
		_, err := io.Copy(io.Discard, r)
		done <- err
	}()
	select {
	case err := <-done:
		if errors.Is(err, os.ErrDeadlineExceeded) {
			t.Fatalf("%s stayed open until the read deadline", what)
		}
	case <-time.After(5 * time.Second):
		t.Fatalf("%s is still open after access ended", what)
	}
}

func TestRevokingAccessClosesOpenWebSockets(t *testing.T) {
	f := newFixture(t, fastRecheck)
	up := newUpgradeEcho(t)
	r := f.addApp("tool", routes.AccessWorkspace, routes.StateRunning, hostOf(up))
	f.cp.session("tok", fakeSession{host: r.Host, email: "alice@nook.test"})
	conn := dialUpgradeWith(t, hostOf(f.srv), r.Host, "Cookie: nook_visitor=tok\r\n")
	defer func() { _ = conn.Close() }()
	echo(t, conn, "before")

	f.cp.session("tok", fakeSession{host: r.Host, email: "alice@nook.test", denied: true})
	expectClosed(t, conn, "the WebSocket")
}

func TestSigningOutClosesOpenWebSockets(t *testing.T) {
	f := newFixture(t, fastRecheck)
	up := newUpgradeEcho(t)
	r := f.addApp("tool", routes.AccessWorkspace, routes.StateRunning, hostOf(up))
	f.cp.session("tok", fakeSession{host: r.Host, email: "alice@nook.test"})
	conn := dialUpgradeWith(t, hostOf(f.srv), r.Host, "Cookie: nook_visitor=tok\r\n")
	defer func() { _ = conn.Close() }()
	echo(t, conn, "before")

	f.cp.mu.Lock()
	delete(f.cp.sessions, "tok")
	f.cp.mu.Unlock()
	expectClosed(t, conn, "the WebSocket")
}

// A stream opened while the app was public ends when the app becomes
// private, since the anonymous visitor would not be let in again.
func TestMakingAnAppPrivateEndsAnonymousStreams(t *testing.T) {
	f := newFixture(t, fastRecheck)
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		rc := http.NewResponseController(w)
		for {
			if _, err := io.WriteString(w, "data: tick\n\n"); err != nil {
				return
			}
			if rc.Flush() != nil {
				return
			}
			select {
			case <-r.Context().Done():
				return
			case <-time.After(10 * time.Millisecond):
			}
		}
	}))
	t.Cleanup(up.Close)
	r := f.addApp("feed", routes.AccessPublic, routes.StateRunning, hostOf(up))

	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, f.srv.URL+"/events", http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	req.Host = r.Host
	resp, err := http.DefaultTransport.RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	br := bufio.NewReader(resp.Body)
	if line, rerr := br.ReadString('\n'); rerr != nil || line != "data: tick\n" {
		t.Fatalf("first event %q: %v", line, rerr)
	}

	r.Access = routes.AccessWorkspace
	f.cp.set(&r)
	if err := f.table.resync(t.Context()); err != nil {
		t.Fatal(err)
	}
	expectClosed(t, br, "the stream")
}

// Requests that stay allowed are left alone.
func TestOpenWebSocketsStayWhileAccessHolds(t *testing.T) {
	f := newFixture(t, fastRecheck)
	up := newUpgradeEcho(t)
	r := f.addApp("tool", routes.AccessWorkspace, routes.StateRunning, hostOf(up))
	f.cp.session("tok", fakeSession{host: r.Host, email: "alice@nook.test"})
	conn := dialUpgradeWith(t, hostOf(f.srv), r.Host, "Cookie: nook_visitor=tok\r\n")
	defer func() { _ = conn.Close() }()
	echo(t, conn, "before")
	// Several check periods pass, each asking the control plane again.
	deadline := time.Now().Add(5 * time.Second)
	for f.cp.checkCount() < 5 {
		if time.Now().After(deadline) {
			t.Fatalf("only %d checks in 5 s", f.cp.checkCount())
		}
		echo(t, conn, "still")
	}
	echo(t, conn, "after")
}
