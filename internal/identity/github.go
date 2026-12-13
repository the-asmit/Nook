package identity

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"golang.org/x/oauth2"
)

// maxGitHubResponse bounds what Nook reads from GitHub's API.
const maxGitHubResponse = 1 << 20

// GitHub is a Connector for GitHub, which speaks plain OAuth 2 (no ID
// token). The identity is GitHub's numeric user ID, which never changes
// (a login can be renamed and reused); the email counts only if it is the
// account's verified primary address.
type GitHub struct {
	issuer string
	apiURL string
	oauth  oauth2.Config
	client *http.Client
}

// NewGitHub returns the GitHub connector with its callback at redirectURL.
func NewGitHub(cfg *GitHubConfig, timeout time.Duration, redirectURL string) *GitHub {
	web := strings.TrimRight(cfg.URL, "/")
	return &GitHub{
		issuer: web,
		apiURL: strings.TrimRight(cfg.APIURL, "/"),
		oauth: oauth2.Config{
			ClientID: cfg.ClientID, ClientSecret: cfg.ClientSecret.Reveal(), RedirectURL: redirectURL,
			Endpoint: oauth2.Endpoint{AuthURL: web + "/login/oauth/authorize", TokenURL: web + "/login/oauth/access_token"},
			// read:user for the ID and profile, user:email for the
			// verified addresses (private ones included).
			Scopes: []string{"read:user", "user:email"},
		},
		client: &http.Client{Timeout: timeout},
	}
}

// Method implements Connector.
func (g *GitHub) Method() string { return MethodGitHub }

// Label implements Connector.
func (g *GitHub) Label() string { return "GitHub" }

// Discover implements Connector; GitHub's endpoints are fixed.
func (g *GitHub) Discover(context.Context) error { return nil }

// AuthCodeURL implements Connector. GitHub has no nonce (no ID token);
// state and PKCE bind the code to this browser and client.
func (g *GitHub) AuthCodeURL(_ context.Context, state, _, verifier string) (string, error) {
	return g.oauth.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier)), nil
}

type githubUser struct {
	ID        int64  `json:"id"`
	Login     string `json:"login"`
	Name      string `json:"name"`
	AvatarURL string `json:"avatar_url"`
}

type githubEmail struct {
	Email    string `json:"email"`
	Primary  bool   `json:"primary"`
	Verified bool   `json:"verified"`
}

// Exchange implements Connector: it redeems the code, then reads the user
// and their email addresses with the token (which is used for nothing
// else and not kept).
func (g *GitHub) Exchange(ctx context.Context, code, verifier, _ string) (Identity, error) {
	ctx = context.WithValue(ctx, oauth2.HTTPClient, g.client)
	tok, err := g.oauth.Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil {
		return Identity{}, fmt.Errorf("exchange authorization code: %w", err)
	}
	var user githubUser
	if err := g.get(ctx, tok.AccessToken, "/user", &user); err != nil {
		return Identity{}, err
	}
	if user.ID <= 0 {
		return Identity{}, errors.New("GitHub returned no user ID")
	}
	var emails []githubEmail
	if err := g.get(ctx, tok.AccessToken, "/user/emails", &emails); err != nil {
		return Identity{}, err
	}
	id := Identity{
		Method: MethodGitHub, Issuer: g.issuer, Subject: strconv.FormatInt(user.ID, 10),
		Name: strings.TrimSpace(user.Name), Picture: strings.TrimSpace(user.AvatarURL),
	}
	if id.Name == "" {
		id.Name = user.Login
	}
	for _, e := range emails {
		if e.Primary {
			// Only the primary address, and only once GitHub verified it:
			// anyone can add an unverified address to their account.
			id.Email, id.EmailVerified = strings.TrimSpace(e.Email), e.Verified
		}
	}
	return id, nil
}

func (g *GitHub) get(ctx context.Context, token, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.apiURL+path, http.NoBody)
	if err != nil {
		return fmt.Errorf("GitHub %s: %w", path, err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	resp, err := g.client.Do(req)
	if err != nil {
		return fmt.Errorf("GitHub %s: %w", path, err)
	}
	defer func() { _ = resp.Body.Close() }()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxGitHubResponse+1))
	if err != nil {
		return fmt.Errorf("GitHub %s: %w", path, err)
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("GitHub %s answered %d", path, resp.StatusCode)
	}
	if len(body) > maxGitHubResponse {
		return fmt.Errorf("GitHub %s: response too large", path)
	}
	if err := json.Unmarshal(body, out); err != nil {
		return fmt.Errorf("GitHub %s: decode: %w", path, err)
	}
	return nil
}
