package web

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/store"
)

func TestMain(m *testing.M) {
	gin.SetMode(gin.TestMode)
	os.Exit(m.Run())
}

func newHandlers(t *testing.T) *Handlers {
	t.Helper()
	h, err := New(&Deps{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func render(t *testing.T, h *Handlers, page string, data any) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/", http.NoBody)
	h.render(c, http.StatusOK, page, data)
	return rec
}

func TestEveryPageRendersWithCSP(t *testing.T) {
	h := newHandlers(t)
	user := &store.User{Email: "a@nook.test", Name: "A"}
	pages := map[string]any{
		"signin": signinPage{pageData: pageData{Title: "Sign in"}, ReturnTo: "/", Password: true, Error: "e", Notice: "n",
			Providers: []providerButton{{Method: "google", Label: "Google", URL: "/auth/login/google?return_to=%2F"}}},
		"signup":             signupPage{pageData: pageData{Title: "Create an account"}, Email: "a@nook.test", Error: "e"},
		"sent":               sentPage{pageData: pageData{Title: "Check your email"}, Email: "a@nook.test", Message: "m"},
		"verify":             tokenPage{pageData: pageData{Title: "Choose your password"}, Token: "t", Email: "a@nook.test", Error: "e", MinLength: 12},
		"forgot":             sentPage{pageData: pageData{Title: "Reset"}, Email: "a@nook.test", Message: "m"},
		"reset":              tokenPage{pageData: pageData{Title: "New password"}, Token: "t", Email: "a@nook.test", Error: "e"},
		"link_invalid":       linkPage{pageData: pageData{Title: "Link"}, Again: "/signup", AgainLabel: "Sign up again"},
		"two_factor":         codePage{pageData: pageData{Title: "Two-factor"}, Error: "e"},
		"visitor_signin":     visitorSignin{pageData: pageData{Title: "Sign in"}, Next: "/start", Password: true, Error: "e", Providers: []providerButton{{Label: "GitHub", URL: "/login/github"}}},
		"visitor_two_factor": codePage{pageData: pageData{Title: "Two-factor"}},
		"message":            messagePage{pageData: pageData{Title: "Hi"}, Heading: "Hi", Message: "there"},
		"device":             devicePage{pageData: pageData{Title: "Device", User: user, CSRFToken: "tok"}},
		"device_confirm":     deviceConfirmPage{pageData: pageData{Title: "Approve", User: user, CSRFToken: "tok"}, UserCode: "BCDF-GHJK", ClientName: "cli"},
		"visitor":            visitorPage{pageData: pageData{Title: "No access"}, Heading: "No access", Message: "m", Email: "a@nook.test", SignOut: true},
	}
	if len(pages) != len(h.pages) {
		t.Fatalf("test covers %d pages, templates define %d", len(pages), len(h.pages))
	}
	for name, data := range pages {
		rec := render(t, h, name, data)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "</html>") {
			t.Errorf("%s: status %d", name, rec.Code)
		}
		if csp := rec.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "default-src 'none'") || strings.Contains(csp, "script-src") {
			t.Errorf("%s: CSP = %q", name, csp)
		}
	}
}

func TestVisitorPageEscapesValues(t *testing.T) {
	h := newHandlers(t)
	evil := `<script>alert(1)</script>`
	rec := render(t, h, "visitor", visitorPage{pageData: pageData{Title: evil}, Heading: evil, Message: evil, Email: evil, SignOut: true})
	if body := rec.Body.String(); strings.Contains(body, "<script>") || !strings.Contains(body, "&lt;script&gt;") {
		t.Fatalf("unescaped markup in the visitor page:\n%s", body)
	}
}

func TestUntrustedValuesAreEscaped(t *testing.T) {
	h := newHandlers(t)
	evil := `<script>alert(1)</script>"><img src=x onerror=alert(1)>`
	rec := render(t, h, "device_confirm", deviceConfirmPage{
		pageData:   pageData{Title: "Approve", User: &store.User{Email: evil}, CSRFToken: "tok"},
		UserCode:   "BCDF-GHJK",
		ClientName: evil,
	})
	body := rec.Body.String()
	if strings.Contains(body, "<script>") || strings.Contains(body, "<img") {
		t.Fatalf("unescaped markup in page:\n%s", body)
	}
	if !strings.Contains(body, "&lt;script&gt;") {
		t.Fatal("expected the escaped client name")
	}

	rec = render(t, h, "signin", signinPage{pageData: pageData{Title: "x"}, Password: true, ReturnTo: `/a"b&c=<d>`, Email: evil, Error: evil})
	if body := rec.Body.String(); strings.Contains(body, `"b&c=<d>`) || strings.Contains(body, "<script>") || strings.Contains(body, "<img") {
		t.Fatal("unescaped values on the sign-in page")
	}
}

func TestUnknownPageIsInternalError(t *testing.T) {
	if rec := render(t, newHandlers(t), "nope", nil); rec.Code != http.StatusInternalServerError {
		t.Fatalf("status %d", rec.Code)
	}
}

func TestPagesLinkTheDashboardStylesheet(t *testing.T) {
	h, err := New(&Deps{Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), Stylesheet: "/static/index-abc.css"})
	if err != nil {
		t.Fatal(err)
	}
	if body := render(t, h, "signin", signinPage{pageData: pageData{Title: "Sign in"}}).Body.String(); !strings.Contains(body, `<link rel="stylesheet" href="/static/index-abc.css">`) {
		t.Fatalf("no stylesheet link: %.400s", body)
	}
	// Without the dashboard the pages work unstyled.
	if body := render(t, newHandlers(t), "signin", signinPage{pageData: pageData{Title: "Sign in"}}).Body.String(); strings.Contains(body, "stylesheet") {
		t.Fatal("a stylesheet link without a stylesheet")
	}
}
