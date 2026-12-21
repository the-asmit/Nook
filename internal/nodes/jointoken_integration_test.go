//go:build integration

package nodes

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"testing"
	"time"

	"uuid"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
)

// A join token is only as good as the admin who made it: once they are
// demoted, disabled or deleted, nobody can join with it.
func TestJoinTokensEndWithTheirCreatorsAuthority(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	cases := map[string]string{
		"demoted":  "UPDATE users SET is_instance_admin = false WHERE id = $1",
		"disabled": "UPDATE users SET disabled_at = now() WHERE id = $1",
		"deleted":  "DELETE FROM users WHERE id = $1",
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			var id uuid.UUID
			if err := f.pool.QueryRow(ctx, `INSERT INTO users (email, is_instance_admin) VALUES ($1, true) RETURNING id`,
				name+"@nook.test").Scan(&id); err != nil {
				t.Fatal(err)
			}
			token, _, err := f.registry.CreateJoinToken(ctx, audit.Actor{UserID: id}, 5, time.Hour)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = f.pool.Exec(ctx, change, id); err != nil {
				t.Fatal(err)
			}
			key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
			csr, _ := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{}, key)
			_, err = f.registry.Join(ctx, &JoinRequest{Token: token, CSR: csr, Name: "n-" + name, Info: Info{Hostname: name}})
			if e, ok := apperr.As(err); !ok || e.Kind != apperr.KindUnauthenticated {
				t.Fatalf("join = %v, want the invalid-token refusal", err)
			}
		})
	}
	// The fixture's admin is unchanged: their tokens still work.
	if node := f.join(t, "still-fine"); node.Name != "still-fine" {
		t.Fatalf("joined as %q", node.Name)
	}
}

// A token made on the control plane's machine needs no admin account, is
// recorded, and works once.
func TestOperatorJoinTokenJoinsOneNode(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	token, err := CreateOperatorJoinToken(ctx, f.registry.store, 10*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	join := func(name string) error {
		key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		csr, _ := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{}, key)
		_, err := f.registry.Join(ctx, &JoinRequest{Token: token, CSR: csr, Name: name, Info: Info{Hostname: name}})
		return err
	}
	if err := join("first"); err != nil {
		t.Fatalf("join: %v", err)
	}
	if e, ok := apperr.As(join("second")); !ok || e.Kind != apperr.KindUnauthenticated {
		t.Fatalf("second join = %v, want the invalid-token refusal", e)
	}
	var n int
	if err := f.pool.QueryRow(ctx, `SELECT count(*) FROM audit_log WHERE action = 'join_token.create' AND actor_user_id IS NULL AND metadata->>'operator' = 'true'`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("audit entries = %d (%v), want 1", n, err)
	}
	for _, ttl := range []time.Duration{0, time.Second, MaxJoinTokenTTL + time.Second} {
		if _, err := CreateOperatorJoinToken(ctx, f.registry.store, ttl); err == nil {
			t.Errorf("a lifetime of %s was accepted", ttl)
		}
	}
}
