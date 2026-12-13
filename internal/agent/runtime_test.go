package agent

import (
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/durationpb"

	agentv1 "github.com/the-asmit/nook/proto/nook/agent/v1"
)

// TestDNSOnlyToTheResolvers: DNS (UDP and TCP 53) is allowed to the
// resolvers only, in both chains, before the REJECTs that cover their
// ranges; nothing else is allowed to them, and port 53 is not open to any
// other address.
func TestDNSOnlyToTheResolvers(t *testing.T) {
	s := firewallSpec{
		Chain: "NOOK", AppBridge: "nka", BuildBridge: "nkbuild0",
		Resolvers: []netip.Addr{netip.MustParseAddr("169.254.169.254"), netip.MustParseAddr("192.168.65.7"), netip.MustParseAddr("fd00:ec2::253")},
	}
	v4, v6 := s.rules()
	for _, chain := range []string{"NOOK-FWD", "NOOK-IN"} {
		for _, iface := range []string{"nka+", "nkbuild0"} {
			for _, r := range []string{"169.254.169.254/32", "192.168.65.7/32"} {
				for _, proto := range []string{"udp", "tcp"} {
					rule := "-A " + chain + " -i " + iface + " -d " + r + " -p " + proto + " --dport 53 -j RETURN"
					if !strings.Contains(v4, rule) {
						t.Errorf("IPv4 rules lack %q", rule)
					}
				}
			}
			if rule := "-A " + chain + " -i " + iface + " -d fd00:ec2::253/128 -p udp --dport 53 -j RETURN"; !strings.Contains(v6, rule) {
				t.Errorf("IPv6 rules lack %q", rule)
			}
		}
	}
	if strings.Contains(v4, "fd00:ec2") || strings.Contains(v6, "169.254.169.254") {
		t.Error("resolver rules mix address families")
	}
	for _, rules := range []string{v4, v6} {
		for line := range strings.SplitSeq(rules, "\n") {
			if strings.Contains(line, "--dport 53") && !strings.Contains(line, " -d ") {
				t.Errorf("port 53 is open to every address: %q", line)
			}
			if strings.Contains(line, "169.254.169.254") && !strings.Contains(line, "--dport 53") {
				t.Errorf("more than DNS is allowed to a resolver: %q", line)
			}
		}
	}
	allow := strings.Index(v4, "-d 169.254.169.254/32 -p udp --dport 53 -j RETURN")
	if block := strings.Index(v4, "-d 169.254.0.0/16 -j REJECT"); allow < 0 || block < 0 || allow > block {
		t.Error("the DNS allowance must come before the link-local REJECT")
	}
	// Without resolvers there is no DNS allowance at all (public resolvers
	// stay reachable as public destinations).
	s.Resolvers = nil
	if v4, _ = s.rules(); strings.Contains(v4, "--dport 53") {
		t.Errorf("DNS rules without resolvers:\n%s", v4)
	}
}

func TestParseResolvConf(t *testing.T) {
	got := parseResolvConf(`# generated
nameserver 192.168.65.7
nameserver 127.0.0.53
nameserver 127.0.0.11
nameserver ::1
nameserver fe80::1%eth0
nameserver 0.0.0.0
nameserver not-an-ip
search example.internal
options ndots:0
nameserver ::ffff:10.0.0.2
   nameserver   169.254.169.254   `)
	want := []netip.Addr{
		netip.MustParseAddr("192.168.65.7"), netip.MustParseAddr("fe80::1"),
		netip.MustParseAddr("10.0.0.2"), netip.MustParseAddr("169.254.169.254"),
	}
	if !slices.Equal(got, want) {
		t.Fatalf("parseResolvConf = %v, want %v", got, want)
	}
	merged := mergeResolvers(got, []netip.Addr{netip.MustParseAddr("10.0.0.2"), netip.MustParseAddr("8.8.8.8")})
	if len(merged) != 5 || merged[0] != netip.MustParseAddr("8.8.8.8") {
		t.Fatalf("mergeResolvers = %v", merged)
	}
	many := make([]netip.Addr, 40)
	for i := range many {
		many[i] = netip.AddrFrom4([4]byte{10, 0, 1, byte(i)})
	}
	if n := len(mergeResolvers(many)); n != maxResolvers {
		t.Fatalf("merged %d resolvers, want at most %d", n, maxResolvers)
	}
}

