package agentcli

import (
	"bytes"
	"context"
	"strings"
	"testing"
)

func TestCommandTree(t *testing.T) {
	var names []string
	for _, c := range Command(map[string]string{}, &bytes.Buffer{}).Commands() {
		names = append(names, c.Name())
	}
	if got := strings.Join(names, ","); got != "firewall,join,run,version" {
		t.Fatalf("commands = %s", got)
	}
}

func TestJoinWithoutFlagsIsAUsageError(t *testing.T) {
	var stdout, stderr bytes.Buffer
	if code := Run(context.Background(), []string{"join"}, map[string]string{}, &stdout, &stderr); code != 2 {
		t.Fatalf("exit code = %d, want 2 (stderr %q)", code, stderr.String())
	}
	if !strings.Contains(stderr.String(), "--ca-hash") {
		t.Errorf("stderr = %q, want the missing flags named", stderr.String())
	}
}

func TestStateDirDefaultFollowsTheEnvironment(t *testing.T) {
	join, _, err := Command(map[string]string{"NOOK_AGENT_STATE_DIR": "/srv/agent"}, &bytes.Buffer{}).Find([]string{"join"})
	if err != nil {
		t.Fatal(err)
	}
	if got := join.Flags().Lookup("state-dir").DefValue; got != "/srv/agent" {
		t.Errorf("state-dir default = %q", got)
	}
}

func TestVersion(t *testing.T) {
	var stdout bytes.Buffer
	if code := Run(context.Background(), []string{"--version"}, map[string]string{}, &stdout, &bytes.Buffer{}); code != 0 {
		t.Fatalf("exit code = %d", code)
	}
	if !strings.HasPrefix(stdout.String(), "nook-agent ") {
		t.Errorf("stdout = %q", stdout.String())
	}
}
