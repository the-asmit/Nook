package pki

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"path/filepath"
)

// The registry must trust only the keys that sign registry tokens. Every
// certificate of the internal CA would otherwise qualify, including the
// mTLS certificate of every node, whose key the node's agent holds: a
// compromised node could then mint push tokens for any app's repository.
// So token signers come from a CA of their own, and the registry's
// rootcertbundle holds only that CA (token-ca.crt).
//
// Its key is derived from the internal CA's key, so every control-plane
// instance sharing the CA bundle signs with the same authority without a
// second file to distribute; only the holder of the CA key can derive it.

// tokenCAInfo separates the derived key from any other use of the CA key.
const tokenCAInfo = "nook registry token CA v1"

// tokenCA is the authority that issues registry token signers.
type tokenCA struct {
	cert *x509.Certificate
	key  *ecdsa.PrivateKey
}

// registryTokenCA returns the token-signing authority, deriving it on
// first use.
func (ca *CA) registryTokenCA() (*tokenCA, error) {
	ca.tokenOnce.Do(func() { ca.token, ca.tokenErr = ca.deriveTokenCA() })
	return ca.token, ca.tokenErr
}

func (ca *CA) deriveTokenCA() (*tokenCA, error) {
	secret, err := x509.MarshalPKCS8PrivateKey(ca.key)
	if err != nil {
		return nil, fmt.Errorf("encode CA key: %w", err)
	}
	var key *ecdsa.PrivateKey
	// A derived value is a valid P-256 scalar with overwhelming
	// probability; the counter only guards the theoretical exception.
	for counter := byte(0); key == nil; counter++ {
		if counter == 16 {
			return nil, errors.New("derive registry token CA key: no valid scalar")
		}
		raw, derr := hkdf.Key(sha256.New, secret, []byte{counter}, tokenCAInfo, 32)
		if derr != nil {
			return nil, fmt.Errorf("derive registry token CA key: %w", derr)
		}
		key, _ = ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	}
	// The serial is fixed by the key, so instances describe the authority
	// identically; only the (randomized) signature differs between them.
	pub, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, fmt.Errorf("encode registry token CA key: %w", err)
	}
	digest := sha256.Sum256(pub)
	tmpl := &x509.Certificate{
		SerialNumber:          new(big.Int).SetBytes(digest[:16]),
		Subject:               pkix.Name{CommonName: "Nook registry token CA", Organization: []string{"Nook"}},
		NotBefore:             ca.cert.NotBefore,
		NotAfter:              ca.cert.NotAfter,
		KeyUsage:              x509.KeyUsageCertSign,
		BasicConstraintsValid: true,
		IsCA:                  true,
		MaxPathLen:            0,
		MaxPathLenZero:        true,
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		return nil, fmt.Errorf("create registry token CA certificate: %w", err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, fmt.Errorf("parse registry token CA certificate: %w", err)
	}
	return &tokenCA{cert: cert, key: key}, nil
}

// RegistryTokenCAPEM returns the certificate the registry must trust for
// token signatures (its auth.token.rootcertbundle), in PEM form.
func (ca *CA) RegistryTokenCAPEM() ([]byte, error) {
	t, err := ca.registryTokenCA()
	if err != nil {
		return nil, err
	}
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: t.cert.Raw}), nil
}

// WriteRegistryTokenCA writes the registry token CA certificate as
// dir/token-ca.crt.
func (ca *CA) WriteRegistryTokenCA(dir string) error {
	data, err := ca.RegistryTokenCAPEM()
	if err != nil {
		return err
	}
	return writeFileAtomic(filepath.Join(dir, "token-ca.crt"), data, 0o644)
}
