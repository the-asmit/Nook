package pki

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"errors"
	"testing"
	"time"
	"uuid"
)

// TestRejoinProof: a node's last certificate and its key's signature over
// the join token and the new CSR prove the node; a certificate of another
// CA, or a signature over another token, another CSR or by another key,
// does not.
func TestRejoinProof(t *testing.T) {
	ca, _ := newCA(t)
	other, _ := newCA(t)
	ecKey, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	_, edKey, _ := ed25519.GenerateKey(rand.Reader)
	for _, key := range []crypto.Signer{ecKey, edKey} {
		id := uuid.NewV7()
		issued, err := ca.SignNodeCSR(csrFor(t, key), id, time.Hour)
		if err != nil {
			t.Fatal(err)
		}
		foreign, err := other.SignNodeCSR(csrFor(t, key), id, time.Hour)
		if err != nil {
			t.Fatal(err)
		}
		newKey, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		csr := csrFor(t, newKey)
		sig, err := SignRejoin(key, "nook_join_a", csr)
		if err != nil {
			t.Fatal(err)
		}
		cert, got, err := ca.VerifyRejoin(issued.DER, sig, "nook_join_a", csr)
		if err != nil || got != id || SerialHex(cert) != SerialHex(issued.Cert) {
			t.Fatalf("%T: VerifyRejoin() = %v, %v; want node %v", key, got, err, id)
		}
		wrongKeySig, _ := SignRejoin(newKey, "nook_join_a", csr)
		for name, c := range map[string]struct {
			cert, sig []byte
			token     string
			csr       []byte
		}{
			"another CA":    {foreign.DER, sig, "nook_join_a", csr},
			"another token": {issued.DER, sig, "nook_join_b", csr},
			"another CSR":   {issued.DER, sig, "nook_join_a", csrFor(t, newKey)},
			"another key":   {issued.DER, wrongKeySig, "nook_join_a", csr},
			"no signature":  {issued.DER, nil, "nook_join_a", csr},
			"garbage":       {[]byte("not a certificate"), sig, "nook_join_a", csr},
		} {
			if _, _, err := ca.VerifyRejoin(c.cert, c.sig, c.token, c.csr); !errors.Is(err, ErrBadRejoinProof) {
				t.Errorf("%T, %s: VerifyRejoin() = %v, want ErrBadRejoinProof", key, name, err)
			}
		}
	}
}