func TestFirewallRules(t *testing.T) {
	s := firewallSpec{
		Chain: "NOOK", AppBridge: "nka", BuildBridge: "nkbuild0",
		BuildAllow: []netip.Prefix{netip.MustParsePrefix("10.0.0.5/32"), netip.MustParsePrefix("fd00::5/128")},
		Block:      []netip.Prefix{netip.MustParsePrefix("203.0.113.0/24")},
	}
	v4, v6 := s.rules()
	for _, want := range []string{
		":NOOK-FWD - [0:0]", ":NOOK-IN - [0:0]",
		"-A NOOK-FWD -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN",
		"-A NOOK-FWD -i nkbuild0 -d 10.0.0.5/32 -j RETURN",
		"-A NOOK-FWD -i nka+ -d 169.254.0.0/16 -j REJECT --reject-with icmp-admin-prohibited",
		"-A NOOK-FWD -i nka+ -d 10.0.0.0/8 -j REJECT",
		"-A NOOK-FWD -i nkbuild0 -d 172.16.0.0/12 -j REJECT",
		"-A NOOK-FWD -i nka+ -d 203.0.113.0/24 -j REJECT",
		"-A NOOK-IN -i nka+ -j REJECT --reject-with icmp-admin-prohibited",
		"-A NOOK-IN -i nkbuild0 -d 10.0.0.5/32 -j RETURN",
		"COMMIT",
	} {
		if !strings.Contains(v4, want) {
			t.Errorf("IPv4 rules lack %q:\n%s", want, v4)
		}
	}
	// The allow rule for builds precedes the blocks; apps get no allowance.
	if strings.Index(v4, "-i nkbuild0 -d 10.0.0.5/32 -j RETURN") > strings.Index(v4, "-j REJECT") {
		t.Error("the build allowance comes after a REJECT")
	}
	if strings.Contains(v4, "-i nka+ -d 10.0.0.5/32 -j RETURN") || strings.Contains(v4, "fd00") || strings.Contains(v6, "10.0.0.5") {
		t.Errorf("rules mix families or allow apps:\n%s\n%s", v4, v6)
	}
	for _, want := range []string{
		"-A NOOK-FWD -i nka+ -d fc00::/7 -j REJECT --reject-with icmp6-adm-prohibited",
		"-A NOOK-FWD -i nka+ -d fe80::/10 -j REJECT",
		"-A NOOK-FWD -i nkbuild0 -d fd00::5/128 -j RETURN",
	} {
		if !strings.Contains(v6, want) {
			t.Errorf("IPv6 rules lack %q:\n%s", want, v6)
		}
	}
	// Without a managed build network only app bridges are filtered.
	s.BuildBridge = ""
	if v4, _ = s.rules(); strings.Contains(v4, "nkbuild0") {
		t.Error("build rules without a build bridge")
	}
}

func TestFirewallSpecFromConfig(t *testing.T) {
	cfg := Config{FirewallChain: "NOOK", BuildSlots: 2, BuildNetwork: defaultBuildNetwork, BuildEgressAllow: []string{"10.1.2.3", "10.9.0.0/16"}}
	spec, err := firewallSpecFor(&cfg)
	if b := buildBridge("builds-test"); len(b) != 15 || !strings.HasPrefix(b, "nkb") || b == buildBridge("other") {
		t.Fatalf("bridge %q", b)
	}
	if err != nil || spec.BuildBridge != "nkbuild0" || len(spec.BuildAllow) != 2 || spec.BuildAllow[0].Bits() != 32 {
		t.Fatalf("spec %+v %v", spec, err)
	}
	cfg.BuildSlots = 0
	if spec, _ = firewallSpecFor(&cfg); spec.BuildBridge != "" {
		t.Fatal("a node without builds filters a build bridge")
	}
	cfg.EgressBlock = []string{"not-an-ip"}
	if _, err := firewallSpecFor(&cfg); err == nil {
		t.Fatal("invalid block list accepted")
	}
}

func TestProbeVerdict(t *testing.T) {
	if probeVerdict(0, "apparmor_restrict_unprivileged_userns=1") != "" {
		t.Fatal("a passing check reported a problem")
	}
	got := probeVerdict(1, "apparmor_restrict_unprivileged_userns=1\n[rootlesskit:parent] error: operation not permitted")
	if !strings.Contains(got, "kernel.apparmor_restrict_unprivileged_userns=0") || !strings.Contains(got, "sysctl") {
		t.Fatalf("AppArmor restriction: %q", got)
	}
	got = probeVerdict(1, "apparmor_restrict_unprivileged_userns=absent\nfork/exec /proc/self/exe: operation not permitted")
	if !strings.Contains(got, "fork/exec /proc/self/exe: operation not permitted") || !strings.Contains(got, "max_user_namespaces") {
		t.Fatalf("other failure: %q", got)
	}
	got = probeVerdict(1, "apparmor_restrict_unprivileged_userns=0\nuser namespace: ok\nunshare: mount('proc','/proc'): Operation not permitted")
	if !strings.Contains(got, "cannot mount /proc for RUN steps") || !strings.Contains(got, "Operation not permitted") {
		t.Fatalf("proc mount failure: %q", got)
	}
}

