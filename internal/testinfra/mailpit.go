//go:build integration

package testinfra

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"testing"
	"time"

	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/api/types/network"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"
)

// MailpitImage matches deploy/compose/docker-compose.dev.yml (a test
// enforces it).
const MailpitImage = "axllent/mailpit:v1.34.0@sha256:23a2ef85bc50853ab3093645d1d64679afd8887e89da5e48a88940c172591a4e"

// Mailpit is a running Mailpit: an SMTP server that keeps every message
// and serves them through an HTTP API.
type Mailpit struct {
	// SMTPHost and SMTPPort are where Nook sends (plain SMTP, no auth).
	SMTPHost string
	SMTPPort int
	// APIURL is the base of the HTTP API.
	APIURL string
}

// Mail is one received message.
type Mail struct {
	Subject string
	Text    string
	HTML    string
}

// StartMailpit runs Mailpit with both ports published on loopback only.
// Callers must terminate the container.
func StartMailpit(ctx context.Context) (*Mailpit, testcontainers.Container, error) {
	ctx, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
	c, err := testcontainers.Run(ctx, MailpitImage,
		testcontainers.WithExposedPorts("1025/tcp", "8025/tcp"),
		testcontainers.WithHostConfigModifier(func(hc *container.HostConfig) {
			loopback := []network.PortBinding{{HostIP: netip.MustParseAddr("127.0.0.1")}}
			hc.PortBindings = network.PortMap{network.MustParsePort("1025/tcp"): loopback, network.MustParsePort("8025/tcp"): loopback}
			hc.ReadonlyRootfs, hc.Tmpfs = true, map[string]string{"/tmp": ""}
			hc.CapDrop, hc.SecurityOpt = []string{"ALL"}, []string{"no-new-privileges:true"}
		}),
		testcontainers.WithConfigModifier(func(cfg *container.Config) { cfg.User = "65534:65534" }),
		testcontainers.WithWaitStrategy(wait.ForHTTP("/readyz").WithPort("8025/tcp")),
	)
	if err != nil {
		if c != nil {
			_ = testcontainers.TerminateContainer(c)
		}
		return nil, nil, fmt.Errorf("start mailpit container: %w", err)
	}
	smtp, err := c.MappedPort(ctx, "1025/tcp")
	if err == nil {
		var api network.Port
		if api, err = c.MappedPort(ctx, "8025/tcp"); err == nil {
			return &Mailpit{SMTPHost: "127.0.0.1", SMTPPort: int(smtp.Num()),
				APIURL: "http://127.0.0.1:" + strconv.Itoa(int(api.Num()))}, c, nil
		}
	}
	_ = testcontainers.TerminateContainer(c)
	return nil, nil, fmt.Errorf("mailpit ports: %w", err)
}

// WaitFor polls until a message to address whose subject contains subject
// arrives, and returns the newest one; it fails tb after the deadline.
func (m *Mailpit) WaitFor(tb testing.TB, address, subject string) Mail {
	tb.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	for {
		id, err := m.find(ctx, address, subject)
		if err != nil {
			tb.Fatalf("search mailpit: %v", err)
		}
		if id != "" {
			var mail Mail
			if err := m.get(ctx, "/api/v1/message/"+url.PathEscape(id), &mail); err != nil {
				tb.Fatalf("read message: %v", err)
			}
			return mail
		}
		select {
		case <-ctx.Done():
			tb.Fatalf("no email to %s with subject %q", address, subject)
		case <-time.After(100 * time.Millisecond):
		}
	}
}

// Count returns how many messages to address have arrived.
func (m *Mailpit) Count(tb testing.TB, address string) int {
	tb.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	var res searchResult
	if err := m.get(ctx, "/api/v1/search?query="+url.QueryEscape("to:"+strconv.Quote(address)), &res); err != nil {
		tb.Fatalf("search mailpit: %v", err)
	}
	return res.MessagesCount
}

type searchResult struct {
	MessagesCount int `json:"messages_count"`
	Messages      []struct {
		ID      string
		Subject string
	} `json:"messages"`
}

// find returns the ID of the newest matching message, or "".
func (m *Mailpit) find(ctx context.Context, address, subject string) (string, error) {
	var res searchResult
	q := "to:" + strconv.Quote(address) + " subject:" + strconv.Quote(subject)
	if err := m.get(ctx, "/api/v1/search?query="+url.QueryEscape(q), &res); err != nil {
		return "", err
	}
	if len(res.Messages) == 0 {
		return "", nil
	}
	// Newest first.
	return res.Messages[0].ID, nil
}

func (m *Mailpit) get(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, m.APIURL+path, http.NoBody)
	if err != nil {
		return err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("GET %s: %s", path, resp.Status)
	}
	return json.NewDecoder(resp.Body).Decode(out)
}
