package mail

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/textproto"
	"strings"
	"sync"
	"testing"
	"time"
	"unicode"

	"github.com/the-asmit/nook/internal/platform/config"
)

// fakeSMTP is a minimal SMTP server: it records delivered messages and
// refuses the first failFirst attempts with a temporary error.
type fakeSMTP struct {
	ln        net.Listener
	mu        sync.Mutex
	received  []string
	failFirst int
	starttls  bool
}

func startSMTP(t *testing.T, failFirst int) *fakeSMTP {
	t.Helper()
	var lc net.ListenConfig
	ln, err := lc.Listen(context.Background(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeSMTP{ln: ln, failFirst: failFirst}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go f.serve(conn)
		}
	}()
	return f
}

func (f *fakeSMTP) port() int {
	addr, ok := f.ln.Addr().(*net.TCPAddr)
	if !ok {
		return 0
	}
	return addr.Port
}

func (f *fakeSMTP) messages() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.received...)
}

func (f *fakeSMTP) serve(conn net.Conn) {
	defer func() { _ = conn.Close() }()
	r := bufio.NewReader(conn)
	say := func(s string) { _, _ = io.WriteString(conn, s+"\r\n") }
	say("220 fake ESMTP")
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return
		}
		cmd := strings.ToUpper(strings.TrimSpace(line))
		switch {
		case strings.HasPrefix(cmd, "EHLO"), strings.HasPrefix(cmd, "HELO"):
			if f.starttls {
				say("250-fake\r\n250 STARTTLS")
			} else {
				say("250 fake")
			}
		case strings.HasPrefix(cmd, "MAIL FROM"):
			f.mu.Lock()
			fail := f.failFirst > 0
			if fail {
				f.failFirst--
			}
			f.mu.Unlock()
			if fail {
				say("451 try again later")
				continue
			}
			say("250 ok")
		case strings.HasPrefix(cmd, "RCPT TO"):
			say("250 ok")
		case cmd == "DATA":
			say("354 go ahead")
			var b strings.Builder
			for {
				l, err := r.ReadString('\n')
				if err != nil {
					return
				}
				if l == ".\r\n" {
					break
				}
				b.WriteString(strings.TrimPrefix(l, "."))
			}
			f.mu.Lock()
			f.received = append(f.received, b.String())
			f.mu.Unlock()
			say("250 queued")
		case cmd == "QUIT":
			say("221 bye")
			return
		default:
			say("250 ok")
		}
	}
}

func testConfig(port int) Config {
	return Config{Host: "127.0.0.1", Port: port, From: "Nook <nook@example.test>", TLS: TLSNone, Timeout: 5 * time.Second}
}

