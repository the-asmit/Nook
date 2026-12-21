package main

import (
	"bytes"
	"path/filepath"
	"strings"
	"testing"
)

func TestJoinTokenNeedsTheServersConfiguration(t *testing.T) {
	var stdout, stderr bytes.Buffer
	if code := run([]string{"join-token"}, map[string]string{}, &stdout, &stderr); code != 2 || !strings.Contains(stderr.String(), "NOOK_POSTGRES_URL") {
		t.Fatalf("without a database: exit %d: %s", code, stderr.String())
	}
	stderr.Reset()
	// Without a CA it must not make one of its own: the running server's
	// would then differ.
	ca := filepath.Join(t.TempDir(), "ca.pem")
	environ := map[string]string{"NOOK_POSTGRES_URL": "postgres://nook@127.0.0.1:1/nook?sslmode=disable", "NOOK_PKI_CA_PATH": ca}
	if code := run([]string{"join-token"}, environ, &stdout, &stderr); code != 1 || !strings.Contains(stderr.String(), "start nook-server once first") {
		t.Fatalf("without a CA: exit %d: %s", code, stderr.String())
	}
	if m, _ := filepath.Glob(ca); m != nil {
		t.Fatal("join-token created a CA")
	}
	if stdout.Len() != 0 {
		t.Fatalf("printed %q", stdout.String())
	}
}
