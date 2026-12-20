package agent

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"net/netip"
	"path/filepath"
	"sync/atomic"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/keepalive"

	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// healthyAfter: a session that lasted this long resets the backoff.
const healthyAfter = time.Minute

// connectTimeout bounds receiving ConnectAccepted after Hello.
const connectTimeout = 15 * time.Second

// Agent is a running nook-agent.
type Agent struct {
	cfg       Config
	dir       stateDir
	id        atomic.Pointer[identity]
	docker    *docker
	collector *collector
	metrics   *agentMetrics
	logger    *slog.Logger
	connected atomic.Bool
	// reconnect asks the current session to end so the next one presents
	// the renewed certificate.
	reconnect chan struct{}
	// renewCheck asks the renewal loop to check the certificate now (a
	// session has started).
	renewCheck chan struct{}
	outbox     *outbox
	builder    *builder
	instances  *instances
	databases  *databases
	// firewallReady is set once the egress firewall is installed (or
	// disabled); app and build containers wait for it.
	firewallReady atomic.Bool
	// buildsUnavailable says why builds cannot run on this node, or is "".
	buildsUnavailable atomic.Pointer[string]
}

// New loads the node identity and prepares the agent.
func New(cfg *Config, logger *slog.Logger) (*Agent, error) {
	dir := stateDir(cfg.StateDir)
	id, err := dir.load()
	if err != nil {
		return nil, err
	}
	d, err := newDocker(cfg.FirewallChain)
	if err != nil {
		return nil, err
	}
	m, err := newAgentMetrics()
	if err != nil {
		_ = d.close()
		return nil, err
	}
	a := &Agent{cfg: *cfg, dir: dir, docker: d, collector: newCollector(d), metrics: m, logger: logger, reconnect: make(chan struct{}, 1), renewCheck: make(chan struct{}, 1), outbox: newOutbox()}
	a.id.Store(id)
	caPEM := func() []byte {
		return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: a.id.Load().ca.Raw})
	}
	a.builder = newBuilder(&a.cfg, d, a.outbox, logger, a.NodeID, caPEM)
	a.builder.ready = a.buildsReady
	advertise, err := netip.ParseAddr(cfg.AdvertiseAddr)
	if err != nil {
		_ = d.close()
		return nil, fmt.Errorf("NOOK_AGENT_ADVERTISE_ADDR: %w", err)
	}
	publish, err := cfg.publishAddr()
	if err != nil {
		_ = d.close()
		return nil, fmt.Errorf("NOOK_AGENT_PUBLISH_ADDR: %w", err)
	}
	a.instances = &instances{
		docker: d, outbox: a.outbox, logger: logger, nodeID: a.NodeID, advertise: advertise.Unmap(), publish: publish, clock: realClock{},
		bridgePrefix: cfg.AppBridgePrefix,
		puller:       &puller{docker: d, caPEM: caPEM, override: cfg.RegistryPullAddr, tmpDir: filepath.Join(cfg.StateDir, "pulls")},
		policy:       crashPolicy{Limit: cfg.CrashLimit, Window: cfg.CrashWindow, MinBackoff: cfg.RestartBackoffMin, MaxBackoff: cfg.RestartBackoffMax},
		m:            map[string]*instance{}, logs: map[string]context.CancelFunc{},
	}
	a.databases = &databases{
		docker: d, outbox: a.outbox, logger: logger, nodeID: a.NodeID, ready: a.containersReady,
		netName: cfg.Database.Network, port: cfg.Database.Port, dumpDir: filepath.Join(cfg.StateDir, "dumps"),
		http: &http.Client{Transport: &http.Transport{Proxy: http.ProxyFromEnvironment, TLSHandshakeTimeout: 30 * time.Second}},
		busy: map[string]string{}, stopping: map[string]bool{},
	}
	empty := ""
	a.buildsUnavailable.Store(&empty)
	m.certExpiry.Set(float64(id.cert.NotAfter.Unix()))
	return a, nil
}

// Close releases the Docker client.
func (a *Agent) Close() error { return a.docker.close() }

// NodeID returns the node's ID.
func (a *Agent) NodeID() string { return a.id.Load().NodeID }

// Connected reports whether a session is established.
func (a *Agent) Connected() bool { return a.connected.Load() }

