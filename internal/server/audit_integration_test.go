//go:build integration

package server

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
)

type auditPage struct {
	Items []struct {
		ID        string  `json:"id"`
		Workspace *string `json:"workspace"`
		Actor     *struct {
			Email string `json:"email"`
		} `json:"actor"`
		Action   string         `json:"action"`
		Metadata map[string]any `json:"metadata"`
		IP       *string        `json:"ip"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
}

func (e *env) auditPage(u user, path string, query url.Values) (auditPage, response) {
	e.t.Helper()
	if len(query) > 0 {
		path += "?" + query.Encode()
	}
	res := e.as(u, http.MethodGet, path, nil)
	var p auditPage
	if res.status == http.StatusOK {
		res.json(e.t, &p)
	}
	return p, res
}

func (p *auditPage) actions() []string {
	out := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		out = append(out, it.Action)
	}
	return out
}

// TestAuditLogIsReadOnlyAndScoped proves who may read which audit entries:
// a workspace's owners and admins see that workspace's (without IP
// addresses), members are refused, non-members cannot tell the workspace
// exists, and only instance administrators see the whole installation.
func TestAuditLogIsReadOnlyAndScoped(t *testing.T) {
	e := startEnv(t)
	alice := e.adminAlice()
	admin, member, outsider := e.newUser("erin@nook.test"), e.newUser("dave@nook.test"), e.newUser("carol@nook.test")

	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Team", "slug": "team"}), 201, "create team")
	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces/team/invitations", map[string]string{"email": admin.email, "role": "admin"}), 201, "invite admin")
	expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/workspaces/team/invitations", map[string]string{"email": member.email, "role": "member"}), 201, "invite member")
	e.newUserSignIn(admin.email)
	e.newUserSignIn(member.email)
	expectStatus(t, e.as(alice, http.MethodPost, appsURL("team"), map[string]any{"slug": "web"}), 201, "create web")
	expectStatus(t, e.as(alice, http.MethodPost, appsURL("team"), map[string]any{"slug": "api"}), 201, "create api")
	expectStatus(t, e.as(admin, http.MethodPost, appURL("team", "web")+"/access/grants", map[string]any{"emails": []string{"kim@partner.test"}}), 200, "grant")
	// Another tenant with an app of the same name.
	expectStatus(t, e.as(outsider, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Other", "slug": "other"}), 201, "create other")
	expectStatus(t, e.as(outsider, http.MethodPost, appsURL("other"), map[string]any{"slug": "web"}), 201, "create other web")

	const teamLog = "/api/v1/workspaces/team/audit"

	// A non-member cannot tell the workspace exists; a member is refused.
	got, missing := e.as(outsider, http.MethodGet, teamLog, nil), e.as(outsider, http.MethodGet, "/api/v1/workspaces/nope/audit", nil)
	if got.status != http.StatusNotFound || got.errorCode(t) != "not_found" || missing.status != got.status || missing.errorCode(t) != got.errorCode(t) {
		t.Fatalf("non-member: %d %s (missing workspace: %d %s)", got.status, got.body, missing.status, missing.body)
	}
	expectStatus(t, e.as(member, http.MethodGet, teamLog, nil), http.StatusForbidden, "member")
	expectStatus(t, e.as(member, http.MethodGet, "/api/v1/admin/audit", nil), http.StatusForbidden, "member, installation log")
	expectStatus(t, e.as(admin, http.MethodGet, "/api/v1/admin/audit", nil), http.StatusForbidden, "workspace admin, installation log")

	// A workspace admin sees exactly the workspace's entries, newest first,
	// without addresses.
	all, res := e.auditPage(admin, teamLog, nil)
	expectStatus(t, res, http.StatusOK, "workspace admin")
	if len(all.Items) == 0 {
		t.Fatal("no entries")
	}
	for i, it := range all.Items {
		if it.Workspace == nil || *it.Workspace != "team" {
			t.Errorf("entry %s from workspace %v", it.Action, it.Workspace)
		}
		if it.IP != nil {
			t.Errorf("entry %s shows an address to a workspace admin", it.Action)
		}
		if i > 0 && strings.Compare(all.Items[i-1].ID, it.ID) <= 0 {
			t.Errorf("not newest first at %d", i)
		}
	}
	for _, want := range []string{"workspace.create", "invitation.create", "invitation.accept", "app.create", "access.grant"} {
		if !slices.Contains(all.actions(), want) {
			t.Errorf("missing %s in %v", want, all.actions())
		}
	}
	if all.Items[0].Action != "access.grant" || all.Items[0].Actor == nil || all.Items[0].Actor.Email != admin.email {
		t.Errorf("newest entry: %+v", all.Items[0])
	}

	// Filters.
	cases := []struct {
		query url.Values
		want  []string
	}{
		{url.Values{"app": {"web"}}, []string{"access.grant", "app.create"}},
		{url.Values{"app": {"api"}}, []string{"app.create"}},
		{url.Values{"action": {"access.grant"}}, []string{"access.grant"}},
		{url.Values{"action": {"app"}}, []string{"app.create", "app.create"}},
		{url.Values{"actor": {admin.email}, "action": {"access"}}, []string{"access.grant"}},
		{url.Values{"actor": {"Erin@Nook.Test"}, "app": {"web"}}, []string{"access.grant"}},
		{url.Values{"actor": {"nobody@nook.test"}}, []string{}},
		{url.Values{"since": {time.Now().Add(time.Hour).Format(time.RFC3339)}}, []string{}},
		{url.Values{"until": {time.Now().Add(-time.Hour).Format(time.RFC3339)}}, []string{}},
	}
	for _, c := range cases {
		p, got := e.auditPage(admin, teamLog, c.query)
		expectStatus(t, got, http.StatusOK, c.query.Encode())
		if got := p.actions(); !slices.Equal(got, c.want) {
			t.Errorf("%s: %v, want %v", c.query.Encode(), got, c.want)
		}
	}
	for _, q := range []url.Values{
		{"action": {"App.Create"}}, {"action": {"a.b.c"}}, {"app": {"Web!"}}, {"actor": {strings.Repeat("a", 255)}},
		{"since": {"yesterday"}}, {"since": {"2026-01-02T00:00:00Z"}, "until": {"2026-01-01T00:00:00Z"}},
		{"cursor": {"not-a-cursor"}}, {"limit": {"0"}},
	} {
		_, got := e.auditPage(admin, teamLog, q)
		expectStatus(t, got, http.StatusBadRequest, "invalid "+q.Encode())
	}

	// Pages of one walk the whole log in the same order.
	var walked []string
	cursor := ""
	for range 100 {
		q := url.Values{"limit": {"1"}}
		if cursor != "" {
			q.Set("cursor", cursor)
		}
		p, got := e.auditPage(admin, teamLog, q)
		expectStatus(t, got, http.StatusOK, "page")
		for _, it := range p.Items {
			walked = append(walked, it.ID)
		}
		if p.NextCursor == nil {
			break
		}
		cursor = *p.NextCursor
	}
	ids := make([]string, 0, len(all.Items))
	for _, it := range all.Items {
		ids = append(ids, it.ID)
	}
	if !slices.Equal(walked, ids) {
		t.Fatalf("paging gave %d entries, the full list %d", len(walked), len(ids))
	}

	// The installation's log: every workspace, the installation-wide
	// entries, and addresses; narrowed to one workspace on request.
	inst, res := e.auditPage(alice, "/api/v1/admin/audit", url.Values{"limit": {"100"}})
	expectStatus(t, res, http.StatusOK, "instance admin")
	workspaces := map[string]bool{}
	for _, it := range inst.Items {
		if it.Workspace != nil {
			workspaces[*it.Workspace] = true
		}
	}
	if !workspaces["team"] || !workspaces["other"] {
		t.Errorf("installation log covers %v", workspaces)
	}
	if !slices.Contains(inst.actions(), "user.create") {
		t.Errorf("installation-wide entries missing: %v", inst.actions())
	}
	other, res := e.auditPage(alice, "/api/v1/admin/audit", url.Values{"workspace": {"other"}, "app": {"web"}})
	expectStatus(t, res, http.StatusOK, "one workspace")
	if got := other.actions(); !slices.Equal(got, []string{"app.create"}) || other.Items[0].Actor.Email != outsider.email {
		t.Errorf("other's web: %v", got)
	}
	if gone, res := e.auditPage(alice, "/api/v1/admin/audit", url.Values{"workspace": {"gone"}}); res.status != http.StatusOK || len(gone.Items) != 0 {
		t.Errorf("unknown workspace: %d %d entries", res.status, len(gone.Items))
	}
	expectStatus(t, e.as(alice, http.MethodGet, "/api/v1/admin/audit?workspace=Not+A+Slug", nil), http.StatusBadRequest, "bad workspace slug")

	// Read-only: nothing writes or removes entries.
	before := e.count("SELECT count(*) FROM audit_log")
	for _, m := range []string{http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete} {
		for _, path := range []string{teamLog, "/api/v1/admin/audit"} {
			if res := e.as(alice, m, path, map[string]string{}); res.status < 400 {
				t.Errorf("%s %s: %d", m, path, res.status)
			}
		}
	}
	if after := e.count("SELECT count(*) FROM audit_log"); after != before {
		t.Fatalf("audit log changed: %d -> %d", before, after)
	}
}
