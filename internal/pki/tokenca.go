package pki

import (
	"encoding/pem"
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

// registryTokenCA returns the token-signing authority, deriving it on
// first use.
func (ca *CA) registryTokenCA() (*authority, error) {
	return ca.token.get(ca, tokenCAInfo, "Nook registry token CA")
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