// Run keeps a session with the control plane until ctx is done or the
// control plane rejects this node permanently (for example after
// `nook node remove`), in which case it returns that error.
func (a *Agent) Run(ctx context.Context) error {
	if err := a.certificateExpired(time.Now()); err != nil {
		return err
	}
	if _, err := a.docker.version(ctx); err != nil {
		a.logger.WarnContext(ctx, "docker engine not reachable; heartbeats will report it", "error", err.Error())
	}
	if w := publicAdvertiseWarning(&a.cfg); w != "" {
		a.logger.WarnContext(ctx, w)
	}
	if err := a.prepare(ctx); err != nil {
		return err
	}
	defer a.instances.close()
	defer a.databases.close()
	// Builds still running when the agent stops report an infrastructure
	// error (delivered by the last session if it is still open), so the
	// control plane retries them on another node.
	defer a.builder.stop()
	renewErr := make(chan error, 1)
	go func() { renewErr <- a.renewLoop(ctx) }()
	go a.sweepHelpers(ctx)

	attempt := 0
	for !done(ctx) {
		// The control plane refuses an expired certificate at every
		// attempt; say once what to do instead of retrying forever.
		if err := a.certificateExpired(time.Now()); err != nil {
			return err
		}
		start := time.Now()
		err := a.connectOnce(ctx)
		a.connected.Store(false)
		if done(ctx) {
			break
		}
		if permanent(err) {
			return fmt.Errorf("the control plane rejected this node: %w", describeRPCError(err))
		}
		if time.Since(start) > healthyAfter {
			attempt = 0
		}
		delay := backoff(attempt, a.cfg.ReconnectMin, a.cfg.ReconnectMax)
		attempt++
		a.metrics.reconnects.Inc()
		if err != nil {
			a.logger.WarnContext(ctx, "disconnected from the control plane; reconnecting", "error", describeRPCError(err).Error(), "retry_in", delay.String())
		}
		select {
		case <-ctx.Done():
		case err := <-renewErr:
			return err
		case <-time.After(delay):
		}
	}
	return nil
}

// done reports whether ctx has ended (shutdown, not a failure).
func done(ctx context.Context) bool {
	select {
	case <-ctx.Done():
		return true
	default:
		return false
	}
}

// backoff returns a "full jitter" exponential delay: random in
// [0, min(max, min*2^attempt)], so many agents reconnecting after a
// control-plane restart do not arrive in lockstep.
func backoff(attempt int, minDelay, maxDelay time.Duration) time.Duration {
	ceiling := maxDelay
	if attempt < 30 {
		ceiling = min(maxDelay, minDelay<<attempt)
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(ceiling)+1))
	if err != nil {
		return ceiling
	}
	return max(time.Duration(n.Int64()), minDelay/2)
}

// dial creates a mutually authenticated connection. The client
// certificate is read at handshake time, so a renewed certificate is used
// by the next connection.
func (a *Agent) dial() (*grpc.ClientConn, error) {
	id := a.id.Load()
	server := a.serverAddr()
	host, _, err := net.SplitHostPort(server)
	if err != nil {
		return nil, fmt.Errorf("invalid server address %q: %w", server, err)
	}
	roots := x509.NewCertPool()
	roots.AddCert(id.ca)
	tlsCfg := &tls.Config{
		MinVersion: tls.VersionTLS13,
		RootCAs:    roots,
		ServerName: host,
		GetClientCertificate: func(*tls.CertificateRequestInfo) (*tls.Certificate, error) {
			return a.id.Load().tlsCertificate(), nil
		},
	}
	conn, err := grpc.NewClient(server,
		grpc.WithTransportCredentials(credentials.NewTLS(tlsCfg)),
		grpc.WithKeepaliveParams(keepalive.ClientParameters{Time: 30 * time.Second, Timeout: 10 * time.Second}),
		grpc.WithDefaultCallOptions(grpc.MaxCallRecvMsgSize(1<<20)),
	)
	if err != nil {
		return nil, fmt.Errorf("connect to %s: %w", server, err)
	}
	return conn, nil
}

// serverAddr is the control plane to connect to: NOOK_AGENT_SERVER_ADDR,
// else the address saved at join.
func (a *Agent) serverAddr() string {
	if a.cfg.ServerAddr != "" {
		return a.cfg.ServerAddr
	}
	return a.id.Load().Server
}

