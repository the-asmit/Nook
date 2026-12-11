//go:build integration

package server

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/goccy/go-yaml"

	"github.com/the-asmit/nook/internal/testinfra"
)

// specOperation is one operation of api/openapi.yaml.
type specOperation struct {
	method, path string
	// public operations declare `security: []`; gateway is the internal API.
	public, gateway bool
}

// specOperations reads every operation from api/openapi.yaml, so a new
// route is covered by the sweep below the moment it is documented (and
// the router test makes sure it is documented).
func specOperations(t *testing.T) []specOperation {
	t.Helper()
	data, err := os.ReadFile("../../api/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	if err := yaml.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	var ops []specOperation
	for path, item := range spec.Paths {
		for method, raw := range item {
			op, ok := raw.(map[string]any)
			if method == "parameters" || !ok {
				continue
			}
			o := specOperation{method: strings.ToUpper(method), path: path}
			if security, ok := op["security"].([]any); ok {
				o.public = len(security) == 0
				for _, s := range security {
					if m, ok := s.(map[string]any); ok {
						_, o.gateway = m["gatewaySecret"]
					}
				}
			}
			ops = append(ops, o)
		}
	}
	if len(ops) < 50 {
		t.Fatalf("only %d operations in api/openapi.yaml", len(ops))
	}
	return ops
}

// sweepBodies are valid request bodies, so the sweep reaches the access
// checks of handlers that validate their input first.
var sweepBodies = map[string]map[string]any{
	"PATCH /api/v1/workspaces/{slug}":                         {"name": "Taken over"},
	"PATCH /api/v1/workspaces/{slug}/members/{user_id}":       {"role": "member"},
	"POST /api/v1/workspaces/{slug}/invitations":              {"email": "mallory@nook.test"},
	"POST /api/v1/workspaces/{slug}/apps":                     {"slug": "intruder"},
	"PATCH /api/v1/workspaces/{slug}/apps/{app}":              {"memory_mb": 128},
	"POST /api/v1/workspaces/{slug}/apps/{app}/rollback":      {"to": 1},
	"PUT /api/v1/workspaces/{slug}/apps/{app}/env":            {"vars": map[string]string{"GREETING": "hi"}},
	"PUT /api/v1/workspaces/{slug}/apps/{app}/access":         {"mode": "public"},
	"POST /api/v1/workspaces/{slug}/apps/{app}/access/grants": {"emails": []string{"mallory@nook.test"}},
	"POST /api/v1/workspaces/{slug}/apps/{app}/deployments":   {"source_size": 100, "source_sha256": strings.Repeat("ab", 32)},
	"PUT /api/v1/admin/workspaces/{slug}/quota":               {"max_apps": 100},
	"PUT /api/v1/nodes/{node}/labels":                         {"labels": map[string]string{"a": "b"}},
	"PATCH /api/v1/admin/users/{user_id}":                     {"disabled": true},
}

// errorCodeOf returns error.code of an error envelope, or "".
func errorCodeOf(r response) string {
	var env struct {
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	_ = json.Unmarshal([]byte(r.body), &env)
	return env.Error.Code
}

// fill replaces the path parameters with the given values.
func fill(path string, params map[string]string) string {
	for k, v := range params {
		path = strings.ReplaceAll(path, "{"+k+"}", v)
	}
	return path
}

func mutating(method string) bool {
	return method != http.MethodGet && method != http.MethodHead
}

// adminOnly reports whether a route belongs to instance administrators.
func adminOnly(path string) bool {
	for _, p := range []string{"/api/v1/admin/", "/api/v1/nodes", "/api/v1/join-tokens"} {
		if strings.HasPrefix(path, p) {
			return true
		}
	}
	return false
}

// TestEveryRouteEnforcesAccess sweeps every documented operation and
// checks the access rules that must hold for all of them: credentials are
// required, a user outside a workspace cannot tell that it or anything in
// it exists, instance administration is refused to everyone else, and a
// cookie session cannot change anything without the CSRF token.
func TestEveryRouteEnforcesAccess(t *testing.T) {
	e := startEnv(t)
	alice := e.browser()
	alice.signIn(testinfra.DexAlice)
	bob := e.newUser("bob@nook.test")

	// Alice's workspace holds one of everything a path can name, so a
	// missing membership check would find a real resource, not a 404.
	expectStatus(t, alice.postAPI("/api/v1/workspaces", map[string]string{"name": "Team", "slug": "team"}), 201, "create workspace")
	expectStatus(t, alice.postAPI(appsURL("team"), map[string]any{"slug": "web"}), 201, "create app")
	var inv struct {
		ID string `json:"id"`
	}
	r := alice.postAPI("/api/v1/workspaces/team/invitations", map[string]string{"email": "carol@nook.test"})
	expectStatus(t, r, 201, "invite")
	r.json(t, &inv)
	var tok struct {
		Metadata struct {
			ID string `json:"id"`
		} `json:"metadata"`
	}
	r = alice.postAPI("/api/v1/tokens", map[string]string{"name": "sweep"})
	expectStatus(t, r, 201, "create token")
	r.json(t, &tok)
	var me struct {
		User struct {
			ID string `json:"id"`
		} `json:"user"`
	}
	alice.api(http.MethodGet, "/api/v1/me", nil, nil).json(t, &me)

	params := map[string]string{
		"slug": "team", "app": "web", "user_id": me.User.ID, "invitation_id": inv.ID,
		"token_id": tok.Metadata.ID, "key": "GREETING", "email": "friend@nook.test",
		"number": "1", "dump": "0193a4f0-0000-7000-8000-000000000000",
		"node": "node-1", "server": "0193a4f0-0000-7000-8000-000000000001",
		"app_id": "0193a4f0-0000-7000-8000-000000000002", "host": "web--team.apps.localhost", "name": "web--team",
	}
	absent := map[string]string{}
	for k, v := range params {
		absent[k] = v
	}
	absent["slug"], absent["app"], absent["token_id"] = "elsewhere", "nothing", "0193a4f0-0000-7000-8000-000000000003"
	csrf := alice.csrf()
	notFound := 0

	for _, op := range specOperations(t) {
		path := fill(op.path, params)
		name := op.method + " " + op.path
		switch {
		case op.gateway:
			// The internal API hides itself from anyone without the gateway secret.
			expectStatus(t, e.bearer("", op.method, path, map[string]any{}), http.StatusNotFound, name+" without the gateway secret")
			expectStatus(t, e.as(bob, op.method, path, map[string]any{}), http.StatusNotFound, name+" with a user token")
			continue
		case strings.HasPrefix(op.path, "/api/v1/registry/"):
			expectStatus(t, e.bearer("", op.method, path, map[string]any{}), http.StatusUnauthorized, name+" without the maintenance secret")
			expectStatus(t, e.as(bob, op.method, path, map[string]any{}), http.StatusUnauthorized, name+" with a user token")
			continue
		case op.public || !strings.HasPrefix(op.path, "/api/"):
			continue
		}

		expectStatus(t, e.bearer("", op.method, path, map[string]any{}), http.StatusUnauthorized, name+" without credentials")

		body := sweepBodies[name]
		if body == nil {
			body = map[string]any{}
		}
		switch {
		case adminOnly(op.path):
			expectStatus(t, e.as(bob, op.method, path, body), http.StatusForbidden, name+" as a non-admin")
		case strings.HasPrefix(op.path, "/api/v1/workspaces/{slug}"), op.path == "/api/v1/tokens/{token_id}":
			// Someone else's workspace (or token) must look exactly like
			// one that does not exist: same status, same error code, and
			// never a success or a 403 that would confirm it is there.
			theirs := e.as(bob, op.method, path, body)
			missing := e.as(bob, op.method, fill(op.path, absent), body)
			if theirs.status < 300 && op.path != "/api/v1/tokens/{token_id}" || theirs.status == http.StatusForbidden ||
				theirs.status != missing.status || errorCodeOf(theirs) != errorCodeOf(missing) {
				t.Errorf("%s from outside: %d %s, but %d %s for one that does not exist", name,
					theirs.status, theirs.body, missing.status, missing.body)
			}
			if theirs.status == http.StatusNotFound {
				notFound++
			}
		}

		if mutating(op.method) {
			for what, headers := range map[string]map[string]string{
				"without the CSRF token":      {"Origin": e.base},
				"with a wrong CSRF token":     {"Origin": e.base, "X-CSRF-Token": csrf + "x"},
				"from another origin":         {"Origin": "https://evil.example", "X-CSRF-Token": csrf},
				"with no Origin and no token": {},
			} {
				res := alice.api(op.method, path, map[string]any{}, headers)
				if res.status != http.StatusForbidden || res.errorCode(t) != "csrf_failed" {
					t.Errorf("%s %s: status %d, want 403 csrf_failed: %s", name, what, res.status, res.body)
				}
			}
		}
	}

	// Most of them answer 404 outright; the rest reject the request for a
	// reason that does not depend on the workspace (such as app databases
	// not being set up on this installation).
	if notFound < 35 {
		t.Errorf("only %d workspace routes answered 404 from outside", notFound)
	}

	// Nothing above changed alice's things: her token and workspace remain.
	var tokens struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
	}
	alice.api(http.MethodGet, "/api/v1/tokens", nil, nil).json(t, &tokens)
	found := false
	for _, it := range tokens.Items {
		found = found || it.ID == tok.Metadata.ID
	}
	if !found {
		t.Error("alice's token disappeared during the sweep")
	}
	expectStatus(t, alice.api(http.MethodGet, appURL("team", "web"), nil, nil), http.StatusOK, "alice's app")
	expectStatus(t, alice.api(http.MethodGet, "/api/v1/workspaces/team/invitations", nil, nil), http.StatusOK, "alice's invitations")
}
