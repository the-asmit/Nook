package agent

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/client"

	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// fakeEngine is a Docker Engine API that answers the calls the helper
// and database removal code makes, from canned answers, and records them.
type fakeEngine struct {
	mu    sync.Mutex
	calls []string
	// status answers "METHOD /path" with a status code ("METHOD
	// /containers/*" for any container); the default is success for the
	// calls below and 404 for anything else.
	status map[string]int
	// containers are listed and inspected by ID.
	containers []container.Summary
	env        map[string][]string
	// deleteMisses answers that many container removals with 404 before
	// the default: a container the engine is still creating.
	deleteMisses int
}

var apiVersion = regexp.MustCompile(`^/v[0-9.]+`)

func (f *fakeEngine) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := apiVersion.ReplaceAllString(r.URL.Path, "")
	call := r.Method + " " + path
	if name := r.URL.Query().Get("name"); name != "" {
		call += "?name=" + name
	}
	f.mu.Lock()
	f.calls = append(f.calls, call)
	code, set := f.status[r.Method+" "+path]
	if !set && strings.HasPrefix(path, "/containers/") {
		code, set = f.status[r.Method+" /containers/*"]
	}
	if !set && r.Method == http.MethodDelete && strings.HasPrefix(path, "/containers/") && f.deleteMisses > 0 {
		f.deleteMisses--
		code, set = http.StatusNotFound, true
	}
	f.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	if set && code >= 300 {
		w.WriteHeader(code)
		_ = json.NewEncoder(w).Encode(map[string]string{"message": "canned failure"})
		return
	}
	switch {
	case r.Method == http.MethodGet && path == "/containers/json":
		_ = json.NewEncoder(w).Encode(f.listed(r.URL.Query().Get("filters")))
	case r.Method == http.MethodGet && strings.HasSuffix(path, "/json") && strings.HasPrefix(path, "/containers/"):
		id := strings.TrimSuffix(strings.TrimPrefix(path, "/containers/"), "/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"Id": id, "Config": map[string]any{"Env": f.env[id]}})
	case r.Method == http.MethodDelete:
		w.WriteHeader(http.StatusNoContent)
	default:
		w.WriteHeader(http.StatusNotFound)
		_ = json.NewEncoder(w).Encode(map[string]string{"message": "no such object"})
	}
}

// listed applies the label filters the client sends, as the engine does.
func (f *fakeEngine) listed(filters string) []container.Summary {
	var parsed map[string]map[string]bool
	_ = json.Unmarshal([]byte(filters), &parsed)
	var out []container.Summary
	for i := range f.containers {
		c := &f.containers[i]
		match := true
		for label := range parsed["label"] {
			k, v, _ := strings.Cut(label, "=")
			if c.Labels[k] != v {
				match = false
			}
		}
		if match {
			out = append(out, *c)
		}
	}
	return out
}

func (f *fakeEngine) recorded() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.Clone(f.calls)
}

func fakeDocker(t *testing.T, f *fakeEngine, owner string) *docker {
	t.Helper()
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	c, err := client.New(client.WithHost("tcp://"+strings.TrimPrefix(srv.URL, "http://")), client.WithAPIVersion("1.47"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.Close() })
	return &docker{client: c, owner: owner, settle: time.Minute, settlePoll: time.Millisecond, now: time.Now}
}

// TestRunOnceRemovesAHelperWhoseCreationFailed: the engine can create a
// container although the create call reports an error (the caller's
// context ended while the engine worked). runOnce then removes it by the
// name it gave it, so nothing is left behind.
func TestRunOnceRemovesAHelperWhoseCreationFailed(t *testing.T) {
	f := &fakeEngine{status: map[string]int{"POST /containers/create": http.StatusInternalServerError}}
	d := fakeDocker(t, f, "NOOKTEST")
	_, _, err := d.runOnce(context.Background(), client.ContainerCreateOptions{Config: &container.Config{Image: "img"}})
	if err == nil || !strings.Contains(err.Error(), "create helper container") {
		t.Fatalf("runOnce() = %v, want the create error", err)
	}
	calls := f.recorded()
	if len(calls) != 2 || !strings.HasPrefix(calls[0], "POST /containers/create?name=nook-helper-nooktest-") {
		t.Fatalf("calls %v, want a named create, then its removal", calls)
	}
	name := strings.TrimPrefix(calls[0], "POST /containers/create?name=")
	if calls[1] != "DELETE /containers/"+name {
		t.Fatalf("calls %v, want the removal of %s", calls, name)
	}
}

