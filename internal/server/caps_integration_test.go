//go:build integration

package server

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/workspace"
)

// TestOwnedWorkspacesAreCapped proves that quotas cannot be multiplied by
// creating workspaces: a user owns at most NOOK_QUOTA_MAX_OWNED_WORKSPACES
// team workspaces, their personal one does not count, and handing a
// workspace to someone else frees the slot.
func TestOwnedWorkspacesAreCapped(t *testing.T) {
	e := startEnvWith(t, map[string]string{"NOOK_QUOTA_MAX_OWNED_WORKSPACES": "2"})
	alice, carol := e.newUser("alice@nook.test"), e.newUser("carol@nook.test")

	for _, slug := range []string{"one", "two"} {
		expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": slug, "slug": slug}), 201, "create "+slug)
	}
	r := e.as(alice, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Three", "slug": "three"})
	if r.status != http.StatusConflict || r.errorCode(t) != "too_many_workspaces" {
		t.Fatalf("third workspace: %d %s, want 409 too_many_workspaces", r.status, r.body)
	}
	// Someone else's cap is their own.
	expectStatus(t, e.as(carol, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Carol", "slug": "carols"}), 201, "carol's workspace")

	// Hand "two" to carol and leave it: alice owns one again.
	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces/two/invitations", map[string]string{"email": "carol@nook.test", "role": "owner"}), 201, "invite carol")
	e.newUserSignIn("carol@nook.test")
	expectStatus(t, e.as(alice, http.MethodDelete, "/api/v1/workspaces/two/members/"+alice.id.String(), nil), 204, "alice leaves")
	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Three", "slug": "three"}), 201, "create three after leaving")
}

// TestTokensAndInvitationsAreCapped proves the per-user token cap and the
// per-workspace cap on open invitations, and that revoking frees a slot.
func TestTokensAndInvitationsAreCapped(t *testing.T) {
	e := startEnv(t)
	alice := e.newUser("alice@nook.test")

	// newUser already gave alice one token.
	var last string
	for i := 1; i < auth.MaxActiveTokens; i++ {
		r := e.as(alice, http.MethodPost, "/api/v1/tokens", map[string]string{"name": fmt.Sprintf("t%d", i)})
		expectStatus(t, r, 201, "token")
		var out struct {
			Metadata struct {
				ID string `json:"id"`
			} `json:"metadata"`
		}
		r.json(t, &out)
		last = out.Metadata.ID
	}
	r := e.as(alice, http.MethodPost, "/api/v1/tokens", map[string]string{"name": "one too many"})
	if r.status != http.StatusConflict || r.errorCode(t) != "too_many_tokens" {
		t.Fatalf("token over the cap: %d %s, want 409 too_many_tokens", r.status, r.body)
	}
	expectStatus(t, e.as(alice, http.MethodDelete, "/api/v1/tokens/"+last, nil), 204, "revoke")
	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/tokens", map[string]string{"name": "after revoking"}), 201, "token after revoking")

	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Team", "slug": "team"}), 201, "create")
	var first string
	for i := range workspace.MaxOpenInvitations {
		res := e.as(alice, http.MethodPost, "/api/v1/workspaces/team/invitations", map[string]string{"email": fmt.Sprintf("p%d@partner.test", i)})
		expectStatus(t, res, 201, "invite")
		if i == 0 {
			var inv struct {
				ID string `json:"id"`
			}
			res.json(t, &inv)
			first = inv.ID
		}
	}
	r = e.as(alice, http.MethodPost, "/api/v1/workspaces/team/invitations", map[string]string{"email": "late@partner.test"})
	if r.status != http.StatusConflict || r.errorCode(t) != "too_many_invitations" {
		t.Fatalf("invitation over the cap: %d %s, want 409 too_many_invitations", r.status, r.body)
	}
	expectStatus(t, e.as(alice, http.MethodDelete, "/api/v1/workspaces/team/invitations/"+first, nil), 204, "revoke invitation")
	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces/team/invitations", map[string]string{"email": "late@partner.test"}), 201, "invite after revoking")
}
