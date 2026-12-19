// Package docgen builds the website's generated references from the code
// itself: the configuration reference from each binary's Config struct
// (env tags, defaults, doc comments) and the CLI reference from the Cobra
// command trees. tools/docgen writes them as JSON for the website, and
// `make website-ref-check` fails when the committed files are stale.
package docgen

import (
	"bufio"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/the-asmit/nook/internal/platform/config"
)

// module is the Go module path; package paths under it map to directories
// below the repository root.
const module = "github.com/the-asmit/nook/"

// Binary names one program and its configuration struct (a pointer to a
// zero value, e.g. &server.Config{}).
type Binary struct {
	Name    string
	Summary string
	Config  any
}

// ConfigReference is every binary's environment variables.
type ConfigReference struct {
	Binaries []BinaryConfig `json:"binaries"`
}

// BinaryConfig is one binary's variables, in groups.
type BinaryConfig struct {
	Name    string  `json:"name"`
	Summary string  `json:"summary"`
	Groups  []Group `json:"groups"`
}

// Group is the variables of one configuration section (Postgres, Redis, ...).
type Group struct {
	Name        string     `json:"name"`
	Description string     `json:"description,omitempty"`
	Variables   []Variable `json:"variables"`
}

// Variable is one environment variable.
type Variable struct {
	Name        string `json:"name"`
	Type        string `json:"type"`
	Default     string `json:"default,omitempty"`
	Required    bool   `json:"required,omitempty"`
	Secret      bool   `json:"secret,omitempty"`
	Description string `json:"description"`
}

// Configuration reads every binary's Config struct and the doc comments
// of its fields from the source under root. A variable without a doc
// comment takes its comment in root/.env.example; a variable with neither
// is an error, so the reference never has a blank entry.
func Configuration(root string, binaries []Binary) (ConfigReference, error) {
	examples, err := envExampleComments(filepath.Join(root, ".env.example"))
	if err != nil {
		return ConfigReference{}, err
	}
	w := &walker{root: root, docs: map[string]map[string]map[string]string{}, examples: examples}
	var ref ConfigReference
	for _, b := range binaries {
		t := reflect.TypeOf(b.Config)
		if t == nil || t.Kind() != reflect.Pointer || t.Elem().Kind() != reflect.Struct {
			return ConfigReference{}, fmt.Errorf("%s: Config must be a pointer to a struct", b.Name)
		}
		bc := BinaryConfig{Name: b.Name, Summary: b.Summary}
		general := Group{Name: "General"}
		t = t.Elem()
		for i := range t.NumField() {
			f := t.Field(i)
			if !f.IsExported() {
				continue
			}
			if _, ok := f.Tag.Lookup("env"); ok {
				v, err := w.variable(t, &f)
				if err != nil {
					return ConfigReference{}, err
				}
				general.Variables = append(general.Variables, v)
				continue
			}
			if f.Type.Kind() != reflect.Struct {
				continue
			}
			g := Group{Name: groupName(f.Name)}
			doc, err := w.fieldDoc(t, f.Name)
			if err != nil {
				return ConfigReference{}, err
			}
			g.Description = clean(doc, f.Name, nil)
			if err := w.collect(f.Type, &g.Variables); err != nil {
				return ConfigReference{}, err
			}
			if len(g.Variables) > 0 {
				bc.Groups = append(bc.Groups, g)
			}
		}
		if len(general.Variables) > 0 {
			bc.Groups = append([]Group{general}, bc.Groups...)
		}
		ref.Binaries = append(ref.Binaries, bc)
	}
	if len(w.missing) > 0 {
		sort.Strings(w.missing)
		return ConfigReference{}, fmt.Errorf("variables without a doc comment or an .env.example comment: %s",
			strings.Join(w.missing, ", "))
	}
	return ref, nil
}

type walker struct {
	root string
	// docs caches field doc comments: package path → type → field → text.
	docs     map[string]map[string]map[string]string
	examples map[string]string
	missing  []string
}

// collect appends the variables of struct t and of the structs nested in it.
func (w *walker) collect(t reflect.Type, out *[]Variable) error {
	for i := range t.NumField() {
		f := t.Field(i)
		if !f.IsExported() {
			continue
		}
		if _, ok := f.Tag.Lookup("env"); ok {
			v, err := w.variable(t, &f)
			if err != nil {
				return err
			}
			*out = append(*out, v)
			continue
		}
		if f.Type.Kind() == reflect.Struct && f.Type != reflect.TypeFor[time.Time]() {
			if err := w.collect(f.Type, out); err != nil {
				return err
			}
		}
	}
	return nil
}

