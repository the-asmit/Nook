package idptest

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
)

// GitHubEmail is one address on a GitHub account, as /user/emails lists it.
type GitHubEmail struct {
	Email    string `json:"email"`
	Primary  bool   `json:"primary"`
	Verified bool   `json:"verified"`
}

// GitHubUser is a GitHub account the fake can sign in.
type GitHubUser struct {
	ID     int64
	Login  string
	Name   string
	Emails []GitHubEmail
}

// GitHub is a fake of GitHub's OAuth 2 web flow and the REST endpoints a
// sign-in reads (/user and /user/emails). Like GitHub, the token endpoint
// answers a bad code with HTTP 200 and an "error" field, and the API needs
// the access token as a bearer token.
type GitHub struct {
	*httptest.Server
	Client Client

	c codes

	mu     sync.Mutex
	signIn string
	users  map[string]GitHubUser
	tokens map[string]string // access token -> user ID
}

// NewGitHub starts the fake; it serves both the web URL and the API URL.
func NewGitHub(client Client) *GitHub {
	g := &GitHub{Client: client, users: map[string]GitHubUser{}, tokens: map[string]string{}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /login/oauth/authorize", func(w http.ResponseWriter, r *http.Request) {
		g.mu.Lock()
		account := g.signIn
		g.mu.Unlock()
		authorize(w, r, &g.Client, &g.c, account)
	})
	mux.HandleFunc("POST /login/oauth/access_token", g.accessToken)
	mux.HandleFunc("GET /user", g.user)
	mux.HandleFunc("GET /user/emails", g.emails)
	g.Server = httptest.NewServer(mux)
	return g
}

// SignInAs makes the next authorizations sign in user (a zero user refuses).
func (g *GitHub) SignInAs(user GitHubUser) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if user.ID == 0 {
		g.signIn = ""
		return
	}
	id := strconv.FormatInt(user.ID, 10)
	g.users[id] = user
	g.signIn = id
}

func (g *GitHub) accessToken(w http.ResponseWriter, r *http.Request) {
	grant, ok := redeemCode(r, &g.Client, &g.c)
	w.Header().Set("Content-Type", "application/json")
	if !ok {
		writeJSON(w, map[string]string{"error": "bad_verification_code", "error_description": "The code passed is incorrect or expired."})
		return
	}
	token := "gho_" + grant.account + "_" + strconv.Itoa(len(g.tokens))
	g.mu.Lock()
	g.tokens[token] = grant.account
	g.mu.Unlock()
	writeJSON(w, map[string]string{"access_token": token, "token_type": "bearer", "scope": "read:user,user:email"})
}

// account returns the user the request's bearer token belongs to.
func (g *GitHub) account(r *http.Request) (GitHubUser, bool) {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok {
		return GitHubUser{}, false
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	id, ok := g.tokens[token]
	if !ok {
		return GitHubUser{}, false
	}
	u, ok := g.users[id]
	return u, ok
}

func (g *GitHub) user(w http.ResponseWriter, r *http.Request) {
	u, ok := g.account(r)
	if !ok {
		w.WriteHeader(http.StatusUnauthorized)
		writeJSON(w, map[string]string{"message": "Bad credentials"})
		return
	}
	writeJSON(w, map[string]any{"id": u.ID, "login": u.Login, "name": u.Name, "avatar_url": "https://avatars.example.test/" + u.Login})
}

func (g *GitHub) emails(w http.ResponseWriter, r *http.Request) {
	u, ok := g.account(r)
	if !ok {
		w.WriteHeader(http.StatusUnauthorized)
		writeJSON(w, map[string]string{"message": "Bad credentials"})
		return
	}
	writeJSON(w, u.Emails)
}
