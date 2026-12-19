package audit

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The dashboard's audit log page names every action in words
// (frontend/dashboard/src/lib/audit.ts). A new action must be added there,
// and the list must not name actions the server never records.
func TestDashboardKnowsEveryAction(t *testing.T) {
	file, err := parser.ParseFile(token.NewFileSet(), "audit.go", nil, 0)
	if err != nil {
		t.Fatal(err)
	}
	var actions []string
	ast.Inspect(file, func(n ast.Node) bool {
		spec, ok := n.(*ast.ValueSpec)
		if !ok {
			return true
		}
		for i, name := range spec.Names {
			if !strings.HasPrefix(name.Name, "Action") || i >= len(spec.Values) {
				continue
			}
			if lit, ok := spec.Values[i].(*ast.BasicLit); ok && lit.Kind == token.STRING {
				v, unquoteErr := strconv.Unquote(lit.Value)
				if unquoteErr != nil {
					t.Fatal(unquoteErr)
				}
				actions = append(actions, v)
			}
		}
		return true
	})
	if len(actions) < 60 {
		t.Fatalf("found only %d actions in audit.go", len(actions))
	}

	src, err := os.ReadFile("../../frontend/dashboard/src/lib/audit.ts")
	if err != nil {
		t.Fatal(err)
	}
	var listed []string
	for _, m := range regexp.MustCompile(`"([a-z_]+\.[a-z_]+)":`).FindAllStringSubmatch(string(src), -1) {
		listed = append(listed, m[1])
	}
	for _, a := range actions {
		if !slices.Contains(listed, a) {
			t.Errorf("action %q is missing from frontend/dashboard/src/lib/audit.ts", a)
		}
	}
	for _, a := range listed {
		if !slices.Contains(actions, a) {
			t.Errorf("frontend/dashboard/src/lib/audit.ts names %q, which the server never records", a)
		}
	}
}