func (w *walker) variable(owner reflect.Type, f *reflect.StructField) (Variable, error) {
	name, opts, _ := strings.Cut(f.Tag.Get("env"), ",")
	if !strings.HasPrefix(name, "NOOK_") {
		return Variable{}, fmt.Errorf("%s.%s: variable %q is not named NOOK_*", owner.Name(), f.Name, name)
	}
	kind, err := typeName(f.Type)
	if err != nil {
		return Variable{}, fmt.Errorf("%s.%s: %w", owner.Name(), f.Name, err)
	}
	v := Variable{
		Name:     name,
		Type:     kind,
		Default:  f.Tag.Get("envDefault"),
		Required: strings.Contains(","+opts+",", ",required,"),
		Secret:   f.Type == reflect.TypeFor[config.Secret](),
	}
	doc, err := w.fieldDoc(owner, f.Name)
	if err != nil {
		return Variable{}, err
	}
	v.Description = clean(doc, f.Name, w.siblings(owner))
	if v.Description == "" {
		v.Description = w.examples[name]
	}
	if v.Description == "" {
		w.missing = append(w.missing, name)
	}
	return v, nil
}

// siblings maps the field names of t to their variables, so comments that
// name a neighboring field read as the variable an operator sets.
func (w *walker) siblings(t reflect.Type) map[string]string {
	out := map[string]string{}
	for i := range t.NumField() {
		f := t.Field(i)
		if name, _, _ := strings.Cut(f.Tag.Get("env"), ","); name != "" {
			out[f.Name] = name
		}
	}
	return out
}

func typeName(t reflect.Type) (string, error) {
	switch {
	case t == reflect.TypeFor[config.Secret]():
		return "secret", nil
	case t == reflect.TypeFor[time.Duration]():
		return "duration", nil
	}
	switch t.Kind() {
	case reflect.String:
		return "string", nil
	case reflect.Bool:
		return "boolean", nil
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return "integer", nil
	case reflect.Float32, reflect.Float64:
		return "number", nil
	case reflect.Slice:
		return "list", nil
	default:
		return "", fmt.Errorf("unsupported type %s", t)
	}
}

// fieldDoc returns the doc comment of field in struct type t, read from
// the package's source files.
func (w *walker) fieldDoc(t reflect.Type, field string) (string, error) {
	pkg := t.PkgPath()
	if _, ok := w.docs[pkg]; !ok {
		docs, err := parsePackage(w.root, pkg)
		if err != nil {
			return "", err
		}
		w.docs[pkg] = docs
	}
	return w.docs[pkg][t.Name()][field], nil
}

func parsePackage(root, pkg string) (map[string]map[string]string, error) {
	rel, ok := strings.CutPrefix(pkg, module)
	if !ok {
		return nil, fmt.Errorf("package %s is outside %s", pkg, module)
	}
	dir := filepath.Join(root, filepath.FromSlash(rel))
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("read package %s: %w", pkg, err)
	}
	out := map[string]map[string]string{}
	fset := token.NewFileSet()
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, filepath.Join(dir, name), nil, parser.ParseComments)
		if err != nil {
			return nil, fmt.Errorf("parse %s: %w", name, err)
		}
		ast.Inspect(file, func(n ast.Node) bool {
			spec, ok := n.(*ast.TypeSpec)
			if !ok {
				return true
			}
			st, ok := spec.Type.(*ast.StructType)
			if !ok {
				return true
			}
			fields := map[string]string{}
			for _, f := range st.Fields.List {
				text := f.Doc.Text()
				if text == "" {
					text = f.Comment.Text()
				}
				for _, n := range f.Names {
					fields[n.Name] = text
				}
			}
			out[spec.Name.Name] = fields
			return false
		})
	}
	return out, nil
}

var (
	seeCode    = regexp.MustCompile(`\s*\(see [a-z][A-Za-z.]*\)`)
	whitespace = regexp.MustCompile(`\s+`)
	word       = regexp.MustCompile(`\b[A-Z][A-Za-z0-9]*\b`)
)

