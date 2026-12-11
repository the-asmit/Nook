package rollout

import "testing"

func TestRunsAsRoot(t *testing.T) {
	for user, want := range map[string]bool{
		"": true, "root": true, "0": true, "0:0": true, "root:root": true, "0:1000": true, "000": true,
		"65532": false, "65532:65532": false, "node": false, "app:app": false, "1000:0": false, "rooted": false,
	} {
		if got := RunsAsRoot(user); got != want {
			t.Errorf("RunsAsRoot(%q) = %v, want %v", user, got, want)
		}
	}
}