func TestAppNetworkNames(t *testing.T) {
	name, bridge := appNetwork("nka", "01a21322-6d93-7115-944e-06eaa01f05c0")
	if name != "nook-app-01a21322-6d93-7115-944e-06eaa01f05c0" || bridge != "nka06eaa01f05c0" || len(bridge) > 15 {
		t.Fatalf("%q %q", name, bridge)
	}
}

func validStart() *agentv1.StartInstanceCommand {
	id := "01a21322-6d93-7115-944e-06eaa01f05c0"
	return &agentv1.StartInstanceCommand{
		InstanceId: id, DeploymentId: id, AppId: id, WorkspaceId: id,
		Registry: "registry:5000", Repository: id + "/" + id, ImageDigest: "sha256:" + strings.Repeat("a", 64), RegistryToken: "t",
		Port: 8080, HealthCheckPath: "/healthz", StartupTimeout: durationpb.New(time.Minute),
		MemoryBytes: 64 << 20, CpuMillicores: 100, Env: []*agentv1.EnvVar{{Name: "A", Value: "b"}},
	}
}

func TestValidateStart(t *testing.T) {
	if err := validateStart(validStart()); err != nil {
		t.Fatal(err)
	}
	for name, mutate := range map[string]func(*agentv1.StartInstanceCommand){
		"bad id":         func(c *agentv1.StartInstanceCommand) { c.InstanceId = "../x" },
		"bad digest":     func(c *agentv1.StartInstanceCommand) { c.ImageDigest = "latest" },
		"bad port":       func(c *agentv1.StartInstanceCommand) { c.Port = 0 },
		"bad path":       func(c *agentv1.StartInstanceCommand) { c.HealthCheckPath = "healthz" },
		"no token":       func(c *agentv1.StartInstanceCommand) { c.RegistryToken = "" },
		"tiny memory":    func(c *agentv1.StartInstanceCommand) { c.MemoryBytes = 1 },
		"env with =":     func(c *agentv1.StartInstanceCommand) { c.Env[0].Name = "A=B" },
		"env with nul":   func(c *agentv1.StartInstanceCommand) { c.Env[0].Value = "a\x00b" },
		"bad repository": func(c *agentv1.StartInstanceCommand) { c.Repository = "UPPER" },
	} {
		c := validStart()
		mutate(c)
		if validateStart(c) == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestLogBatcherSplitsLinesAndEnforcesTheLimit(t *testing.T) {
	out := newOutbox()
	b := &logBatcher{id: "s", outbox: out, limit: 30}
	w := b.writer("stderr")
	if _, err := w.Write([]byte("2026-01-02T03:04:05.000000006Z hello\n2026-01-02T03:04:06Z wor")); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Write([]byte("ld\n")); err != nil {
		t.Fatal(err)
	}
	b.flush()
	msgs := out.take()
	if len(msgs) != 1 {
		t.Fatalf("%d messages", len(msgs))
	}
	lines := msgs[0].GetAppLog().GetLines()
	if len(lines) != 2 || lines[0].GetText() != "hello" || lines[1].GetText() != "world" || lines[0].GetStream() != "stderr" ||
		lines[0].GetTime().AsTime().Nanosecond() != 6 {
		t.Fatalf("lines %v", lines)
	}
	if _, err := w.Write([]byte("x " + strings.Repeat("y", 40) + "\n")); err == nil {
		t.Fatal("the byte limit was not enforced")
	}
}

func TestProxyConfig(t *testing.T) {
	if (proxyConfig{}).env("registry") != nil || (proxyConfig{}).buildArgs() != nil {
		t.Fatal("no proxy must add nothing")
	}
	p := proxyConfig{HTTP: "proxy:3128", HTTPS: "http://proxy:3128", NoProxy: "internal"}
	env := strings.Join(p.env("registry"), " ")
	if !strings.Contains(env, "HTTP_PROXY=http://proxy:3128") || !strings.Contains(env, "NO_PROXY=localhost,127.0.0.1,registry,internal") {
		t.Fatalf("env %s", env)
	}
	if args := strings.Join(p.buildArgs(), " "); !strings.Contains(args, "--opt build-arg:HTTPS_PROXY=http://proxy:3128") {
		t.Fatalf("build args %s", args)
	}
	if registryHost("registry:5000") != "registry" || registryHost("registry") != "registry" {
		t.Fatal("registryHost")
	}
}

func TestBuildHosts(t *testing.T) {
	pairs, err := parseBuildHosts([]string{"registry=10.0.0.5", " mirror.internal=fd00::1 "})
	if err != nil {
		t.Fatal(err)
	}
	h := buildHosts(pairs)
	if got := strings.Join(h.extraHosts(), " "); got != "registry:10.0.0.5 mirror.internal:fd00::1" {
		t.Fatalf("extra hosts %q", got)
	}
	if got := strings.Join(h.buildOpts(), " "); got != "--opt add-hosts=registry=10.0.0.5,mirror.internal=fd00::1" {
		t.Fatalf("build opts %q", got)
	}
	if buildHosts(nil).buildOpts() != nil {
		t.Fatal("no hosts must add no options")
	}
	for _, bad := range []string{"registry", "=10.0.0.5", "reg istry=10.0.0.5", "registry=10.0.0.300"} {
		if _, err := parseBuildHosts([]string{bad}); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestRestoreRestartCounts(t *testing.T) {
	m := &instances{m: map[string]*instance{
		"adopted": {id: "adopted", restarts: 1, adopted: true},
		"fresh":   {id: "fresh", restarts: 2},
	}}
	known := []*agentv1.KnownInstance{{InstanceId: "adopted", RestartCount: 4}, {InstanceId: "fresh", RestartCount: 2}, {InstanceId: "gone", RestartCount: 9}}
	m.restore(known)
	m.restore(known) // a reconnect must not add it twice
	if m.m["adopted"].restarts != 5 || m.m["fresh"].restarts != 2 {
		t.Fatalf("restarts: adopted %d, fresh %d", m.m["adopted"].restarts, m.m["fresh"].restarts)
	}
}

func TestGatewayOnlyRules(t *testing.T) {
	s := firewallSpec{Chain: "NOOK", AppBridge: "nka", Gateways: []netip.Prefix{netip.MustParsePrefix("10.0.0.7/32")}}
	v4, v6 := s.rules()
	for _, want := range []string{
		"-A NOOK-FWD -o nka+ -m conntrack --ctstate NEW -s 10.0.0.7/32 -j RETURN",
		"-A NOOK-FWD -o nka+ -m conntrack --ctstate NEW -j REJECT --reject-with icmp-admin-prohibited",
	} {
		if !strings.Contains(v4, want) {
			t.Errorf("IPv4 rules lack %q:\n%s", want, v4)
		}
	}
	if strings.Index(v4, "-s 10.0.0.7/32 -j RETURN") > strings.Index(v4, "-o nka+ -m conntrack --ctstate NEW -j REJECT") {
		t.Error("the gateway allowance comes after the reject")
	}
	if !strings.Contains(v6, "-A NOOK-FWD -o nka+ -m conntrack --ctstate NEW -j REJECT --reject-with icmp6-adm-prohibited") || strings.Contains(v6, "10.0.0.7") {
		t.Errorf("IPv6 rules:\n%s", v6)
	}
	s.Gateways = nil
	if v4, _ = s.rules(); strings.Contains(v4, "-o nka+") {
		t.Error("no gateways configured must not restrict app ports")
	}
}

// TestBuildKitUsesTheNodesResolvers: RUN steps get the node's resolvers
// (which the firewall allows) instead of BuildKit's public fallback.
func TestBuildKitUsesTheNodesResolvers(t *testing.T) {
	toml := buildkitdConfig("registry:5000", []netip.Addr{netip.MustParseAddr("169.254.169.254"), netip.MustParseAddr("fd00:ec2::253")})
	for _, want := range []string{
		`[registry."registry:5000"]`, `ca = ["/home/user/.config/buildkit/registry-ca.crt"]`,
		"[dns]\n  nameservers = [\"169.254.169.254\", \"fd00:ec2::253\"]\n",
	} {
		if !strings.Contains(toml, want) {
			t.Errorf("buildkitd.toml lacks %q:\n%s", want, toml)
		}
	}
	if toml = buildkitdConfig("registry:5000", nil); strings.Contains(toml, "[dns]") {
		t.Errorf("a [dns] section without resolvers:\n%s", toml)
	}
}

// TestAppBridgeNamesFitTheirPrefix: every allowed prefix yields a bridge
// name of exactly 15 characters (the Linux limit) that starts with the
// prefix the firewall matches.
func TestAppBridgeNamesFitTheirPrefix(t *testing.T) {
	for _, prefix := range []string{"nka", "nke2e", "nkt0f", "nks9"} {
		if !bridgePrefixPattern.MatchString(prefix) {
			t.Fatalf("%s: rejected", prefix)
		}
		_, bridge := appNetwork(prefix, "01a21322-6d93-7115-944e-06eaa01f05c0")
		if len(bridge) != 15 || !strings.HasPrefix(bridge, prefix) || !strings.HasSuffix(bridge, "05c0") {
			t.Errorf("%s: bridge %q", prefix, bridge)
		}
	}
}
