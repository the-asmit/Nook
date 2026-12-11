//go:build integration

package server

import (
	"net/http"
	"slices"
	"testing"
)

// TestAppsAreListedInNaturalOrder proves app-2 comes before app-10, also
// across pages.
func TestAppsAreListedInNaturalOrder(t *testing.T) {
	e := startEnv(t)
	alice := e.newUser("alice@nook.test")
	for _, slug := range []string{"app-10", "beta", "app-2", "app-1", "alpha", "app-9", "app-100"} {
		expectStatus(t, e.as(alice, http.MethodPost, appsURL(alice.personal), map[string]any{"slug": slug}), 201, "create "+slug)
	}
	var got []string
	cursor := ""
	for range 10 {
		var page struct {
			Items []struct {
				Slug string `json:"slug"`
			} `json:"items"`
			NextCursor *string `json:"next_cursor"`
		}
		path := appsURL(alice.personal) + "?limit=3"
		if cursor != "" {
			path += "&cursor=" + cursor
		}
		res := e.as(alice, http.MethodGet, path, nil)
		expectStatus(t, res, http.StatusOK, "list")
		res.json(t, &page)
		for _, it := range page.Items {
			got = append(got, it.Slug)
		}
		if page.NextCursor == nil {
			break
		}
		cursor = *page.NextCursor
	}
	want := []string{"alpha", "app-1", "app-2", "app-9", "app-10", "app-100", "beta"}
	if !slices.Equal(got, want) {
		t.Fatalf("apps listed as %v, want %v", got, want)
	}
}
