package agent

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/the-asmit/nook/internal/platform/config"
	"github.com/the-asmit/nook/internal/platform/logging"
)

// Config configures `nook-agent run`.
type Config struct {
	// StateDir holds the node identity written by `nook-agent join`.
	StateDir string `env:"NOOK_AGENT_STATE_DIR" envDefault:"/var/lib/nook-agent"`
	// HealthAddr serves /healthz, /readyz and /metrics; keep it on loopback.
	HealthAddr string `env:"NOOK_AGENT_HEALTH_ADDR" envDefault:"127.0.0.1:9101"`
	Log        logging.Config
	// ReconnectMin is the first delay before reconnecting to the control
	// plane; it doubles, with jitter, up to ReconnectMax.
	ReconnectMin time.Duration `env:"NOOK_AGENT_RECONNECT_MIN" envDefault:"1s"`
	// ReconnectMax is the longest delay between reconnection attempts.
	ReconnectMax time.Duration `env:"NOOK_AGENT_RECONNECT_MAX" envDefault:"60s"`
	// RenewCheckInterval is how often certificate expiry is checked.
	RenewCheckInterval time.Duration `env:"NOOK_AGENT_RENEW_CHECK_INTERVAL" envDefault:"10m"`
	// BuildSlots is how many builds run at once (0: the node does not build).
	BuildSlots int `env:"NOOK_AGENT_BUILD_SLOTS" envDefault:"2"`
	// BuildImage is the rootless BuildKit image builds run in, pinned by digest.
	BuildImage string `env:"NOOK_AGENT_BUILDKIT_IMAGE" envDefault:"moby/buildkit:v0.34.2-rootless@sha256:c8252268760e1baba80780d63d738ef9f260fb7c7c0973c78494cb9ddd99eda1"`
	// BuildNetwork is the network build containers join. The agent creates
	// it and the egress firewall always filters it (whatever its name).
	BuildNetwork string `env:"NOOK_AGENT_BUILD_NETWORK" envDefault:"nook-builds"`
	// BuildHosts maps host names to addresses for build containers
	// ("registry=10.0.0.5"), for a registry that is not in the node's DNS.
	BuildHosts []string `env:"NOOK_AGENT_BUILD_HOSTS" envSeparator:","`
	// BuildProxy passes the Docker engine's HTTP proxy settings to builds,
	// for nodes that reach the internet only through a proxy (which must
	// then be in BuildEgressAllow, and must refuse internal destinations).
	BuildProxy bool `env:"NOOK_AGENT_BUILD_PROXY" envDefault:"false"`
	// BuildMaxContextBytes limits the extracted size of a build context.
	BuildMaxContextBytes int64 `env:"NOOK_AGENT_BUILD_MAX_CONTEXT_BYTES" envDefault:"2147483648"`
	// AdvertiseAddr is the node's private IP address that app ports are
	// published on (never a wildcard address). The gateway reaches apps
	// there over plain HTTP, so it must be a loopback or private address
	// (see privateAdvertise) unless AllowPublicAdvertise is set.
	AdvertiseAddr string `env:"NOOK_AGENT_ADVERTISE_ADDR"`
	// ServerAddr is the control plane's host:port, overriding the address
	// saved at join (the control plane moved, or the agent now runs in a
	// container that reaches it by another name). The CA pinned at join
	// still authenticates the server, so the name must be in its
	// certificate (NOOK_GRPC_SERVER_NAMES).
	ServerAddr string `env:"NOOK_AGENT_SERVER_ADDR"`
	// PublishAddr is the address app ports are bound to, when it differs
	// from the address they are reached at (default: AdvertiseAddr). Docker
	// Desktop is such a case: it publishes ports on the host side, so a
	// containerized agent binds 127.0.0.1 and advertises
	// host.docker.internal's address.
	PublishAddr string `env:"NOOK_AGENT_PUBLISH_ADDR"`
	// AllowPublicAdvertise accepts a public advertise address, for nodes
	// whose app traffic is protected some other way. Logged as a warning.
	AllowPublicAdvertise bool `env:"NOOK_AGENT_ALLOW_PUBLIC_ADVERTISE_ADDR" envDefault:"false"`
	// RegistryPullAddr is the registry's host:port as the agent itself
	// reaches it, when that differs from the address the control plane
	// names (build containers and the agent on different networks).
	RegistryPullAddr string `env:"NOOK_AGENT_REGISTRY_PULL_ADDR"`
	// CrashLimit crashes within CrashWindow make an instance crashed (no
	// more restarts).
	CrashLimit int `env:"NOOK_AGENT_CRASH_LIMIT" envDefault:"5"`
	// CrashWindow is the period in which CrashLimit crashes make an
	// instance crashed.
	CrashWindow time.Duration `env:"NOOK_AGENT_CRASH_WINDOW" envDefault:"10m"`
	// RestartBackoffMin is the delay before a crashed container is started
	// again the first time; it doubles per crash up to RestartBackoffMax.
	RestartBackoffMin time.Duration `env:"NOOK_AGENT_RESTART_BACKOFF_MIN" envDefault:"1s"`
	// RestartBackoffMax is the longest delay before a crashed container is
	// started again.
	RestartBackoffMax time.Duration `env:"NOOK_AGENT_RESTART_BACKOFF_MAX" envDefault:"5m"`
	// EgressFilter installs the egress firewall for app and build
	// containers. Turning it off leaves cloud metadata and private
	// networks reachable from apps.
	EgressFilter bool `env:"NOOK_AGENT_EGRESS_FILTER" envDefault:"true"`
	// FirewallImage ships iptables; it runs briefly to install the rules.
	FirewallImage string `env:"NOOK_AGENT_FIREWALL_IMAGE" envDefault:"registry.k8s.io/build-image/distroless-iptables:v0.9.6@sha256:33f27a340efd1f0a0341bd85755f1752af00b27debaf2f2876a3ef5dcc07f84a"`
	// FirewallChain prefixes the agent's iptables chains.
	FirewallChain string `env:"NOOK_AGENT_FIREWALL_CHAIN" envDefault:"NOOK"`
	// AppBridgePrefix starts the names of app networks' bridges, which the
	// egress firewall matches by this prefix. Agents sharing one Docker
	// engine need different prefixes so each filters only its own apps.
	AppBridgePrefix string `env:"NOOK_AGENT_APP_BRIDGE_PREFIX" envDefault:"nka"`
	// BuildEgressAllow lists addresses (IPs or CIDRs) build containers may
	// reach although private: the registry.
	BuildEgressAllow []string `env:"NOOK_AGENT_BUILD_EGRESS_ALLOW" envSeparator:","`
	// GatewayAddrs are the gateways' addresses (IPs or CIDRs); only they may
	// connect to app ports. Empty means no restriction (the agent warns).
	GatewayAddrs []string `env:"NOOK_AGENT_GATEWAY_ADDRS" envSeparator:","`
	// EgressBlock lists more blocked destinations (IPs or CIDRs), such as
	// other nodes' public addresses.
	EgressBlock []string `env:"NOOK_AGENT_EGRESS_BLOCK" envSeparator:","`
	// Database configures hosting the app database server on this node.
	Database DatabaseConfig
}

