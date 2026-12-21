package pki

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"fmt"
	"math/big"
	"sync"
)

// authority is a certificate and key that sign other certificates: the
// internal CA itself or one derived from it for a narrower purpose.
type authority struct {
	cert *x509.Certificate
	key  crypto.Signer
}

// derivedAuthority is an authority derived on first use.
type derivedAuthority struct {
	once sync.Once
	a    *authority
	err  error
}

func (d *derivedAuthority) get(ca *CA, info, name string) (*authority, error) {
	d.once.Do(func() { d.a, d.err = ca.derive(info, name) })
	return d.a, d.err
}

// derive creates the authority named name. Its key comes from the CA's key
// and info, so every control-plane instance sharing the CA bundle derives
// the same one, and only the holder of the CA key can.
func (ca *CA) derive(info, name string) (*authority, error) {
	secret, err := x509.MarshalPKCS8PrivateKey(ca.key)
	if err != nil {
		return nil, fmt.Errorf("encode CA key: %w", err)
	}
	var key *ecdsa.PrivateKey
	// A derived value is a valid P-256 scalar with overwhelming
	// probability; the counter only guards the theoretical exception.
	for counter := byte(0); key == nil; counter++ {
		if counter == 16 {
			return nil, fmt.Errorf("derive the key of %s: no valid scalar", name)
		}
		raw, derr := hkdf.Key(sha256.New, secret, []byte{counter}, info, 32)
		if derr != nil {
			return nil, fmt.Errorf("derive the key of %s: %w", name, derr)
		}
		key, _ = ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	}
	// The serial is fixed by the key, so instances describe the authority
	// identically; only the (randomized) signature differs between them.
	pub, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, fmt.Errorf("encode the key of %s: %w", name, err)
	}
	digest := sha256.Sum256(pub)
	tmpl := &x509.Certificate{
		SerialNumber:          new(big.Int).SetBytes(digest[:16]),
		Subject:               pkix.Name{CommonName: name, Organization: []string{"Nook"}},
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
		return nil, fmt.Errorf("create the certificate of %s: %w", name, err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, fmt.Errorf("parse the certificate of %s: %w", name, err)
	}
	return &authority{cert: cert, key: key}, nil
}
