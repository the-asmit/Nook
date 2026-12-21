//go:build integration

package server

import (
	"bytes"
	"context"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/the-asmit/nook/internal/archive"
	"github.com/the-asmit/nook/internal/pki"
	"github.com/the-asmit/nook/internal/registry"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/testinfra"
)

// statusCancelled is the API status of a canceled deployment.
const statusCancelled = string(store.DeploymentStatusCancelled)

// buildEnv is a control plane with one joined, running build agent.
type buildEnv struct {
	*env
	alice user
	ws    string
	agent *runningAgent
	// agentOverrides configure the agents joinBuilder starts.
	agentOverrides map[string]string
	// agentState is the state directory of the first agent.
	agentState string
}

func startBuildEnv(t *testing.T, overrides map[string]string) *buildEnv {
	t.Helper()
	return startBuildEnvWith(t, overrides, nil)
}

// startBuildEnvWith also configures the agent.
func startBuildEnvWith(t *testing.T, overrides, agentOverrides map[string]string) *buildEnv {
	t.Helper()
	e := startEnvWith(t, overrides)
	alice := e.adminAlice()
	b := &buildEnv{env: e, alice: alice, ws: alice.personal, agentOverrides: agentOverrides}
	b.agent = b.joinBuilder("builder-1", e.primary.grpc)
	return b
}

// joinedState joins a node and returns its agent's state directory.
func (b *buildEnv) joinedState(name, grpcAddr string) string {
	b.t.Helper()
	token, caHash := b.joinToken(b.alice, nil)
	return joinAgent(b.t, grpcAddr, token, caHash, name)
}

// joinBuilder joins and runs an agent and waits until its node is ready.
func (b *buildEnv) joinBuilder(name, grpcAddr string) *runningAgent {
	b.t.Helper()
	state := b.joinedState(name, grpcAddr)
	if b.agentState == "" {
		b.agentState = state
	}
	cfg := agentConfigWith(b.t, state, b.agentOverrides)
	a := runConfiguredAgent(b.t, &cfg, agentLogger(b.t, name))
	eventually(b.t, nodeReadyWithin, name+" ready", func() bool { return b.nodeStatus(b.alice, name) == "ready" })
	return a
}

// waitAccepted waits until the node has accepted the first build attempt.
// "building" is set when the build is placed, before the command reaches
// the node: an instance stopped in between loses the command, and the
// attempt is retried after the accept timeout (correct, but a test of an
// outage during a build must stop it during the build).
func (b *buildEnv) waitAccepted() {
	b.t.Helper()
	eventually(b.t, time.Minute, "the node to accept the first attempt", func() bool {
		return b.count("SELECT count(*) FROM builds WHERE attempt = 1 AND started_at IS NOT NULL") == 1
	})
}

