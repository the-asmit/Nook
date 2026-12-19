// Package mail sends Nook's emails (address verification, password resets
// and notices) over SMTP through a queue in Redis, so a mail outage delays
// messages instead of breaking sign-up: the request that wants an email
// only enqueues it, and a worker on every control-plane instance sends it
// and retries for up to an hour.
package mail

import (
	"errors"
	"fmt"
	"net"
	"net/mail"
	"strings"
	"time"

	"github.com/the-asmit/nook/internal/platform/config"
)

// TLS modes for the SMTP connection.
const (
	TLSStartTLS = "starttls"
	TLSImplicit = "tls"
	TLSNone     = "none"
)

// Config is the SMTP server Nook sends through.
type Config struct {
	// Host is the SMTP server; empty means mail is not configured.
	Host string `env:"NOOK_SMTP_HOST"`
	// Port is the SMTP server's port.
	Port int `env:"NOOK_SMTP_PORT" envDefault:"587"`
	// Username is the SMTP user name (PLAIN authentication, sent only over
	// TLS or to localhost); leave it and the password empty to send without
	// authentication.
	Username string `env:"NOOK_SMTP_USERNAME"`
	// Password is the SMTP password for Username.
	Password config.Secret `env:"NOOK_SMTP_PASSWORD"`
	// From is the sender, "Nook <nook@example.com>".
	From string `env:"NOOK_SMTP_FROM"`
	// TLS is how the connection is secured: starttls (port 587), tls
	// (implicit TLS, port 465) or none (development only).
	TLS string `env:"NOOK_SMTP_TLS" envDefault:"starttls"`
	// Timeout bounds one delivery attempt.
	Timeout time.Duration `env:"NOOK_SMTP_TIMEOUT" envDefault:"30s"`
}

// Configured reports whether an SMTP server is set.
func (c *Config) Configured() bool { return c.Host != "" }

// UsesTLS reports whether the connection is encrypted.
func (c *Config) UsesTLS() bool { return c.TLS != TLSNone }

// Validate checks the settings when a server is configured.
func (c *Config) Validate() error {
	if !c.Configured() {
		return nil
	}
	var errs []error
	if strings.ContainsAny(c.Host, " /:@") || len(c.Host) > 253 {
		errs = append(errs, errors.New("NOOK_SMTP_HOST: must be a host name or IP address"))
	}
	errs = append(errs, config.CheckRange("NOOK_SMTP_PORT", c.Port, 1, 65535),
		config.CheckDuration("NOOK_SMTP_TIMEOUT", c.Timeout, time.Second, 5*time.Minute))
	if _, err := c.FromAddress(); err != nil {
		errs = append(errs, fmt.Errorf("NOOK_SMTP_FROM: %w", err))
	}
	if c.TLS != TLSStartTLS && c.TLS != TLSImplicit && c.TLS != TLSNone {
		errs = append(errs, errors.New("NOOK_SMTP_TLS: must be starttls, tls or none"))
	}
	if (c.Username == "") != (c.Password.Reveal() == "") {
		errs = append(errs, errors.New("NOOK_SMTP_USERNAME and NOOK_SMTP_PASSWORD: set both or neither"))
	}
	if c.Username != "" && c.TLS == TLSNone && !loopback(c.Host) {
		// net/smtp refuses to send a password in the clear except to this
		// machine; every email would fail.
		errs = append(errs, errors.New("NOOK_SMTP_USERNAME: credentials need NOOK_SMTP_TLS=starttls or tls unless NOOK_SMTP_HOST is this machine"))
	}
	return errors.Join(errs...)
}

// FromAddress parses From.
func (c *Config) FromAddress() (*mail.Address, error) {
	if c.From == "" {
		return nil, errors.New("required when NOOK_SMTP_HOST is set")
	}
	a, err := mail.ParseAddress(c.From)
	if err != nil {
		return nil, errors.New(`must be an address, optionally with a name: "Nook <nook@example.com>"`)
	}
	return a, nil
}

// loopback reports whether host is this machine.
func loopback(host string) bool {
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
