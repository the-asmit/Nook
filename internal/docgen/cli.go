package docgen

import (
	"strings"

	"github.com/spf13/cobra"
	"github.com/spf13/pflag"
)

// CLIReference is every program's commands.
type CLIReference struct {
	Programs []Program `json:"programs"`
}

// Program is one command-line program: its global flags and every command.
type Program struct {
	Name        string    `json:"name"`
	Summary     string    `json:"summary"`
	GlobalFlags []Flag    `json:"global_flags,omitempty"`
	Commands    []Command `json:"commands"`
}

// Command is one runnable command or command group.
type Command struct {
	// Path is the full invocation, e.g. "nook apps info".
	Path        string   `json:"path"`
	Usage       string   `json:"usage"`
	Summary     string   `json:"summary"`
	Description string   `json:"description,omitempty"`
	Example     string   `json:"example,omitempty"`
	Aliases     []string `json:"aliases,omitempty"`
	// Subcommands are the paths of the commands below a group.
	Subcommands []string `json:"subcommands,omitempty"`
	Flags       []Flag   `json:"flags,omitempty"`
}

// Flag is one command-line flag.
type Flag struct {
	Name      string `json:"name"`
	Shorthand string `json:"shorthand,omitempty"`
	Type      string `json:"type"`
	Default   string `json:"default,omitempty"`
	Usage     string `json:"usage"`
}

// CLI documents a program from its root command. Persistent flags of the
// root are the program's global flags; hidden and deprecated commands and
// Cobra's own help flags are left out.
func CLI(root *cobra.Command) Program {
	p := Program{Name: root.Name(), Summary: root.Short, GlobalFlags: flags(root.PersistentFlags())}
	var walk func(c *cobra.Command)
	walk = func(c *cobra.Command) {
		if c.Hidden || c.Deprecated != "" {
			return
		}
		cmd := Command{
			Path:        c.CommandPath(),
			Usage:       usage(c),
			Summary:     c.Short,
			Description: reflow(c.Long),
			Example:     strings.TrimRight(c.Example, "\n"),
			Aliases:     c.Aliases,
			Flags:       flags(c.NonInheritedFlags()),
		}
		if c == root {
			cmd.Flags = flags(c.LocalNonPersistentFlags())
		}
		for _, sub := range c.Commands() {
			if !sub.Hidden && sub.Deprecated == "" && sub.Name() != "help" && sub.Name() != "completion" {
				cmd.Subcommands = append(cmd.Subcommands, sub.CommandPath())
			}
		}
		p.Commands = append(p.Commands, cmd)
		for _, sub := range c.Commands() {
			if sub.Name() != "help" && sub.Name() != "completion" {
				walk(sub)
			}
		}
	}
	walk(root)
	return p
}

// reflow joins the lines of each paragraph (Long texts are wrapped for
// terminals); blank lines still separate paragraphs.
func reflow(s string) string {
	paras := strings.Split(strings.TrimSpace(s), "\n\n")
	for i, p := range paras {
		paras[i] = strings.Join(strings.Fields(p), " ")
	}
	return strings.Join(paras, "\n\n")
}

// usage is the command's Use line with the full path in front.
func usage(c *cobra.Command) string {
	use := c.Use
	if c.HasParent() {
		use = c.Parent().CommandPath() + " " + use
	}
	return use
}

func flags(set *pflag.FlagSet) []Flag {
	var out []Flag
	set.VisitAll(func(f *pflag.Flag) {
		if f.Hidden || f.Deprecated != "" || f.Name == "help" {
			return
		}
		fl := Flag{Name: f.Name, Shorthand: f.Shorthand, Type: f.Value.Type(), Usage: f.Usage}
		if d := f.DefValue; d != "" && d != "[]" && (f.Value.Type() != "bool" || d != "false") {
			fl.Default = d
		}
		out = append(out, fl)
	})
	return out
}