// project writes files into a new folder.
func project(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for name, content := range files {
		p := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// createApp creates a stopped app for build tests: a stopped app keeps a
// finished build "built" instead of releasing it (runtime tests use
// running apps).
func (b *buildEnv) createApp(u user, ws, slug string) {
	b.t.Helper()
	expectStatus(b.t, b.as(u, http.MethodPost, "/api/v1/workspaces/"+ws+"/apps", map[string]any{"slug": slug}), http.StatusCreated, "create app "+slug)
	expectStatus(b.t, b.as(u, http.MethodPost, appURL(ws, slug)+"/stop", nil), http.StatusOK, "stop app "+slug)
}

func appURL(ws, app string) string { return "/api/v1/workspaces/" + ws + "/apps/" + app }

type deploymentResp struct {
	Number          int32   `json:"number"`
	Status          string  `json:"status"`
	ImageDigest     *string `json:"image_digest"`
	Image           *string `json:"image"`
	FailureReason   string  `json:"failure_reason"`
	CancelRequested bool    `json:"cancel_requested"`
	ImageDeleted    bool    `json:"image_deleted"`
	Builds          []struct {
		Attempt int32   `json:"attempt"`
		Node    string  `json:"node"`
		Result  *string `json:"result"`
		Message string  `json:"message"`
	} `json:"builds"`
}

type createResp struct {
	Deployment deploymentResp `json:"deployment"`
	Upload     struct {
		URL     string            `json:"url"`
		Method  string            `json:"method"`
		Headers map[string]string `json:"headers"`
	} `json:"upload"`
}

// withBase replaces __BASE__ in dir's Dockerfile with a busybox base image
// pushed into the app's repository, so builds need no internet access
// (the build token covers that repository). Like distroless "nonroot"
// images, it runs as an unprivileged user, so releases are not refused
// for running as root.
func (b *buildEnv) withBase(ws, app, dir string) {
	b.t.Helper()
	path := filepath.Join(dir, "Dockerfile")
	data, err := os.ReadFile(path)
	if err != nil || !bytes.Contains(data, []byte("__BASE__")) {
		return
	}
	var wsID, appID string
	if err = b.db.QueryRow(context.Background(), `SELECT a.workspace_id::text, a.id::text FROM apps a JOIN workspaces w ON w.id = a.workspace_id
		WHERE w.slug = $1 AND a.slug = $2 AND a.deleted_at IS NULL`, ws, app).Scan(&wsID, &appID); err != nil {
		b.t.Fatalf("base image for %s/%s: %v", ws, app, err)
	}
	layer, err := testinfra.BusyboxLayer(context.Background())
	if err != nil {
		b.t.Fatal(err)
	}
	repo := wsID + "/" + appID
	ref := shared.storage.Registry.NetworkAddr + "/" + repo + "@" + pushImage(b.t, repo, "base", layer, map[string]any{"Cmd": []string{"sh"}, "User": "65532:65532"})
	if err = os.WriteFile(path, bytes.ReplaceAll(data, []byte("__BASE__"), []byte(ref)), 0o600); err != nil { //nolint:gosec // G703: the test's own project folder.
		b.t.Fatal(err)
	}
}

// startDeploy packs dir and creates a deployment for it, returning the
// archive and the upload instructions.
func (b *buildEnv) startDeploy(u user, ws, app, dir string) ([]byte, createResp) {
	b.t.Helper()
	b.withBase(ws, app, dir)
	var buf bytes.Buffer
	res, err := archive.Pack(dir, &buf, archive.PackOptions{})
	if err != nil {
		b.t.Fatal(err)
	}
	r := b.as(u, http.MethodPost, appURL(ws, app)+"/deployments", map[string]any{
		"source_size": res.Size, "source_sha256": hex.EncodeToString(res.SHA256),
	})
	var out createResp
	r.json(b.t, &out)
	if r.status != http.StatusCreated {
		b.t.Fatalf("create deployment: %d %s", r.status, r.body)
	}
	return buf.Bytes(), out
}

// upload sends body to a presigned upload and returns the storage status.
func upload(t *testing.T, c *createResp, body []byte) int {
	t.Helper()
	req, err := http.NewRequestWithContext(context.Background(), c.Upload.Method, c.Upload.URL, bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	for k, v := range c.Upload.Headers {
		req.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = io.Copy(io.Discard, resp.Body)
	_ = resp.Body.Close()
	return resp.StatusCode
}

// deploy packs, uploads and confirms; it returns the deployment number.
func (b *buildEnv) deploy(u user, ws, app, dir string) int32 {
	b.t.Helper()
	data, c := b.startDeploy(u, ws, app, dir)
	if code := upload(b.t, &c, data); code != http.StatusOK {
		b.t.Fatalf("upload: HTTP %d", code)
	}
	expectStatus(b.t, b.as(u, http.MethodPost, appURL(ws, app)+"/deployments/"+itoa(c.Deployment.Number)+"/upload-complete", nil), http.StatusOK, "confirm")
	return c.Deployment.Number
}

func itoa(n int32) string { return strconv.Itoa(int(n)) }

func (b *buildEnv) deployment(u user, ws, app string, n int32) deploymentResp {
	b.t.Helper()
	var d deploymentResp
	b.as(u, http.MethodGet, appURL(ws, app)+"/deployments/"+itoa(n), nil).json(b.t, &d)
	return d
}

// waitStatus waits until the deployment has one of the statuses.
func (b *buildEnv) waitStatus(u user, ws, app string, n int32, within time.Duration, statuses ...string) deploymentResp {
	b.t.Helper()
	var d deploymentResp
	eventually(b.t, within, "deployment #"+itoa(n)+" to be "+strings.Join(statuses, "/"), func() bool {
		d = b.deployment(u, ws, app, n)
		for _, s := range statuses {
			if d.Status == s {
				return true
			}
		}
		return false
	})
	return d
}

func (b *buildEnv) buildLog(u user, ws, app string, n int32) string {
	b.t.Helper()
	return b.as(u, http.MethodGet, appURL(ws, app)+"/deployments/"+itoa(n)+"/build-log", nil).body
}

// registryClient talks to the shared registry as the control plane does.
func registryClient(t *testing.T) *registry.Client {
	t.Helper()
	ca, _, err := pki.LoadOrCreateCA(shared.caPath)
	if err != nil {
		t.Fatal(err)
	}
	cfg := &registry.Config{Addr: shared.storage.Registry.Addr, Service: "nook-registry", Issuer: "nook", RequestTimeout: 30 * time.Second}
	return registry.NewClient(cfg, registry.NewIssuer(ca, "nook", "nook-registry"), ca)
}

// helloDockerfile builds quickly and prints marker in its log.
func helloDockerfile(marker string) map[string]string {
	return map[string]string{
		"Dockerfile": "FROM __BASE__\nCOPY marker.txt /marker.txt\nRUN cat /marker.txt\n",
		"marker.txt": marker + "\n",
	}
}

// slowDockerfile runs long enough to be caught building.
func slowDockerfile(marker string, seconds int) map[string]string {
	return map[string]string{
		"Dockerfile": "FROM __BASE__\nCOPY marker.txt /marker.txt\nRUN cat /marker.txt && sleep " + strconv.Itoa(seconds) + "\n",
		"marker.txt": marker + "\n",
	}
}
