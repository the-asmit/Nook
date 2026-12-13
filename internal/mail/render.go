package mail

import (
	"bytes"
	"embed"
	"fmt"
	htmltemplate "html/template"
	"strings"
	texttemplate "text/template"
)

// Kinds of email Nook sends.
const (
	KindVerify          = "verify"
	KindAccountExists   = "account_exists"
	KindSignUpRefused   = "signup_refused"
	KindReset           = "reset"
	KindResetUnknown    = "reset_unknown"
	KindPasswordChanged = "password_changed"
)

// Data fills a template.
type Data struct {
	// Site is the installation's address (shown, and the base of links).
	Site string
	// Link is the action's address, Action the button's label.
	Link, Action string
	// Expires says how long the link works ("24 hours").
	Expires string
}

// kinds are the subjects and headings of each email.
var kinds = map[string]struct{ subject, heading string }{
	KindVerify:          {"Confirm your email address", "Confirm your email address"},
	KindAccountExists:   {"You already have a Nook account", "You already have an account"},
	KindSignUpRefused:   {"Your Nook sign-up", "This address cannot sign up here"},
	KindReset:           {"Reset your Nook password", "Reset your password"},
	KindResetUnknown:    {"Nook password reset", "No account for this address"},
	KindPasswordChanged: {"Your Nook password was changed", "Your password was changed"},
}

//go:embed templates/*
var files embed.FS

var (
	textTemplates = texttemplate.Must(texttemplate.ParseFS(files, "templates/*.txt"))
	htmlTemplates = htmltemplate.Must(htmltemplate.ParseFS(files, "templates/*.html"))
)

// KnownKind reports whether kind is one of the emails Nook sends.
func KnownKind(kind string) bool {
	_, ok := kinds[kind]
	return ok
}

// view is what the templates see.
type view struct {
	Data
	Subject, Heading string
}

// Render builds the email of kind for to.
func Render(kind, to string, d *Data) (Message, error) {
	k, ok := kinds[kind]
	if !ok {
		return Message{}, fmt.Errorf("unknown email kind %q", kind)
	}
	v := view{Data: *d, Subject: k.subject, Heading: k.heading}
	var text, body bytes.Buffer
	if err := textTemplates.ExecuteTemplate(&text, kind+".txt", v); err != nil {
		return Message{}, fmt.Errorf("render %s text: %w", kind, err)
	}
	page, err := htmlTemplates.Clone()
	if err != nil {
		return Message{}, fmt.Errorf("render %s: %w", kind, err)
	}
	if _, err := page.New("body").Parse(`{{template "` + kind + `.html" .}}`); err != nil {
		return Message{}, fmt.Errorf("render %s: %w", kind, err)
	}
	if err := page.ExecuteTemplate(&body, "layout", v); err != nil {
		return Message{}, fmt.Errorf("render %s HTML: %w", kind, err)
	}
	return Message{Kind: kind, To: to, Subject: k.subject, Text: strings.TrimSpace(text.String()) + "\n", HTML: body.String()}, nil
}