// connectOnce runs one Connect stream until it fails or a reconnect is requested.
func (a *Agent) connectOnce(ctx context.Context) error {
	conn, err := a.dial()
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close() }()
	// The stream outlives ctx briefly at shutdown, to report the results of
	// builds that the shutdown stops.
	shutdown := ctx
	ctx, cancel := context.WithCancel(context.WithoutCancel(ctx))
	defer cancel()

	stream, err := agentv1.NewNodeServiceClient(conn).Connect(ctx)
	if err != nil {
		return err
	}
	info := a.collector.nodeInfo(ctx)
	info.BuildSlots = int32(a.cfg.BuildSlots) //nolint:gosec // G115: validated to be at most 64.
	info.AdvertiseAddress = a.cfg.AdvertiseAddr
	info.BuildsUnavailableReason = *a.buildsUnavailable.Load()
	a.databases.describe(info)
	hello := &agentv1.Hello{Info: info, ActiveBuildIds: a.builder.activeIDs(), Instances: a.instances.reports(ctx), Databases: a.databases.reports(ctx), DatabaseVolumes: a.databases.volumes(ctx)}
	if err = stream.Send(&agentv1.ConnectRequest{Message: &agentv1.ConnectRequest_Hello{Hello: hello}}); err != nil {
		return streamStatus(stream, err)
	}

	incoming := make(chan *agentv1.ConnectResponse)
	recvErr := make(chan error, 1)
	go func() {
		for {
			m, rerr := stream.Recv()
			if rerr != nil {
				recvErr <- rerr
				return
			}
			select {
			case incoming <- m:
			case <-ctx.Done():
				return
			}
		}
	}()

	acc, err := awaitAccepted(ctx, incoming, recvErr)
	if err != nil {
		return err
	}
	interval := max(acc.GetHeartbeatInterval().AsDuration(), time.Second)
	a.instances.restore(acc.GetInstances())
	if err := a.databases.setEndpoint(ctx, acc.GetDatabaseEndpoint()); err != nil {
		a.logger.ErrorContext(ctx, "could not allow the app database endpoint", "error", err.Error())
	}
	a.connected.Store(true)
	a.logger.InfoContext(ctx, "connected to the control plane", "server", a.serverAddr(), "heartbeat_interval", interval.String())
	select {
	case a.renewCheck <- struct{}{}:
	default:
	}

	results := make(chan *agentv1.CommandResult, 16)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	if err := a.sendHeartbeat(ctx, stream); err != nil {
		return endStatus(ctx, incoming, recvErr, err)
	}
	for {
		select {
		case <-shutdown.Done():
			a.builder.stop()
			a.flushOutbox(stream)
			return nil
		case <-a.outbox.ready:
			if err := a.sendOutbox(stream); err != nil {
				return endStatus(ctx, incoming, recvErr, err)
			}
		case <-a.reconnect:
			a.logger.InfoContext(ctx, "reconnecting to present the renewed certificate")
			return nil
		case err := <-recvErr:
			return err
		case <-ticker.C:
			if err := a.sendHeartbeat(ctx, stream); err != nil {
				return endStatus(ctx, incoming, recvErr, err)
			}
		case m := <-incoming:
			if cmd := m.GetCommand(); cmd != nil {
				go func() { results <- a.execute(ctx, cmd) }()
			}
		case res := <-results:
			if err := stream.Send(&agentv1.ConnectRequest{Message: &agentv1.ConnectRequest_CommandResult{CommandResult: res}}); err != nil {
				return endStatus(ctx, incoming, recvErr, err)
			}
		}
	}
}

// streamStatus turns a failed Send into the stream's real outcome. gRPC
// reports a stream the server has ended as io.EOF on Send; the status
// that says why (for example PermissionDenied after `nook node remove`)
// is only available from Recv.
func streamStatus(stream agentv1.NodeService_ConnectClient, err error) error {
	if !errors.Is(err, io.EOF) {
		return err
	}
	for {
		if _, rerr := stream.Recv(); rerr != nil {
			return rerr
		}
	}
}

// endStatus is streamStatus once the receiving goroutine owns Recv: the
// final status arrives on recvErr.
// Messages still in flight are discarded so the goroutine reaches it.
func endStatus(ctx context.Context, incoming <-chan *agentv1.ConnectResponse, recvErr <-chan error, err error) error {
	if !errors.Is(err, io.EOF) {
		return err
	}
	timer := time.NewTimer(connectTimeout)
	defer timer.Stop()
	for {
		select {
		case rerr := <-recvErr:
			return rerr
		case <-incoming:
		case <-ctx.Done():
			return nil
		case <-timer.C:
			return err
		}
	}
}

func awaitAccepted(ctx context.Context, incoming <-chan *agentv1.ConnectResponse, recvErr <-chan error) (*agentv1.ConnectAccepted, error) {
	timer := time.NewTimer(connectTimeout)
	defer timer.Stop()
	select {
	case m := <-incoming:
		acc := m.GetAccepted()
		if acc == nil {
			return nil, errors.New("control plane did not accept the connection")
		}
		return acc, nil
	case err := <-recvErr:
		return nil, err
	case <-timer.C:
		return nil, errors.New("timed out waiting for the control plane to accept the connection")
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// sendOutbox sends queued build output and results in order; what could
// not be sent stays queued for the next stream.
func (a *Agent) sendOutbox(stream agentv1.NodeService_ConnectClient) error {
	items := a.outbox.take()
	for i, m := range items {
		if err := stream.Send(m); err != nil {
			a.outbox.requeue(items[i:])
			return err
		}
	}
	return nil
}

// flushOutbox makes a bounded last attempt to deliver the outbox at shutdown.
func (a *Agent) flushOutbox(stream agentv1.NodeService_ConnectClient) {
	deadline := time.Now().Add(5 * time.Second)
	for !a.outbox.empty() && time.Now().Before(deadline) {
		if a.sendOutbox(stream) != nil {
			return
		}
	}
	_ = stream.CloseSend()
}

func (a *Agent) sendHeartbeat(ctx context.Context, stream agentv1.NodeService_ConnectClient) error {
	hb, dockerErr := a.collector.heartbeat(ctx)
	hb.BuildsUnavailableReason = *a.buildsUnavailable.Load()
	if dockerErr != nil {
		a.logger.WarnContext(ctx, "heartbeat without docker data", "error", dockerErr.Error())
	}
	if err := stream.Send(&agentv1.ConnectRequest{Message: &agentv1.ConnectRequest_Heartbeat{Heartbeat: hb}}); err != nil {
		return err
	}
	a.metrics.heartbeats.Inc()
	return nil
}
