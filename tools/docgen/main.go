// Command docgen writes the website's generated references
// (frontend/website/src/generated/config.json and cli.json) from the code:
// the binaries' Config structs and the nook and nook-agent command trees.
// With -check it writes nothing and fails when the committed files differ,
// so the references cannot drift (`make website-ref-check`, run in CI).
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/the-asmit/nook/internal/agent"
	"github.com/the-asmit/nook/internal/agentcli"
	"github.com/the-asmit/nook/internal/cli"
	"github.com/the-asmit/nook/internal/docgen"
	"github.com/the-asmit/nook/internal/gateway"
	"github.com/the-asmit/nook/internal/server"
)

func main() {
	if err := run(os.Args[1:], os.Stdout); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "docgen: %v\n", err)
		os.Exit(1)
	}
}

func run(args []string, stdout io.Writer) error {
	flags := flag.NewFlagSet("docgen", flag.ContinueOnError)
	root := flags.String("root", ".", "repository root")
	out := flags.String("out", "frontend/website/src/generated", "output directory, relative to the root")
	check := flags.Bool("check", false, "fail when the committed files are stale instead of writing them")
	if err := flags.Parse(args); err != nil {
		return fmt.Errorf("parse flags: %w", err)
	}
	files, err := generate(*root)
	if err != nil {
		return err
	}
	dir := filepath.Join(*root, *out)
	var stale []string
	for _, name := range []string{"config.json", "cli.json"} {
		path := filepath.Join(dir, name)
		if *check {
			current, err := os.ReadFile(path) //nolint:gosec // A path in this repository.
			if err != nil && !errors.Is(err, os.ErrNotExist) {
				return fmt.Errorf("read %s: %w", path, err)
			}
			if !bytes.Equal(current, files[name]) {
				stale = append(stale, path)
			}
			continue
		}
		if err := os.MkdirAll(dir, 0o750); err != nil {
			return fmt.Errorf("create %s: %w", dir, err)
		}
		if err := os.WriteFile(path, files[name], 0o600); err != nil {
			return fmt.Errorf("write %s: %w", path, err)
		}
		_, _ = fmt.Fprintf(stdout, "wrote %s\n", path)
	}
	if len(stale) > 0 {
		return fmt.Errorf("stale references (run make website-ref): %v", stale)
	}
	return nil
}

// generate builds both references as indented JSON.
func generate(root string) (map[string][]byte, error) {
	cfg, err := docgen.Configuration(root, []docgen.Binary{
		{Name: "nook-server", Summary: "The control plane: API, dashboard, scheduler and failover.", Config: &server.Config{}},
		{Name: "nook-gateway", Summary: "The public entry point: TLS, visitor sign-in and the proxy to apps.", Config: &gateway.Config{}},
		{Name: "nook-agent", Summary: "The worker agent on every node: builds and runs app containers.", Config: &agent.Config{}},
	})
	if err != nil {
		return nil, fmt.Errorf("configuration reference: %w", err)
	}
	none := func(string) string { return "" }
	ref := docgen.CLIReference{Programs: []docgen.Program{
		docgen.CLI(cli.Command(&cli.App{Stdout: io.Discard, Stderr: io.Discard, Getenv: none})),
		docgen.CLI(agentcli.Command(map[string]string{}, io.Discard)),
	}}
	out := map[string][]byte{}
	for name, v := range map[string]any{"config.json": cfg, "cli.json": ref} {
		b, err := json.MarshalIndent(v, "", "  ")
		if err != nil {
			return nil, fmt.Errorf("encode %s: %w", name, err)
		}
		out[name] = append(b, '\n')
	}
	return out, nil
}
