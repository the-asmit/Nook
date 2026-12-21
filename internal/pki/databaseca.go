package pki

import (
	"crypto/tls"
	"crypto/x509"
	"time"
)

// The app database server's certificate names addresses its node reports,
// and its key lives on that node. Issued by the internal CA it would be a
// valid server certificate for whatever address the node claims, the
// control plane's or the registry's included, and other agents would
// accept it. So database certificates come from an authority of their own,
// which only the control plane's database client trusts.

// databaseCAInfo separates the derived key from any other use of the CA key.
const databaseCAInfo = "nook app database CA v1"

func (ca *CA) databaseCA() (*authority, error) {
	return ca.database.get(ca, databaseCAInfo, "Nook app database CA")
}

// IssueDatabaseCertificate issues the app database server's TLS
// certificate for names. Agents and the registry's clients do not trust it.
func (ca *CA) IssueDatabaseCertificate(names []string, ttl time.Duration) (*tls.Certificate, error) {
	if len(names) == 0 {
		return nil, errNoNames
	}
	a, err := ca.databaseCA()
	if err != nil {
		return nil, err
	}
	cert, _, err := a.issueServer(names, ttl)
	return cert, err
}

// DatabasePool returns the authorities to verify the app database server
// with: its own, and the internal CA, which issued the certificate of a
// server started before the database authority existed (until its renewal).
func (ca *CA) DatabasePool() (*x509.CertPool, error) {
	a, err := ca.databaseCA()
	if err != nil {
		return nil, err
	}
	pool := ca.pool.Clone()
	pool.AddCert(a.cert)
	return pool, nil
}
