package pki

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"errors"
	"fmt"
	"uuid"
)

// rejoinContext separates rejoin proofs from any other signature a node
// key might make.
const rejoinContext = "nook-rejoin-v1"

// ErrBadRejoinProof means a rejoin proof does not show possession of a
// node certificate this CA issued.
var ErrBadRejoinProof = errors.New("the rejoin proof is not valid for a node certificate of this installation")

// rejoinDigest is what a rejoin proof signs: it binds the proof to the join
// token (approved by an admin, single-use) and to the new key's CSR, so a
// proof can neither be replayed nor moved to another key.
func rejoinDigest(token string, csr []byte) []byte {
	h := sha256.New()
	h.Write([]byte(rejoinContext))
	h.Write([]byte{0})
	h.Write([]byte(token))
	h.Write([]byte{0})
	h.Write(csr)
	return h.Sum(nil)
}

// SignRejoin signs the rejoin proof for token and csr with the key of the
// node's last certificate.
func SignRejoin(key crypto.Signer, token string, csr []byte) ([]byte, error) {
	digest := rejoinDigest(token, csr)
	var (
		sig []byte
		err error
	)
	if _, ok := key.Public().(ed25519.PublicKey); ok {
		sig, err = key.Sign(rand.Reader, digest, crypto.Hash(0))
	} else {
		sig, err = key.Sign(rand.Reader, digest, crypto.SHA256)
	}
	if err != nil {
		return nil, fmt.Errorf("sign the rejoin proof: %w", err)
	}
	return sig, nil
}

// VerifyRejoin checks a rejoin proof: certDER is a node certificate this
// CA issued (its validity period is not checked: it has expired, which is
// why the node joins again), and sig is its key's signature over token and
// csr. It returns the certificate and its node ID. Whether the certificate
// still counts (on record, not revoked, node not removed) is the caller's
// question to the database.
func (ca *CA) VerifyRejoin(certDER, sig []byte, token string, csr []byte) (*x509.Certificate, uuid.UUID, error) {
	cert, err := x509.ParseCertificate(certDER)
	if err != nil {
		return nil, uuid.UUID{}, ErrBadRejoinProof
	}
	// Verify as of the certificate's last valid moment: the CA issued it
	// while valid itself, so the chain held then (its NotBefore is
	// backdated for clock skew and may predate the CA).
	opts := x509.VerifyOptions{Roots: ca.Pool(), CurrentTime: cert.NotAfter, KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth}}
	if _, err = cert.Verify(opts); err != nil {
		return nil, uuid.UUID{}, ErrBadRejoinProof
	}
	nodeID, err := NodeID(cert)
	if err != nil {
		return nil, uuid.UUID{}, ErrBadRejoinProof
	}
	digest := rejoinDigest(token, csr)
	switch pub := cert.PublicKey.(type) {
	case *ecdsa.PublicKey:
		if !ecdsa.VerifyASN1(pub, digest, sig) {
			return nil, uuid.UUID{}, ErrBadRejoinProof
		}
	case ed25519.PublicKey:
		if !ed25519.Verify(pub, digest, sig) {
			return nil, uuid.UUID{}, ErrBadRejoinProof
		}
	default:
		return nil, uuid.UUID{}, ErrBadRejoinProof
	}
	return cert, nodeID, nil
}
