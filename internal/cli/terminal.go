package cli

import (
	"strings"
	"unicode"
)

// terminalSafe removes control characters from text that untrusted code
// produced (app and build output), keeping newlines and tabs. Terminal
// escape sequences start with one (ESC, or the C1 CSI), so a log line
// cannot move the cursor, set the window title or rewrite what is on the
// screen; a carriage return cannot overwrite a line.
func terminalSafe(s string) string {
	return strings.Map(func(r rune) rune {
		if r != '\n' && r != '\t' && unicode.IsControl(r) {
			return -1
		}
		return r
	}, s)
}
