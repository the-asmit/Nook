//go:build integration

package server

import (
	"net/http"
	"testing"
	"time"
)

type appListItem struct {
	Slug             string `json:"slug"`
	Health           string `json:"health"`
	LiveDeployment   *int32 `json:"live_deployment"`
	LatestDeployment *struct {
		Number    int32     `json:"number"`
		Status    string    `json:"status"`
		CreatedAt time.Time `json:"created_at"`
		CreatedBy *string   `json:"created_by"`
	} `json:"latest_deployment"`
}

func (r *runtimeEnv) listedApp(slug string) appListItem {
	r.t.Helper()
	var page struct {
		Items []appListItem `json:"items"`
	}
	res := r.as(r.alice, http.MethodGet, appsURL(r.ws), nil)
	expectStatus(r.t, res, http.StatusOK, "list apps")
	res.json(r.t, &page)
	for _, a := range page.Items {
		if a.Slug == slug {
			return a
		}
	}
	r.t.Fatalf("%s is not in the apps list", slug)
	return appListItem{}
}

// TestAppsListShowsHealthAndNewestDeployment: the apps list (one query for
// the page) carries each app's health, live deployment and newest
// deployment with who started it, as the dashboard shows them; deployments
// carry their author too.
func TestAppsListShowsHealthAndNewestDeployment(t *testing.T) {
	r := startRuntimeEnv(t, nil)
	r.newRuntimeApp(r.alice, r.ws, "web", nil)
	r.newRuntimeApp(r.alice, r.ws, "idle", nil)

	if a := r.listedApp("idle"); a.Health != "not_deployed" || a.LiveDeployment != nil || a.LatestDeployment != nil {
		t.Fatalf("a never deployed app: %+v", a)
	}

	n1 := r.release(r.ws, "web")
	r.waitLive(r.alice, r.ws, "web", n1)
	a := r.listedApp("web")
	if a.Health != "running" || a.LiveDeployment == nil || *a.LiveDeployment != n1 ||
		a.LatestDeployment == nil || a.LatestDeployment.Number != n1 || a.LatestDeployment.Status != "live" {
		t.Fatalf("after the first release: %+v", a)
	}
	// The fixture deployment was recorded without an author.
	if a.LatestDeployment.CreatedBy != nil {
		t.Fatalf("author of a deployment nobody started: %q", *a.LatestDeployment.CreatedBy)
	}

	// An environment change is a deployment alice started.
	expectStatus(t, r.as(r.alice, http.MethodPut, appURL(r.ws, "web")+"/env", map[string]any{"vars": map[string]string{"A": "1"}}),
		http.StatusOK, "set env")
	a = r.listedApp("web")
	n2 := n1 + 1
	if a.LatestDeployment == nil || a.LatestDeployment.Number != n2 || a.LatestDeployment.CreatedBy == nil ||
		*a.LatestDeployment.CreatedBy != r.alice.email {
		t.Fatalf("after the environment change: %+v", a.LatestDeployment)
	}
	r.waitLive(r.alice, r.ws, "web", n2)
	var detail struct {
		CreatedBy *string `json:"created_by"`
	}
	r.as(r.alice, http.MethodGet, appURL(r.ws, "web")+"/deployments/"+itoa(n2), nil).json(t, &detail)
	if detail.CreatedBy == nil || *detail.CreatedBy != r.alice.email {
		t.Fatalf("deployment #%d author: %v", n2, detail.CreatedBy)
	}
	var list struct {
		Items []struct {
			Number    int32   `json:"number"`
			CreatedBy *string `json:"created_by"`
		} `json:"items"`
	}
	r.as(r.alice, http.MethodGet, appURL(r.ws, "web")+"/deployments", nil).json(t, &list)
	if len(list.Items) != 2 || list.Items[0].Number != n2 || list.Items[0].CreatedBy == nil || list.Items[1].CreatedBy != nil {
		t.Fatalf("deployments list: %+v", list.Items)
	}

	expectStatus(t, r.as(r.alice, http.MethodPost, appURL(r.ws, "web")+"/stop", nil), http.StatusOK, "stop")
	if a := r.listedApp("web"); a.Health != "stopped" || a.LiveDeployment == nil {
		t.Fatalf("a stopped app: %+v", a)
	}
}
