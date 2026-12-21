//go:build integration

package server

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/the-asmit/nook/internal/agent"
	"github.com/the-asmit/nook/internal/pki"
	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// expireAgentCertificate gives the agent in stateDir a certificate (and
// key) that has already expired, recorded for its node as its current one,
// as if the node had been offline past its certificate's lifetime.
func expireAgentCertificate(t *testing.T, e *env, stateDir string) *x509.Certificate {
	t.Helper()
	nodeID, err := pki.NodeID(agentIdentity(t, stateDir).Leaf)
	if err != nil {
		t.Fatal(err)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	csr, err := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{Subject: pkix.Name{CommonName: "nook-node"}}, key)
	if err != nil {
		t.Fatal(err)
	}
	issued, err := sharedCA(t).SignNodeCSR(csr, nodeID, time.Nanosecond)
	if err != nil {
		t.Fatal(err)
	}
	for !time.Now().After(issued.Cert.NotAfter) {
		timer := time.NewTimer(time.Millisecond)
		<-timer.C
	}
	e.exec(`UPDATE node_certificates SET revoked_at = now() WHERE node_id = $1`, nodeID)
	e.exec(`INSERT INTO node_certificates (serial, node_id, not_before, not_after) VALUES ($1, $2, $3, $4)`,
		pki.SerialHex(issued.Cert), nodeID, issued.Cert.NotBefore, issued.Cert.NotAfter)
	pair, err := pki.EncodeKeyPair(issued.DER, key)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(stateDir, "node.pem"), pair, 0o600); err != nil {
		t.Fatal(err)
	}
	return issued.Cert
}

// TestExpiredNodeJoinsAgainAsItself: an agent whose certificate expired
// stops at once and says how to join again; joining with a new token and
// the same state directory keeps the node (ID, name), revokes the expired
// certificate and is audited, and the agent then connects again. The
// expired certificate cannot be used for a second rejoin, a valid one is
// renewed rather than rejoined, and a removed node cannot rejoin.
func TestExpiredNodeJoinsAgainAsItself(t *testing.T) {
	e := startEnv(t)
	alice := e.adminAlice()
	token, caHash := e.joinToken(alice, nil)
	state := joinAgent(t, e.primary.grpc, token, caHash, "expiring")
	nodeID, err := pki.NodeID(agentIdentity(t, state).Leaf)
	if err != nil {
		t.Fatal(err)
	}
	expired := expireAgentCertificate(t, e, state)
	expiredPair := agentIdentity(t, state)

	cfg := agentConfig(t, state)
	a, err := agent.New(&cfg, quietLogger)
	if err != nil {
		t.Fatal(err)
	}
	runErr := a.Run(context.Background())
	_ = a.Close()
	if !errors.Is(runErr, agent.ErrCertificateExpired) || !strings.Contains(runErr.Error(), "--ca-hash "+caHash) {
		t.Fatalf("Run() with an expired certificate = %v, want the rejoin advice", runErr)
	}

	token, _ = e.joinToken(alice, nil)
	res, err := agent.Join(context.Background(), &agent.JoinOptions{
		Server: e.primary.grpc, Token: token, CAHash: caHash, StateDir: state, Name: "ignored",
	}, quietLogger)
	if err != nil {
		t.Fatalf("rejoin: %v", err)
	}
	if res.NodeID != nodeID.String() || res.Name != "expiring" {
		t.Fatalf("rejoined as %s (%s), want the same node %s (expiring)", res.Name, res.NodeID, nodeID)
	}
	renewed := agentIdentity(t, state).Leaf
	if !time.Now().Before(renewed.NotAfter) || pki.SamePublicKey(renewed.PublicKey, expiredPair.Leaf.PublicKey) {
		t.Fatal("rejoining must store a valid certificate for a new key")
	}
	var revoked bool
	if err := e.db.QueryRow(context.Background(), `SELECT revoked_at IS NOT NULL FROM node_certificates WHERE serial = $1`,
		pki.SerialHex(expired)).Scan(&revoked); err != nil || !revoked {
		t.Fatalf("the expired certificate is not revoked (%v)", err)
	}
	if !slices.Contains(e.auditActions(), "node.rejoin") {
		t.Fatal("rejoin not audited")
	}
	runAgent(t, state)
	eventually(t, nodeReadyWithin, "the rejoined node ready", func() bool { return e.nodeStatus(alice, "expiring") == "ready" })

	// The expired certificate's key cannot rejoin again (it was revoked),
	// and the refused attempt leaves the token unused.
	token, _ = e.joinToken(alice, nil)
	rejoin := func(token string) error {
		key, keyErr := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if keyErr != nil {
			t.Fatal(keyErr)
		}
		csr, csrErr := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{}, key)
		if csrErr != nil {
			t.Fatal(csrErr)
		}
		oldKey, isECDSA := expiredPair.PrivateKey.(*ecdsa.PrivateKey)
		if !isECDSA {
			t.Fatalf("the agent's key is a %T", expiredPair.PrivateKey)
		}
		sig, signErr := pki.SignRejoin(oldKey, token, csr)
		if signErr != nil {
			t.Fatal(signErr)
		}
		_, joinErr := rawClient(t, e.primary.grpc, nil).Join(context.Background(), &agentv1.JoinRequest{
			JoinToken: token, CsrDer: csr, Rejoin: &agentv1.Rejoin{CertificateDer: expired.Raw, Signature: sig},
		})
		return joinErr
	}
	if err := rejoin(token); status.Code(err) != codes.Unauthenticated {
		t.Fatalf("rejoin with a revoked certificate: %v, want Unauthenticated", err)
	}
	if _, err := agent.Join(context.Background(), &agent.JoinOptions{
		Server: e.primary.grpc, Token: token, CAHash: caHash, StateDir: state,
	}, quietLogger); err == nil || !strings.Contains(err.Error(), "start the agent and it renews") {
		t.Fatalf("join over a valid certificate: %v, want the advice to start the agent", err)
	}
	if r := e.as(alice, http.MethodDelete, "/api/v1/nodes/expiring", nil); r.status != http.StatusNoContent && r.status != http.StatusOK {
		t.Fatalf("remove node: %d %s", r.status, r.body)
	}
	e.exec(`UPDATE node_certificates SET revoked_at = NULL WHERE serial = $1`, pki.SerialHex(expired))
	if err := rejoin(token); status.Code(err) != codes.InvalidArgument || !strings.Contains(err.Error(), "was removed") {
		t.Fatalf("rejoin of a removed node: %v, want InvalidArgument (removed)", err)
	}
}