// TestRunOnceFindsAHelperCreatedAfterItsRequestEnded: when the create
// request is cut off (here: the caller's context ended), the engine may
// create the container a moment later, so a first "no such container"
// is not trusted: runOnce keeps looking and removes it once it appears.
func TestRunOnceFindsAHelperCreatedAfterItsRequestEnded(t *testing.T) {
	f := &fakeEngine{deleteMisses: 3}
	d := fakeDocker(t, f, "NOOKTEST")
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, _, err := d.runOnce(ctx, client.ContainerCreateOptions{Config: &container.Config{Image: "img"}})
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("runOnce() = %v, want the cut-off create", err)
	}
	var deletes []string
	for _, c := range f.recorded() {
		if strings.HasPrefix(c, "DELETE /containers/nook-helper-nooktest-") {
			deletes = append(deletes, c)
		}
	}
	if len(deletes) != 4 || len(slices.Compact(slices.Clone(deletes))) != 1 {
		t.Fatalf("removals %v, want the same name tried until it was there (4 times)", deletes)
	}
}

// TestRunOnceGivesUpOnAHelperThatNeverAppears: a cut-off create that the
// engine never carried out is looked for until the settle time passes,
// then counts as nothing to remove.
func TestRunOnceGivesUpOnAHelperThatNeverAppears(t *testing.T) {
	f := &fakeEngine{status: map[string]int{"DELETE /containers/*": http.StatusNotFound}}
	d := fakeDocker(t, f, "NOOKTEST")
	d.settle = 20 * time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, _, err := d.runOnce(ctx, client.ContainerCreateOptions{Config: &container.Config{Image: "img"}})
	if !errors.Is(err, context.Canceled) || strings.Contains(err.Error(), "and remove it") {
		t.Fatalf("runOnce() = %v, want only the cut-off create", err)
	}
	if n := len(f.recorded()); n < 2 {
		t.Fatalf("calls %v, want repeated removals", f.recorded())
	}
}

// TestRunOnceReportsAHelperItCouldNotRemove: when the leftover of a
// failed create cannot be removed either, both are reported, not
// swallowed; a helper that does not exist is not a removal failure.
func TestRunOnceReportsAHelperItCouldNotRemove(t *testing.T) {
	for _, c := range []struct {
		remove int
		want   string
	}{
		{http.StatusInternalServerError, "and remove it"},
		{http.StatusNotFound, ""},
	} {
		f := &fakeEngine{status: map[string]int{"POST /containers/create": http.StatusInternalServerError, "DELETE /containers/*": c.remove}}
		d := fakeDocker(t, f, "NOOKTEST")
		_, _, err := d.runOnce(context.Background(), client.ContainerCreateOptions{Config: &container.Config{Image: "img"}})
		if err == nil {
			t.Fatalf("remove %d: runOnce() succeeded", c.remove)
		}
		if got := strings.Contains(err.Error(), "and remove it"); got != (c.want != "") {
			t.Errorf("remove %d: runOnce() = %v", c.remove, err)
		}
	}
}

