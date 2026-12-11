//go:build integration

package server

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/the-asmit/nook/internal/apps"
)

// TestRootImagesAreRefusedUnlessAnAdminAllowsThem proves that a release of
// an image whose default user is root fails before anything starts, with
// a log that says how to fix the Dockerfile; that only instance admins can
// allow root for an app, audited once per change; and that the same image
// is then released.
func TestRootImagesAreRefusedUnlessAnAdminAllowsThem(t *testing.T) {
	r := startRuntimeEnv(t, nil)
	r.newRuntimeApp(r.alice, r.ws, "web", nil)
	wsID, appID := r.appIDs(r.ws, "web")
	root := pushImage(t, apps.RepositoryName(wsID, appID), "root", testAppLayer(t), map[string]any{"Cmd": []string{"/testapp"}})

	n := r.releaseImage(r.ws, "web", root)
	d := r.waitStatus(r.alice, r.ws, "web", n, 2*time.Minute, "failed", "live")
	if d.Status != "failed" || !strings.Contains(d.FailureReason, "the image runs as root") {
		t.Fatalf("root image: %+v", d)
	}
	log := r.buildLog(r.alice, r.ws, "web", n)
	for _, want := range []string{"USER not set", "RUN adduser -D -u 10001 app", "USER 10001", "instance admin can allow"} {
		if !strings.Contains(log, want) {
			t.Errorf("the log does not say %q:\n%s", want, log)
		}
	}
	if c := r.count("SELECT count(*) FROM app_instances WHERE app_id = $1", appID); c != 0 {
		t.Fatalf("%d instances of a refused release", c)
	}

	// Only instance admins may allow it, even workspace owners may not.
	bob := r.newUser("bob@nook.test")
	expectStatus(t, r.as(bob, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Bob", "slug": "bobs"}), 201, "bob's workspace")
	expectStatus(t, r.as(bob, http.MethodPost, appsURL("bobs"), map[string]any{"slug": "web"}), 201, "bob's app")
	expectStatus(t, r.as(bob, http.MethodPut, "/api/v1/admin/workspaces/bobs/apps/web/run-as-root", map[string]bool{"allowed": true}),
		http.StatusForbidden, "an owner allows root")

	path := "/api/v1/admin/workspaces/" + r.ws + "/apps/web/run-as-root"
	expectStatus(t, r.as(r.alice, http.MethodPut, path, map[string]any{}), http.StatusBadRequest, "no allowed")
	expectStatus(t, r.as(r.alice, http.MethodPut, "/api/v1/admin/workspaces/"+r.ws+"/apps/nothing/run-as-root", map[string]bool{"allowed": true}),
		http.StatusNotFound, "missing app")
	for range 2 {
		res := r.as(r.alice, http.MethodPut, path, map[string]bool{"allowed": true})
		expectStatus(t, res, http.StatusOK, "allow root")
		var app struct {
			Allowed bool `json:"run_as_root_allowed"`
		}
		res.json(t, &app)
		if !app.Allowed {
			t.Fatalf("allowed root: %s", res.body)
		}
	}
	if c := r.count("SELECT count(*) FROM audit_log WHERE action = 'app.allow_root' AND target_id = $1 AND metadata->>'allowed' = 'true'", appID.String()); c != 1 {
		t.Fatalf("%d audit entries for allowing root, want 1 (the second call changed nothing)", c)
	}

	n = r.releaseImage(r.ws, "web", root)
	r.waitLive(r.alice, r.ws, "web", n)

	expectStatus(t, r.as(r.alice, http.MethodPut, path, map[string]bool{"allowed": false}), http.StatusOK, "stop allowing root")
	if c := r.count("SELECT count(*) FROM audit_log WHERE action = 'app.allow_root' AND target_id = $1", appID.String()); c != 2 {
		t.Fatalf("%d audit entries, want 2", c)
	}
}
