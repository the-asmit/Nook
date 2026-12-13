//go:build integration

package server

import (
	"net/http"
	"testing"
)

// TestDashboardSummaries covers the read-only endpoints the dashboard's
// overview pages use: the installation's version, a
// workspace's databases and usage (tenant-scoped), and the admin pages' workspace
// usage and cluster overview (instance admins only).
func TestDashboardSummaries(t *testing.T) {
	e := startEnv(t)
	alice := e.adminAlice()
	bob := e.newUser("bob@nook.test")

	var server struct {
		Version string `json:"version"`
		Commit  string `json:"commit"`
		Release *bool  `json:"release"`
	}
	e.as(bob, http.MethodGet, "/api/v1/server", nil).json(t, &server)
	if server.Version == "" || server.Commit == "" || server.Release == nil {
		t.Fatalf("server info: %+v", server)
	}

	expectStatus(t, e.as(alice, http.MethodPost, appsURL(alice.personal), map[string]any{"slug": "web"}), 201, "create an app")
	var dbs struct {
		Items []any `json:"items"`
	}
	res := e.as(alice, http.MethodGet, "/api/v1/workspaces/"+alice.personal+"/databases", nil)
	expectStatus(t, res, http.StatusOK, "list databases")
	res.json(t, &dbs)
	if dbs.Items == nil || len(dbs.Items) != 0 {
		t.Fatalf("databases of a workspace without any: %+v", dbs)
	}
	// Another workspace's databases do not exist for bob.
	expectStatus(t, e.as(bob, http.MethodGet, "/api/v1/workspaces/"+alice.personal+"/databases", nil), http.StatusNotFound,
		"another tenant's databases")

	// A member sees their own workspace's quota and usage; another tenant's
	// does not exist for them.
	var own struct {
		Quota struct {
			MaxApps     int32 `json:"max_apps"`
			MaxMemoryMB int32 `json:"max_memory_mb"`
			Default     bool  `json:"default"`
		} `json:"quota"`
		Usage struct {
			Apps     *int64 `json:"apps"`
			MemoryMB *int64 `json:"memory_mb"`
		} `json:"usage"`
	}
	res = e.as(alice, http.MethodGet, "/api/v1/workspaces/"+alice.personal+"/usage", nil)
	expectStatus(t, res, http.StatusOK, "workspace usage")
	res.json(t, &own)
	if own.Usage.Apps == nil || *own.Usage.Apps != 1 || own.Usage.MemoryMB == nil || *own.Usage.MemoryMB != 0 ||
		!own.Quota.Default || own.Quota.MaxApps == 0 || own.Quota.MaxMemoryMB == 0 {
		t.Fatalf("alice's own usage: %+v", own)
	}
	expectStatus(t, e.as(bob, http.MethodGet, "/api/v1/workspaces/"+alice.personal+"/usage", nil), http.StatusNotFound,
		"another tenant's usage")

	for _, path := range []string{"/api/v1/admin/overview", "/api/v1/admin/workspaces"} {
		expectStatus(t, e.as(bob, http.MethodGet, path, nil), http.StatusForbidden, path+" as a non-admin")
	}

	var usage struct {
		Items []struct {
			Slug    string `json:"slug"`
			Members int64  `json:"members"`
			Quota   struct {
				MaxApps int32 `json:"max_apps"`
				Default bool  `json:"default"`
			} `json:"quota"`
			Usage struct {
				Apps int64 `json:"apps"`
			} `json:"usage"`
		} `json:"items"`
	}
	e.as(alice, http.MethodGet, "/api/v1/admin/workspaces", nil).json(t, &usage)
	found := false
	for _, w := range usage.Items {
		if w.Slug == alice.personal {
			found = true
			if w.Usage.Apps != 1 || w.Members != 1 || !w.Quota.Default || w.Quota.MaxApps == 0 {
				t.Fatalf("alice's workspace usage: %+v", w)
			}
		}
	}
	if !found || len(usage.Items) < 2 {
		t.Fatalf("workspace usage: %+v", usage.Items)
	}

	var overview struct {
		Nodes struct {
			Total int64 `json:"total"`
		} `json:"nodes"`
		Apps struct {
			Total   int64 `json:"total"`
			Stopped int64 `json:"stopped"`
		} `json:"apps"`
		Events []any `json:"events"`
	}
	e.as(alice, http.MethodGet, "/api/v1/admin/overview", nil).json(t, &overview)
	if overview.Apps.Total != 1 || overview.Nodes.Total != 0 || overview.Events == nil {
		t.Fatalf("overview: %+v", overview)
	}
}