func TestConfigValidate(t *testing.T) {
	c := testConfig(587)
	if err := c.Validate(); err != nil {
		t.Fatal(err)
	}
	if err := (&Config{}).Validate(); err != nil {
		t.Errorf("not configured: %v", err)
	}
	for name, mutate := range map[string]func(*Config){
		"no from":         func(c *Config) { c.From = "" },
		"bad from":        func(c *Config) { c.From = "not an address" },
		"bad tls":         func(c *Config) { c.TLS = "ssl" },
		"bad port":        func(c *Config) { c.Port = 0 },
		"host with port":  func(c *Config) { c.Host = "mail:25" },
		"user, no secret": func(c *Config) { c.Username = "nook" },
		"secret, no user": func(c *Config) { c.Password = config.NewSecret("x") },
		"credentials in the clear to another host": func(c *Config) {
			c.Host, c.Username, c.Password = "mail.internal", "nook", config.NewSecret("x")
		},
	} {
		bad := c
		mutate(&bad)
		if bad.Validate() == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestCredentialsInTheClearOnlyToThisMachine(t *testing.T) {
	for _, host := range []string{"127.0.0.1", "localhost"} {
		c := testConfig(25)
		c.Host, c.Username, c.Password = host, "nook", config.NewSecret("x")
		if err := c.Validate(); err != nil {
			t.Errorf("%s: %v", host, err)
		}
	}
}

func TestPermanentFailuresAreNotRetried(t *testing.T) {
	for err, want := range map[error]bool{
		&textproto.Error{Code: 550, Msg: "no such mailbox"}:                      true,
		fmt.Errorf("RCPT TO: %w", &textproto.Error{Code: 451, Msg: "try later"}): false,
		fmt.Errorf("x: %w", errRecipient):                                        true,
		errHeader:                                                                true,
		errors.New("connect to the SMTP server: connection refused"):             false,
	} {
		if got := Permanent(err); got != want {
			t.Errorf("Permanent(%v) = %v", err, got)
		}
	}
	if _, err := parseRecipient("not an address"); !Permanent(err) {
		t.Error("a malformed recipient is retried")
	}
}

// TestBuildIsMultipartAndRefusesHeaderInjection: the text and the HTML
// arrive as alternatives, the subject is encoded, and a subject with a
// line break cannot add headers.
func TestBuildIsMultipartAndRefusesHeaderInjection(t *testing.T) {
	from, _ := mail.ParseAddress("Nook <nook@example.test>")
	raw, err := build(from, &Message{To: "ada@example.com", Subject: "Hej Åsa", Text: "Plain body\n", HTML: "<p>HTML body</p>"}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	msg, err := mail.ReadMessage(strings.NewReader(string(raw)))
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := new(mime.WordDecoder).DecodeHeader(msg.Header.Get("Subject"))
	if subject != "Hej Åsa" || msg.Header.Get("To") != "<ada@example.com>" || msg.Header.Get("Auto-Submitted") != "auto-generated" {
		t.Fatalf("headers %v", msg.Header)
	}
	_, params, err := mime.ParseMediaType(msg.Header.Get("Content-Type"))
	if err != nil {
		t.Fatal(err)
	}
	mr := multipart.NewReader(msg.Body, params["boundary"])
	var kinds []string
	for {
		p, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(quotedprintable.NewReader(p))
		kinds = append(kinds, p.Header.Get("Content-Type")+"="+strings.TrimSpace(string(body)))
	}
	if strings.Join(kinds, "|") != "text/plain; charset=utf-8=Plain body|text/html; charset=utf-8=<p>HTML body</p>" {
		t.Fatalf("parts %v", kinds)
	}
	if _, err := build(from, &Message{To: "ada@example.com", Subject: "Hi\r\nBcc: eve@example.com"}, time.Now()); !errors.Is(err, errHeader) {
		t.Errorf("subject injection: %v", err)
	}
	if _, err := build(from, &Message{To: "ada@example.com\r\nBcc: eve@example.com", Subject: "Hi"}, time.Now()); err == nil {
		t.Error("recipient injection accepted")
	}
}

// TestEveryKindRenders: each email has its subject, the link in both
// parts (escaped in the HTML), and no emoji.
func TestEveryKindRenders(t *testing.T) {
	link := "https://nook.example.test/verify?token=a&b=<c>"
	for kind := range kinds {
		m, err := Render(kind, "ada@example.com", &Data{Site: "https://nook.example.test", Link: link, Action: "Confirm", Expires: "24 hours"})
		if err != nil {
			t.Fatalf("%s: %v", kind, err)
		}
		if m.Subject == "" || !strings.Contains(m.Text, link) || strings.Contains(m.HTML, link) ||
			!strings.Contains(m.HTML, "https://nook.example.test/verify?token=a&amp;b=%3cc%3e") {
			t.Errorf("%s: link missing or unescaped:\n%s\n%s", kind, m.Text, m.HTML)
		}
		for _, r := range m.Text + m.HTML + m.Subject {
			if r > 0x2000 && (unicode.Is(unicode.So, r) || unicode.Is(unicode.Sk, r)) {
				t.Errorf("%s: symbol %q in the email", kind, r)
			}
		}
	}
	if _, err := Render("nope", "a@example.com", &Data{}); err == nil {
		t.Error("unknown kind rendered")
	}
}

func TestSenderSpeaksSMTP(t *testing.T) {
	srv := startSMTP(t, 0)
	cfg := testConfig(srv.port())
	if err := NewSender(&cfg).Send(context.Background(), &Message{To: "ada@example.com", Subject: "Hi", Text: "Hello\n", HTML: "<p>Hello</p>"}); err != nil {
		t.Fatal(err)
	}
	got := srv.messages()
	if len(got) != 1 || !strings.Contains(got[0], "Subject: Hi") || !strings.Contains(got[0], "Hello") {
		t.Fatalf("received %q", got)
	}
	// STARTTLS required but not offered: refuse rather than send in clear.
	cfg.TLS = TLSStartTLS
	if err := NewSender(&cfg).Send(context.Background(), &Message{To: "ada@example.com", Subject: "Hi"}); err == nil ||
		!strings.Contains(err.Error(), "STARTTLS") {
		t.Fatalf("without STARTTLS: %v", err)
	}
	if len(srv.messages()) != 1 {
		t.Fatal("a message went out without the required TLS")
	}
}

func TestSendErrorsLeaveOutTheRecipient(t *testing.T) {
	err := fmt.Errorf("RCPT TO: %w", &textproto.Error{Code: 550, Msg: "<bob@example.com>: no such user"})
	if got := sendError(err); got != "SMTP reply 550" {
		t.Fatalf("sendError = %q", got)
	}
}