// bridgePrefixPattern is an app bridge prefix: it starts with nk, so the
// firewall's "<prefix>+" match never covers another program's interfaces,
// and its third character is not b or d, which would cover the build
// (nkb...) and database (nkd...) bridges.
var bridgePrefixPattern = regexp.MustCompile(`^nk[ace-z0-9][a-z0-9]{0,2}$`)

// defaultBuildNetwork is the default build network.
const defaultBuildNetwork = "nook-builds"

// networkNamePattern is a Docker network name the agent may create.
var networkNamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_.-]{0,62}$`)

// buildBridge names the Linux bridge of the build network: nkbuild0 for
// the default network, otherwise nkb + 12 hex digits of the name's hash
// (bridge names are at most 15 characters).
func buildBridge(network string) string {
	if network == defaultBuildNetwork {
		return "nkbuild0"
	}
	sum := sha256.Sum256([]byte(network))
	return "nkb" + hex.EncodeToString(sum[:])[:12]
}

// buildHostPattern is a host name for BuildHosts.
var buildHostPattern = regexp.MustCompile(`^[A-Za-z0-9]([A-Za-z0-9.-]{0,252}[A-Za-z0-9])?$`)

// parseBuildHosts reads "name=ip" pairs.
func parseBuildHosts(list []string) ([][2]string, error) {
	var out [][2]string
	for _, s := range list {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		name, ip, ok := strings.Cut(s, "=")
		addr, err := netip.ParseAddr(ip)
		if !ok || err != nil || !buildHostPattern.MatchString(name) {
			return nil, fmt.Errorf("NOOK_AGENT_BUILD_HOSTS: %q is not name=ip", s)
		}
		out = append(out, [2]string{name, addr.Unmap().String()})
	}
	return out, nil
}

// parsePrefixes reads IPs and CIDRs.
func parsePrefixes(name string, list []string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, s := range list {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		if p, err := netip.ParsePrefix(s); err == nil {
			out = append(out, p.Masked())
			continue
		}
		a, err := netip.ParseAddr(s)
		if err != nil {
			return nil, fmt.Errorf("%s: %q is not an IP address or CIDR", name, s)
		}
		out = append(out, netip.PrefixFrom(a.Unmap(), a.Unmap().BitLen()))
	}
	return out, nil
}

// Validate checks the configuration.
func (c *Config) Validate() error {
	errs := []error{
		config.CheckListenAddr("NOOK_AGENT_HEALTH_ADDR", c.HealthAddr),
		c.Log.Validate(),
		config.CheckDuration("NOOK_AGENT_RECONNECT_MIN", c.ReconnectMin, 10*time.Millisecond, time.Minute),
		config.CheckDuration("NOOK_AGENT_RECONNECT_MAX", c.ReconnectMax, c.ReconnectMin, time.Hour),
		config.CheckDuration("NOOK_AGENT_RENEW_CHECK_INTERVAL", c.RenewCheckInterval, 100*time.Millisecond, 24*time.Hour),
	}
	if c.StateDir == "" {
		errs = append(errs, errors.New("NOOK_AGENT_STATE_DIR must not be empty"))
	}
	errs = append(errs,
		config.CheckRange("NOOK_AGENT_BUILD_SLOTS", c.BuildSlots, 0, 64),
		config.CheckRange("NOOK_AGENT_BUILD_MAX_CONTEXT_BYTES", c.BuildMaxContextBytes, 1<<20, 1<<40))
	if !strings.Contains(c.BuildImage, "@sha256:") {
		errs = append(errs, errors.New("NOOK_AGENT_BUILDKIT_IMAGE must be pinned by digest (name:tag@sha256:...)"))
	}
	if !networkNamePattern.MatchString(c.BuildNetwork) {
		errs = append(errs, errors.New("NOOK_AGENT_BUILD_NETWORK must be a network name (lower-case letters, digits, '.', '_', '-')"))
	}
	if _, err := parseBuildHosts(c.BuildHosts); err != nil {
		errs = append(errs, err)
	}
	if a, err := netip.ParseAddr(c.AdvertiseAddr); err != nil || a.IsUnspecified() || a.IsMulticast() {
		errs = append(errs, errors.New("NOOK_AGENT_ADVERTISE_ADDR must be the node's private IP address (not 0.0.0.0 or ::)"))
	} else if !privateAdvertise(a) && !c.AllowPublicAdvertise {
		errs = append(errs, publicAddrError("NOOK_AGENT_ADVERTISE_ADDR", a))
	}
	if c.ServerAddr != "" {
		if host, port, err := net.SplitHostPort(c.ServerAddr); err != nil || host == "" || port == "" {
			errs = append(errs, errors.New("NOOK_AGENT_SERVER_ADDR must be host:port"))
		}
	}
	if c.PublishAddr != "" {
		if a, err := netip.ParseAddr(c.PublishAddr); err != nil || a.IsUnspecified() || a.IsMulticast() {
			errs = append(errs, errors.New("NOOK_AGENT_PUBLISH_ADDR must be an IP address of the node (not 0.0.0.0 or ::)"))
		} else if !privateAdvertise(a) && !c.AllowPublicAdvertise {
			errs = append(errs, publicAddrError("NOOK_AGENT_PUBLISH_ADDR", a))
		}
	}
	if c.RegistryPullAddr != "" && !registryPattern.MatchString(c.RegistryPullAddr) {
		errs = append(errs, errors.New("NOOK_AGENT_REGISTRY_PULL_ADDR must be host:port"))
	}
	errs = append(errs,
		config.CheckRange("NOOK_AGENT_CRASH_LIMIT", c.CrashLimit, 1, 1000),
		config.CheckDuration("NOOK_AGENT_CRASH_WINDOW", c.CrashWindow, time.Second, 24*time.Hour),
		config.CheckDuration("NOOK_AGENT_RESTART_BACKOFF_MIN", c.RestartBackoffMin, 10*time.Millisecond, time.Hour),
		config.CheckDuration("NOOK_AGENT_RESTART_BACKOFF_MAX", c.RestartBackoffMax, c.RestartBackoffMin, 24*time.Hour))
	if !strings.Contains(c.FirewallImage, "@sha256:") {
		errs = append(errs, errors.New("NOOK_AGENT_FIREWALL_IMAGE must be pinned by digest (name:tag@sha256:...)"))
	}
	if !chainPattern.MatchString(c.FirewallChain) {
		errs = append(errs, errors.New("NOOK_AGENT_FIREWALL_CHAIN must be 1 to 20 upper-case letters, digits or hyphens, starting with a letter"))
	}
	if !bridgePrefixPattern.MatchString(c.AppBridgePrefix) {
		errs = append(errs, errors.New(`NOOK_AGENT_APP_BRIDGE_PREFIX must be "nk" and 1 to 3 lower-case letters or digits, not starting with b or d (those are the build and database bridges)`))
	}
	if _, err := parsePrefixes("NOOK_AGENT_BUILD_EGRESS_ALLOW", c.BuildEgressAllow); err != nil {
		errs = append(errs, err)
	}
	if _, err := parsePrefixes("NOOK_AGENT_EGRESS_BLOCK", c.EgressBlock); err != nil {
		errs = append(errs, err)
	}
	if _, err := parsePrefixes("NOOK_AGENT_GATEWAY_ADDRS", c.GatewayAddrs); err != nil {
		errs = append(errs, err)
	}
	errs = append(errs, c.Database.validate(c.AllowPublicAdvertise))
	return errors.Join(errs...)
}

// sharedAddressSpace is 100.64.0.0/10 (RFC 6598), not routed on the
// internet; WireGuard meshes such as Tailscale hand out addresses from it.
var sharedAddressSpace = netip.MustParsePrefix("100.64.0.0/10")

// privateAdvertise reports whether app traffic to a stays off the public
// internet: loopback, RFC 1918, IPv6 ULA or shared address space.
func privateAdvertise(a netip.Addr) bool {
	a = a.Unmap()
	return a.IsLoopback() || a.IsPrivate() || sharedAddressSpace.Contains(a)
}

func publicAddrError(name string, a netip.Addr) error {
	return fmt.Errorf("%s %s is not a private address: the gateway reaches apps over plain HTTP, "+
		"so app traffic must stay on a private network (a VPC, or WireGuard between nodes); use the node's private address, "+
		"or set NOOK_AGENT_ALLOW_PUBLIC_ADVERTISE_ADDR=true if that traffic is protected another way", name, a)
}

// publishAddr is where app ports are bound (validated configuration).
func (c *Config) publishAddr() (netip.Addr, error) {
	raw := c.PublishAddr
	if raw == "" {
		raw = c.AdvertiseAddr
	}
	a, err := netip.ParseAddr(raw)
	return a.Unmap(), err
}

// publicAdvertiseWarning is the startup warning for a public advertise
// address accepted with the override ("" when there is nothing to warn).
func publicAdvertiseWarning(c *Config) string {
	var public []string
	for _, raw := range []string{c.AdvertiseAddr, c.PublishAddr} {
		if a, err := netip.ParseAddr(raw); err == nil && !privateAdvertise(a) && !slices.Contains(public, a.String()) {
			public = append(public, a.String())
		}
	}
	if len(public) == 0 {
		return ""
	}
	return "app ports on public address " + strings.Join(public, ", ") + " (NOOK_AGENT_ALLOW_PUBLIC_ADVERTISE_ADDR=true): " +
		"the gateway sends app traffic (visitor identities, cookies the app sets) there over plain HTTP"
}