// TestHelperSpecMarksTheOwner: every helper is named and labeled with
// its owner, keeping the caller's labels; without an owner none is run.
func TestHelperSpecMarksTheOwner(t *testing.T) {
	d := &docker{owner: "NOOK"}
	in := client.ContainerCreateOptions{Config: &container.Config{Image: "img", Labels: map[string]string{"nook.firewall": "true"}}}
	spec, err := d.helperSpec(in)
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^nook-helper-nook-[0-9a-f]{12}$`).MatchString(spec.Name) {
		t.Errorf("name %q", spec.Name)
	}
	want := map[string]string{"nook.firewall": "true", ManagedLabel: "true", helperLabel: "NOOK"}
	for k, v := range want {
		if spec.Config.Labels[k] != v {
			t.Errorf("label %s = %q, want %q", k, spec.Config.Labels[k], v)
		}
	}
	if len(in.Config.Labels) != 1 {
		t.Errorf("the caller's labels were changed: %v", in.Config.Labels)
	}
	other, err := d.helperSpec(in)
	if err != nil || other.Name == spec.Name {
		t.Errorf("two helpers share the name %q (%v)", spec.Name, err)
	}
	if _, err := (&docker{}).helperSpec(in); err == nil {
		t.Error("a helper without an owner was allowed")
	}
}

// TestRemoveLeftoverHelpersTakesOnlyItsOwn: a sweep removes the agent's
// own helpers that are not running and not brand new, and older firewall
// helpers of its chain; another agent's, running ones, young ones and
// other containers stay.
func TestRemoveLeftoverHelpersTakesOnlyItsOwn(t *testing.T) {
	f := &fakeEngine{
		containers: []container.Summary{
			{ID: "mine-created", State: container.StateCreated, Labels: map[string]string{helperLabel: "NOOK", legacyFirewallLabel: "true"}},
			{ID: "mine-exited", State: container.StateExited, Labels: map[string]string{helperLabel: "NOOK"}},
			{ID: "mine-running", State: container.StateRunning, Labels: map[string]string{helperLabel: "NOOK"}},
			// Created a moment ago: it may be about to start.
			{ID: "mine-young", State: container.StateCreated, Created: time.Now().Unix(), Labels: map[string]string{helperLabel: "NOOK"}},
			{ID: "other-agent", State: container.StateExited, Labels: map[string]string{helperLabel: "NOOKE2E"}},
			{ID: "legacy-mine", State: container.StateCreated, Labels: map[string]string{legacyFirewallLabel: "true"}},
			{ID: "legacy-other", State: container.StateCreated, Labels: map[string]string{legacyFirewallLabel: "true"}},
			{ID: "legacy-no-chain", State: container.StateCreated, Labels: map[string]string{legacyFirewallLabel: "true"}},
			{ID: "app", State: container.StateExited, Labels: map[string]string{ManagedLabel: "true"}},
		},
		env: map[string][]string{
			"legacy-mine":  {"NOOK_MODE=apply", "NOOK_CHAIN=NOOK"},
			"legacy-other": {"NOOK_MODE=apply", "NOOK_CHAIN=NOOKE2E"},
		},
	}
	d := fakeDocker(t, f, "NOOK")
	n, err := d.removeLeftoverHelpers(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var removed []string
	for _, c := range f.recorded() {
		if id, ok := strings.CutPrefix(c, "DELETE /containers/"); ok {
			removed = append(removed, id)
		}
	}
	slices.Sort(removed)
	if want := []string{"legacy-mine", "mine-created", "mine-exited"}; n != 3 || !slices.Equal(removed, want) {
		t.Fatalf("removed %d: %v, want %v", n, removed, want)
	}
}

// TestRemoveLeftoverHelpersReportsFailures: a helper that cannot be
// removed is reported (the rest are still removed).
func TestRemoveLeftoverHelpersReportsFailures(t *testing.T) {
	f := &fakeEngine{
		containers: []container.Summary{
			{ID: "stuck", State: container.StateExited, Labels: map[string]string{helperLabel: "NOOK"}},
			{ID: "fine", State: container.StateExited, Labels: map[string]string{helperLabel: "NOOK"}},
		},
		status: map[string]int{"DELETE /containers/stuck": http.StatusConflict},
	}
	d := fakeDocker(t, f, "NOOK")
	n, err := d.removeLeftoverHelpers(context.Background())
	if n != 1 || err == nil || !strings.Contains(err.Error(), "canned failure") {
		t.Fatalf("removeLeftoverHelpers() = %d, %v; want 1 and the failure", n, err)
	}
}

// TestDatabaseRemovalNeedsContainerAndVolumeGone: removing a replaced
// server deletes its container, then its volume; a failure of either is
// an error (so the control plane retries instead of recording it), and
// either being gone already is not.
func TestDatabaseRemovalNeedsContainerAndVolumeGone(t *testing.T) {
	const id = "01a2782d-21a7-72da-81bd-6650be95367b"
	for _, c := range []struct {
		name    string
		status  map[string]int
		wantErr string
	}{
		{"both removed", nil, ""},
		{"already gone", map[string]int{"DELETE /containers/" + dbName(id): http.StatusNotFound, "DELETE /volumes/" + dbName(id): http.StatusNotFound}, ""},
		{"container stuck", map[string]int{"DELETE /containers/" + dbName(id): http.StatusInternalServerError}, "remove the database container"},
		{"volume stuck", map[string]int{"DELETE /volumes/" + dbName(id): http.StatusConflict}, "remove the database volume"},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := &fakeEngine{status: c.status}
			db := &databases{docker: fakeDocker(t, f, "NOOK"), logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
			err := db.removeServer(context.Background(), id)
			if c.wantErr == "" && err != nil || c.wantErr != "" && (err == nil || !strings.Contains(err.Error(), c.wantErr)) {
				t.Fatalf("removeServer() = %v, want %q", err, c.wantErr)
			}
			calls := f.recorded()
			if c.wantErr != "remove the database container" && !slices.Contains(calls, "DELETE /volumes/"+dbName(id)) {
				t.Errorf("calls %v: the volume was not removed", calls)
			}
		})
	}
}

// TestUnstartedDatabaseContainerIsRemoved: a server container that could
// not be created or started is removed by name (its volume stays for the
// volume rules), and the cause is kept.
func TestUnstartedDatabaseContainerIsRemoved(t *testing.T) {
	const id = "01a26abe-4e2f-7cfb-b6d0-49c79e08908a"
	f := &fakeEngine{}
	db := &databases{docker: fakeDocker(t, f, "NOOK"), logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	cause := errors.New("start the database container: boom")
	if err := db.removeUnstarted(context.Background(), id, cause); !errors.Is(err, cause) {
		t.Fatalf("removeUnstarted() = %v, want the cause", err)
	}
	if calls := f.recorded(); !slices.Equal(calls, []string{"DELETE /containers/" + dbName(id)}) {
		t.Fatalf("calls %v, want only the container's removal", calls)
	}
}

// TestStopDatabaseWithRemoveAnswersWhenDone: removing a replaced server
// is done before the command is answered, so a failure reaches the
// control plane (which then keeps the server to retry) instead of being
// recorded as a removal.
func TestStopDatabaseWithRemoveAnswersWhenDone(t *testing.T) {
	const id = "01a2782d-21a7-72da-81bd-6650be95367b"
	for _, c := range []struct {
		name   string
		status map[string]int
		ok     bool
	}{
		{"removed", nil, true},
		{"volume stuck", map[string]int{"DELETE /volumes/" + dbName(id): http.StatusConflict}, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := &fakeEngine{status: c.status}
			db := &databases{
				docker: fakeDocker(t, f, "NOOK"), outbox: newOutbox(), logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
				ctx: context.Background(), busy: map[string]string{}, stopping: map[string]bool{},
			}
			err := db.stop(&agentv1.StopDatabaseCommand{ServerId: id, Remove: true})
			if (err == nil) != c.ok {
				t.Fatalf("stop() = %v, want ok %v", err, c.ok)
			}
			if !slices.Contains(f.recorded(), "DELETE /volumes/"+dbName(id)) {
				t.Fatalf("calls %v: the removal had not happened when stop returned", f.recorded())
			}
			if _, free := db.claim(id, "next"); !free {
				t.Error("the server stayed claimed after the removal")
			}
			reported := db.outbox.take()
			if c.ok && (len(reported) != 1 || reported[0].GetDatabaseStatus().GetState() != agentv1.DatabaseState_DATABASE_STATE_STOPPED) {
				t.Errorf("reported %v, want the server stopped", reported)
			}
			if !c.ok && len(reported) != 0 {
				t.Errorf("reported %v for a failed removal", reported)
			}
		})
	}
}
