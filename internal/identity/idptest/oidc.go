package idptest

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"net/http/httptest"
	"sync"
	"time"
)

// Person is someone the fake OIDC provider can sign in.
type Person struct {
	Subject       string
	Email         string
	EmailVerified bool
	Name          string
}

// OIDC is a fake OpenID Connect provider shaped like Google's: discovery,
// JWKS, an authorization endpoint, and a token endpoint issuing RS256 ID
// tokens with the request's nonce, audience and a short expiry.
type OIDC struct {
	*httptest.Server
	Client Client

	key *rsa.PrivateKey
	c   codes

	mu     sync.Mutex
	signIn string
	people map[string]Person
}

// NewOIDC starts the provider; close it with Close. It signs like Google
// does: RS256 with a 2048-bit key.
func NewOIDC(client Client) (*OIDC, error) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, fmt.Errorf("generate the signing key: %w", err)
	}
	p := &OIDC{Client: client, key: key, people: map[string]Person{}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", p.discovery)
	mux.HandleFunc("GET /jwks", p.jwks)
	mux.HandleFunc("GET /authorize", func(w http.ResponseWriter, r *http.Request) {
		p.mu.Lock()
		account := p.signIn
		p.mu.Unlock()
		authorize(w, r, &p.Client, &p.c, account)
	})
	mux.HandleFunc("POST /token", p.token)
	p.Server = httptest.NewServer(mux)
	return p, nil
}

// Issuer is the provider's issuer URL.
func (p *OIDC) Issuer() string { return p.URL }

// SignInAs makes the next authorizations sign in person ("" refuses).
func (p *OIDC) SignInAs(person Person) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if person.Subject == "" {
		p.signIn = ""
		return
	}
	p.people[person.Subject] = person
	p.signIn = person.Subject
}

func (p *OIDC) discovery(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, map[string]any{
		"issuer": p.URL, "authorization_endpoint": p.URL + "/authorize", "token_endpoint": p.URL + "/token",
		"jwks_uri": p.URL + "/jwks", "response_types_supported": []string{"code"},
		"subject_types_supported": []string{"public"}, "id_token_signing_alg_values_supported": []string{"RS256"},
		"code_challenge_methods_supported": []string{"S256"},
	})
}

func (p *OIDC) jwks(w http.ResponseWriter, _ *http.Request) {
	pub := p.key.PublicKey
	writeJSON(w, map[string]any{"keys": []map[string]string{{
		"kty": "RSA", "alg": "RS256", "use": "sig", "kid": "k1",
		"n": b64(pub.N.Bytes()), "e": b64(big.NewInt(int64(pub.E)).Bytes()),
	}}})
}

func (p *OIDC) token(w http.ResponseWriter, r *http.Request) {
	g, ok := redeemCode(r, &p.Client, &p.c)
	if !ok {
		w.WriteHeader(http.StatusBadRequest)
		writeJSON(w, map[string]string{"error": "invalid_grant"})
		return
	}
	p.mu.Lock()
	person := p.people[g.account]
	p.mu.Unlock()
	now := time.Now()
	idToken, err := p.sign(map[string]any{
		"iss": p.URL, "sub": person.Subject, "aud": p.Client.ID, "iat": now.Unix(), "exp": now.Add(5 * time.Minute).Unix(),
		"nonce": g.nonce, "email": person.Email, "email_verified": person.EmailVerified, "name": person.Name,
	})
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"access_token": "at-" + g.account, "token_type": "Bearer", "expires_in": 300, "id_token": idToken})
}

// sign makes an RS256 JWS of claims.
func (p *OIDC) sign(claims map[string]any) (string, error) {
	header, err := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT", "kid": "k1"})
	if err != nil {
		return "", fmt.Errorf("encode the header: %w", err)
	}
	payload, err := json.Marshal(claims)
	if err != nil {
		return "", fmt.Errorf("encode the claims: %w", err)
	}
	input := b64(header) + "." + b64(payload)
	sum := sha256.Sum256([]byte(input))
	sig, err := rsa.SignPKCS1v15(rand.Reader, p.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", fmt.Errorf("sign: %w", err)
	}
	return input + "." + b64(sig), nil
}

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

func writeJSON(w http.ResponseWriter, v any) {
	if w.Header().Get("Content-Type") == "" {
		w.Header().Set("Content-Type", "application/json")
	}
	_ = json.NewEncoder(w).Encode(v)
}
