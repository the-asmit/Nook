package agentlink

import (
	"context"
	"net"
	"testing"

	"google.golang.org/grpc/peer"
)

// Every new connection has a new source port; the join limit must count
// the host, or each attempt gets a fresh bucket.
func TestJoinLimitKeyIgnoresThePort(t *testing.T) {
	at := func(addr string) context.Context {
		tcp, err := net.ResolveTCPAddr("tcp", addr)
		if err != nil {
			t.Fatal(err)
		}
		return peer.NewContext(context.Background(), &peer.Peer{Addr: tcp})
	}
	a, b := joinLimitKey(at("203.0.113.7:40001")), joinLimitKey(at("203.0.113.7:40002"))
	if a != b || a != "203.0.113.7" {
		t.Fatalf("keys %q and %q, want the host address for both", a, b)
	}
	if k := joinLimitKey(at("[::ffff:203.0.113.7]:5")); k != "203.0.113.7" {
		t.Fatalf("an IPv4-mapped peer is %q", k)
	}
	if k := joinLimitKey(context.Background()); k != "unknown" {
		t.Fatalf("no peer: %q", k)
	}
}
