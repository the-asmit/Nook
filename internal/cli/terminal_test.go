package cli

import "testing"

func TestTerminalSafe(t *testing.T) {
	for in, want := range map[string]string{
		"plain line":              "plain line",
		"tabs\tand\nnewlines":     "tabs\tand\nnewlines",
		"\x1b]0;owned\x07title":   "]0;ownedtitle",
		"\x1b[2J\x1b[Hcleared":    "[2J[Hcleared",
		"\u009b31mred":            "31mred",
		"progress\rover":          "progressover",
		"bell\x07 and delete\x7f": "bell and delete",
		"unicode stays: café ✓":   "unicode stays: café ✓",
	} {
		if got := terminalSafe(in); got != want {
			t.Errorf("terminalSafe(%q) = %q, want %q", in, got, want)
		}
	}
}
