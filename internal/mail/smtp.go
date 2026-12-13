package mail

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net"
	"net/smtp"
	"net/textproto"
	"strconv"
	"time"
)

// Sender delivers messages to the SMTP server.
type Sender struct {
	cfg Config
}

// NewSender returns a sender for a configured server.
func NewSender(cfg *Config) *Sender { return &Sender{cfg: *cfg} }

// Permanent reports whether a failed delivery would fail again however
// often it is retried: the server refused it for good (a 5xx reply, such as
// an unknown mailbox) or the message itself cannot be sent.
func Permanent(err error) bool {
	var reply *textproto.Error
	if errors.As(err, &reply) && reply.Code >= 500 {
		return true
	}
	return errors.Is(err, errHeader) || errors.Is(err, errRecipient)
}

// Send delivers one message within the configured timeout.
func (s *Sender) Send(ctx context.Context, m *Message) error {
	from, err := s.cfg.FromAddress()
	if err != nil {
		return err
	}
	data, err := build(from, m, time.Now())
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, s.cfg.Timeout)
	defer cancel()
	addr := net.JoinHostPort(s.cfg.Host, strconv.Itoa(s.cfg.Port))
	tlsConfig := &tls.Config{ServerName: s.cfg.Host, MinVersion: tls.VersionTLS12}
	var conn net.Conn
	dialer := &net.Dialer{}
	if s.cfg.TLS == TLSImplicit {
		conn, err = (&tls.Dialer{NetDialer: dialer, Config: tlsConfig}).DialContext(ctx, "tcp", addr)
	} else {
		conn, err = dialer.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return fmt.Errorf("connect to the SMTP server: %w", err)
	}
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	}
	c, err := smtp.NewClient(conn, s.cfg.Host)
	if err != nil {
		_ = conn.Close()
		return fmt.Errorf("greet the SMTP server: %w", err)
	}
	defer func() { _ = c.Close() }()
	if s.cfg.TLS == TLSStartTLS {
		if ok, _ := c.Extension("STARTTLS"); !ok {
			return errors.New("the SMTP server does not offer STARTTLS (set NOOK_SMTP_TLS)")
		}
		if tlsErr := c.StartTLS(tlsConfig); tlsErr != nil {
			return fmt.Errorf("start TLS: %w", tlsErr)
		}
	}
	if s.cfg.Username != "" {
		if authErr := c.Auth(smtp.PlainAuth("", s.cfg.Username, s.cfg.Password.Reveal(), s.cfg.Host)); authErr != nil {
			return fmt.Errorf("authenticate: %w", authErr)
		}
	}
	if fromErr := c.Mail(from.Address); fromErr != nil {
		return fmt.Errorf("MAIL FROM: %w", fromErr)
	}
	to, err := parseRecipient(m.To)
	if err != nil {
		return err
	}
	if rcptErr := c.Rcpt(to); rcptErr != nil {
		return fmt.Errorf("RCPT TO: %w", rcptErr)
	}
	w, err := c.Data()
	if err != nil {
		return fmt.Errorf("DATA: %w", err)
	}
	if _, err := w.Write(data); err != nil {
		return fmt.Errorf("write the message: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("end the message: %w", err)
	}
	// The server has accepted the message: a failed QUIT must not make the
	// queue send it again.
	_ = c.Quit()
	return nil
}
