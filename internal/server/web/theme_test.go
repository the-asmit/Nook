package web

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func themeRequest(t *testing.T, h *Handlers, query, referer string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequestWithContext(context.Background(), http.MethodGet, "http://nook.test/theme?"+query, http.NoBody)
	if referer != "" {
		c.Request.Header.Set("Referer", referer)
	}
	h.setTheme(c)
	return rec
}

func TestThemeLinkRemembersTheThemeAndGoesBack(t *testing.T) {
	h := newHandlers(t)
	rec := themeRequest(t, h, "to=dark", "http://nook.test/signin?return_to=%2Fw%2Facme")
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != "/signin?return_to=%2Fw%2Facme" {
		t.Fatalf("status %d, location %q", rec.Code, rec.Header().Get("Location"))
	}
	cookie := rec.Header().Get("Set-Cookie")
	if !strings.Contains(cookie, ThemeCookie+"=dark") || strings.Contains(cookie, "HttpOnly") || !strings.Contains(cookie, "SameSite=Lax") {
		t.Fatalf("cookie %q", cookie)
	}
	// Another site's page is never a destination.
	if loc := themeRequest(t, h, "to=light", "https://evil.test/x").Header().Get("Location"); loc != "/" {
		t.Fatalf("foreign referer went to %q", loc)
	}
	// "system" forgets the choice.
	if cookie := themeRequest(t, h, "to=system", "").Header().Get("Set-Cookie"); !strings.Contains(cookie, "Max-Age=0") {
		t.Fatalf("system kept the cookie: %q", cookie)
	}
	if rec := themeRequest(t, h, "to=purple", ""); rec.Code != http.StatusBadRequest {
		t.Fatalf("unknown theme: %d", rec.Code)
	}
}

func TestPagesFollowTheRememberedTheme(t *testing.T) {
	h := newHandlers(t)
	page := func(cookie string) string {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/", http.NoBody)
		if cookie != "" {
			c.Request.AddCookie(&http.Cookie{Name: ThemeCookie, Value: cookie})
		}
		h.render(c, http.StatusOK, "signin", signinPage{pageData: pageData{Title: "Sign in"}, ReturnTo: "/", Password: true})
		return rec.Body.String()
	}
	if !strings.Contains(page("dark"), `<html lang="en" data-theme="dark">`) {
		t.Fatal("the dark theme is not applied")
	}
	for _, v := range []string{"", "system", `"><script>`} {
		if strings.Contains(page(v), "data-theme") {
			t.Fatalf("cookie %q set a theme", v)
		}
	}
}