// clean turns a Go doc comment into reference prose: one paragraph, the
// leading field name dropped ("PublicURL is the address ..." becomes
// "The address ..."), neighboring field names replaced by their
// variables, and pointers into the code removed.
func clean(doc, field string, siblings map[string]string) string {
	s := strings.TrimSpace(whitespace.ReplaceAllString(doc, " "))
	if s == "" {
		return ""
	}
	if rest, ok := strings.CutPrefix(s, field+": "); ok {
		s = capitalize(rest)
	} else if rest, ok := strings.CutPrefix(s, field+" "); ok {
		for _, verb := range []string{"is ", "are "} {
			if r, ok := strings.CutPrefix(rest, verb); ok {
				rest = r
				break
			}
		}
		s = capitalize(rest)
	}
	s = seeCode.ReplaceAllString(s, "")
	if siblings != nil {
		s = word.ReplaceAllStringFunc(s, func(w string) string {
			if v, ok := siblings[w]; ok && compound(w) {
				return v
			}
			return w
		})
	}
	return s
}

// compound reports whether w is a CamelCase name of several words
// (CrashWindow), which prose never uses, unlike URL or Interval.
func compound(w string) bool {
	upper, lower := 0, false
	for _, c := range w {
		if unicode.IsUpper(c) {
			upper++
		} else if unicode.IsLower(c) {
			lower = true
		}
	}
	return upper >= 2 && lower
}

func capitalize(s string) string {
	r := []rune(s)
	if len(r) == 0 {
		return s
	}
	r[0] = unicode.ToUpper(r[0])
	return string(r)
}

// groupNames are headings for sections whose field names are code words.
var groupNames = map[string]string{
	"AppDB":    "App databases",
	"Auth":     "Sessions",
	"Database": "App database server",
	"Device":   "CLI sign-in",
	"GRPC":     "Agent connections",
	"Identity": "Sign-in",
	"Log":      "Logging",
	"Storage":  "Object storage",
	"Visitor":  "Visitor sessions",
}

func groupName(field string) string {
	if name, ok := groupNames[field]; ok {
		return name
	}
	return humanize(field)
}

// humanize turns a field name into a heading: "AppDB" → "App DB",
// "GRPC" → "GRPC", "Storage" → "Storage".
func humanize(name string) string {
	var b strings.Builder
	r := []rune(name)
	for i, c := range r {
		if i > 0 && unicode.IsUpper(c) {
			prevLower := unicode.IsLower(r[i-1])
			nextLower := i+1 < len(r) && unicode.IsLower(r[i+1])
			if prevLower || (nextLower && unicode.IsUpper(r[i-1])) {
				b.WriteByte(' ')
			}
		}
		b.WriteRune(c)
	}
	return b.String()
}

var (
	exampleVar = regexp.MustCompile(`^#?\s*(NOOK_[A-Z0-9_]+)=`)
	// sectionRule matches .env.example's dividers: "-----" or "--- GitHub ---".
	sectionRule = regexp.MustCompile(`^-{3,}.*$`)
)

// envExampleComments maps each NOOK_* variable in .env.example (set or
// commented out) to the comment block above it. A block applies to every
// variable that follows it before the next blank line or comment.
func envExampleComments(path string) (map[string]string, error) {
	f, err := os.Open(path) //nolint:gosec // The repository's own .env.example.
	if err != nil {
		return nil, fmt.Errorf("open .env.example: %w", err)
	}
	defer func() { _ = f.Close() }()
	out := map[string]string{}
	var block []string
	afterVar := false
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if m := exampleVar.FindStringSubmatch(line); m != nil {
			if _, seen := out[m[1]]; !seen {
				out[m[1]] = exampleProse(block)
			}
			afterVar = true
			continue
		}
		switch {
		case line == "":
			block, afterVar = nil, false
		case strings.HasPrefix(line, "#"):
			if afterVar {
				block, afterVar = nil, false
			}
			text := strings.TrimSpace(strings.TrimPrefix(line, "#"))
			if !sectionRule.MatchString(text) {
				block = append(block, text)
			}
		}
	}
	if err := sc.Err(); err != nil {
		return nil, fmt.Errorf("read .env.example: %w", err)
	}
	return out, nil
}

var defaultNote = regexp.MustCompile(`\s*Default: [^.]*\.`)

// exampleProse joins a comment block into one paragraph, without the
// "Required." and "Default: x." notes the reference shows as columns.
func exampleProse(block []string) string {
	s := strings.TrimSpace(whitespace.ReplaceAllString(strings.Join(block, " "), " "))
	s = strings.TrimPrefix(s, "Required. ")
	s = defaultNote.ReplaceAllString(s, "")
	return strings.TrimSpace(s)
}
