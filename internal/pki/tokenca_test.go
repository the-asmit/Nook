package pki

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"os"
	"path/filepath"
	"testing"
	"time"
	"uuid"
)

func tokenRoots(t *testing.T, pemData []byte) *x509.CertPool {
	t.Helper()
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(pemData) {
		t.Fatal("token CA PEM does not parse")
	}
	return roots
}

// The registry trusts only the token CA: token signers chain to it, node
// certificates (whose keys agents hold) and the CA's other certificates
// do not.
func TestRegistryTokenCATrustsOnlyTokenSigners(t *testing.T) {
	ca, _ := newCA(t)
	tokenPEM, err := ca.RegistryTokenCAPEM()
	if err != nil {
		t.Fatal(err)
	}
	roots := tokenRoots(t, tokenPEM)
	usage := []x509.ExtKeyUsage{x509.ExtKeyUsageAny}

	signer, err := ca.IssueSigner("token signer", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if _, verr := signer.Cert.Verify(x509.VerifyOptions{Roots: roots, KeyUsages: usage}); verr != nil {
		t.Fatalf("token signer does not chain to the token CA: %v", verr)
	}
	if _, verr := signer.Cert.Verify(x509.VerifyOptions{Roots: ca.Pool(), KeyUsages: usage}); verr == nil {
		t.Fatal("token signer must not chain to the node CA")
	}

	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	node, err := ca.SignNodeCSR(csrFor(t, key), uuid.NewV7(), time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	server, err := ca.IssueServerCertificate([]string{"registry"}, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	for name, c := range map[string]*x509.Certificate{"node": node.Cert, "server": server.Leaf, "CA": ca.cert} {
		if _, err := c.Verify(x509.VerifyOptions{Roots: roots, KeyUsages: usage}); err == nil {
			t.Fatalf("the %s certificate must not be trusted for registry tokens", name)
		}
	}
}

// Every control-plane instance sharing the CA bundle derives the same
// authority, so a token from one verifies with the file written by another.
func TestRegistryTokenCAIsDerivedFromTheCA(t *testing.T) {
	ca, path := newCA(t)
	again, _, err := LoadOrCreateCA(path)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err = again.WriteRegistryTokenCA(dir); err != nil {
		t.Fatal(err)
	}
	written, err := os.ReadFile(filepath.Join(dir, "token-ca.crt"))
	if err != nil {
		t.Fatal(err)
	}
	signer, err := ca.IssueSigner("token signer", time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	if _, verr := signer.Cert.Verify(x509.VerifyOptions{Roots: tokenRoots(t, written), KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageAny}}); verr != nil {
		t.Fatalf("a signer of one instance does not verify with another's token CA: %v", verr)
	}

	other, _ := newCA(t)
	otherPEM, err := other.RegistryTokenCAPEM()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := signer.Cert.Verify(x509.VerifyOptions{Roots: tokenRoots(t, otherPEM), KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageAny}}); err == nil {
		t.Fatal("another installation's token CA must not trust this signer")
	}
}
