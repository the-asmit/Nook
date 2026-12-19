package docgen

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/spf13/cobra"

	"github.com/the-asmit/nook/internal/agent"
	"github.com/the-asmit/nook/internal/gateway"
	"github.com/the-asmit/nook/internal/server"
)

const repoRoot = "../.."

func TestConfigurationCoversEveryBinary(t *testing.T) {
	ref, err := Configuration(repoRoot, []Binary{
		{Name: "nook-server", Config: &server.Config{}},
		{Name: "nook-gateway", Config: &gateway.Config{}},
		{Name: "nook-agent", Config: &agent.Config{}},
	})
	if err != nil {
		t.Fatal(err)
	}
	vars := map[string]map[string]Variable{}
	for _, b := range ref.Binaries {
		vars[b.Name] = map[string]Variable{}
		for _, g := range b.Groups {
			if g.Name == "" || len(g.Variables) == 0 {
				t.Errorf("%s: empty group %+v", b.Name, g)
			}
			for _, v := range g.Variables {
				if _, dup := vars[b.Name][v.Name]; dup {
					t.Errorf("%s: %s listed twice", b.Name, v.Name)
				}
				if v.Description == "" || v.Type == "" {
					t.Errorf("%s: %s lacks a description or type", b.Name, v.Name)
				}
				vars[b.Name][v.Name] = v
			}
		}
	}
	env := vars["nook-server"]["NOOK_ENV"]
	if !env.Required || env.Type != "string" {
		t.Errorf("NOOK_ENV = %+v, want a required string", env)
	}
	if v := vars["nook-server"]["NOOK_POSTGRES_URL"]; !v.Secret || v.Type != "secret" {
		t.Errorf("NOOK_POSTGRES_URL = %+v, want a secret", v)
	}
	if v := vars["nook-agent"]["NOOK_AGENT_STATE_DIR"]; v.Default != "/var/lib/nook-agent" {
		t.Errorf("NOOK_AGENT_STATE_DIR default = %q", v.Default)
	}
	if v := vars["nook-server"]["NOOK_AUTH_METHODS"]; v.Type != "list" || v.Default != "oidc" {
		t.Errorf("NOOK_AUTH_METHODS = %+v, want a list defaulting to oidc", v)
	}
	if v := vars["nook-agent"]["NOOK_AGENT_RECONNECT_MIN"]; v.Type != "duration" || !strings.Contains(v.Description, "NOOK_AGENT_RECONNECT_MAX") {
		t.Errorf("NOOK_AGENT_RECONNECT_MIN = %+v, want a duration naming its sibling variable", v)
	}
}

func TestConfigurationRefusesUndocumentedVariables(t *testing.T) {
	root := t.TempDir()
	// The repository's packages, but an .env.example without comments.
	if err := os.WriteFile(filepath.Join(root, ".env.example"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(must(filepath.Abs(repoRoot)), "internal"), filepath.Join(root, "internal")); err != nil {
		t.Fatal(err)
	}
	_, err := Configuration(root, []Binary{{Name: "x", Config: &undocumented{}}})
	if err == nil || !strings.Contains(err.Error(), "NOOK_DOCGEN_UNDOCUMENTED") {
		t.Fatalf("err = %v, want the undocumented variable named", err)
	}
}

// undocumented has a variable with no comment anywhere.
type undocumented struct {
	X string `env:"NOOK_DOCGEN_UNDOCUMENTED"`
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

func TestClean(t *testing.T) {
	siblings := map[string]string{"CrashWindow": "NOOK_AGENT_CRASH_WINDOW", "URL": "NOOK_X_URL"}
	for _, c := range []struct{ field, in, want string }{
		{"PublicURL", "PublicURL is the address people use.\nCookies derive from it.", "The address people use. Cookies derive from it."},
		{"CrashLimit", "CrashLimit crashes within CrashWindow stop restarts.", "Crashes within NOOK_AGENT_CRASH_WINDOW stop restarts."},
		{"AllowPlaintext", "AllowPlaintext permits it (see validateTLS).", "Permits it."},
		{"Callback", "The callback URL is fixed.", "The callback URL is fixed."},
	} {
		if got := clean(c.in, c.field, siblings); got != c.want {
			t.Errorf("clean(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestGroupNames(t *testing.T) {
	for in, want := range map[string]string{"AppDB": "App databases", "HTTP": "HTTP", "Scheduler": "Scheduler", "RateLimits": "Rate Limits"} {
		if got := groupName(in); got != want {
			t.Errorf("groupName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestEnvExampleComments(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".env.example")
	body := `# ----------
# nook-server
# ----------

# Required. The URL people open.
NOOK_PUBLIC_URL=http://localhost
# --- GitHub ---
# The app's client. Default: none.
# NOOK_GITHUB_CLIENT_ID=
# NOOK_GITHUB_CLIENT_SECRET=

NOOK_LONELY=1
`
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := envExampleComments(path)
	if err != nil {
		t.Fatal(err)
	}
	for k, want := range map[string]string{
		"NOOK_PUBLIC_URL":           "The URL people open.",
		"NOOK_GITHUB_CLIENT_ID":     "The app's client.",
		"NOOK_GITHUB_CLIENT_SECRET": "The app's client.",
		"NOOK_LONELY":               "",
	} {
		if got[k] != want {
			t.Errorf("%s = %q, want %q", k, got[k], want)
		}
	}
}

func TestCLI(t *testing.T) {
	root := &cobra.Command{Use: "tool", Short: "A tool"}
	root.PersistentFlags().StringP("output", "o", "text", "output format")
	apps := &cobra.Command{Use: "apps", Short: "Manage apps"}
	info := &cobra.Command{Use: "info <app>", Short: "Show an app", Long: "Shows one app.\nWrapped line.\n\nSecond paragraph.", RunE: func(*cobra.Command, []string) error { return nil }}
	info.Flags().Bool("watch", false, "keep watching")
	info.Flags().Int("lines", 20, "lines to show")
	hidden := &cobra.Command{Use: "secret", Hidden: true, RunE: func(*cobra.Command, []string) error { return nil }}
	apps.AddCommand(info, hidden)
	root.AddCommand(apps)

	p := CLI(root)
	if p.Name != "tool" || len(p.GlobalFlags) != 1 || p.GlobalFlags[0].Shorthand != "o" || p.GlobalFlags[0].Default != "text" {
		t.Fatalf("program = %+v", p)
	}
	var paths []string
	for _, c := range p.Commands {
		paths = append(paths, c.Path)
	}
	if strings.Join(paths, ",") != "tool,tool apps,tool apps info" {
		t.Fatalf("paths = %v (hidden commands must be left out)", paths)
	}
	got := p.Commands[2]
	if got.Usage != "tool apps info <app>" || got.Description != "Shows one app. Wrapped line.\n\nSecond paragraph." {
		t.Errorf("info = %+v", got)
	}
	if len(got.Flags) != 2 || got.Flags[0].Name != "lines" || got.Flags[0].Default != "20" || got.Flags[1].Default != "" {
		t.Errorf("flags = %+v (sorted, false booleans without a default, no inherited flags)", got.Flags)
	}
	if strings.Join(p.Commands[1].Subcommands, ",") != "tool apps info" {
		t.Errorf("subcommands = %v", p.Commands[1].Subcommands)
	}
}
