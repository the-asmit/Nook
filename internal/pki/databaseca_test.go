package pki

import (
	"crypto/x509"
	"testing"
	"time"
)

// A node hosting the app database chooses the addresses in its
// certificate; it must not pass as the control plane or the registry.
func TestDatabaseCertificatesAreTrustedOnlyByTheDatabaseClient(t *testing.T) {
	ca, path := newCA(t)
	const controlPlane = "10.0.0.1"
	db, err := ca.IssueDatabaseCertificate([]string{controlPlane}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if _, verr := db.Leaf.Verify(x509.VerifyOptions{Roots: ca.Pool(), DNSName: controlPlane}); verr == nil {
		t.Fatal("agents would accept the database certificate as the control plane's")
	}
	// Another control-plane instance with the same CA verifies it, and a
	// certificate from before the database authority existed.
	again, _, err := LoadOrCreateCA(path)
	if err != nil {
		t.Fatal(err)
	}
	pool, err := again.DatabasePool()
	if err != nil {
		t.Fatal(err)
	}
	old, err := ca.IssueServerCertificate([]string{controlPlane}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	for name, leaf := range map[string]*x509.Certificate{"database": db.Leaf, "earlier": old.Leaf} {
		if _, verr := leaf.Verify(x509.VerifyOptions{Roots: pool, DNSName: controlPlane}); verr != nil {
			t.Errorf("the %s certificate is refused: %v", name, verr)
		}
	}
	// Adding the database authority must not widen what agents trust.
	if _, verr := db.Leaf.Verify(x509.VerifyOptions{Roots: again.Pool(), DNSName: controlPlane}); verr == nil {
		t.Fatal("DatabasePool changed the CA's own pool")
	}
	if _, err := ca.IssueDatabaseCertificate(nil, time.Hour); err == nil {
		t.Fatal("a certificate without names was issued")
	}
}
