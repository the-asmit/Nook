#!/bin/sh
# Sets up Nook on one Linux server with Docker, or removes it.
#
# install.sh downloads and verifies a release, unpacks it and runs this
# script from it, so every file here belongs to the version it installs. It
# is safe to run again: secrets are created once, the answers are kept in
# /etc/nook/install.env, and everything else is written afresh.
#
#   setup.sh install [--reconfigure]     install, update or repair
#   setup.sh uninstall [--purge] [--yes] remove Nook (--purge: and its data)
set -eu
umask 022

ETC=/etc/nook
LIB=/usr/local/lib/nook
BIN=/usr/local/bin
UNITS=/etc/systemd/system
SYSCTL=/etc/sysctl.d/60-nook-userns.conf
HERE=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)

# What a person decides. Taken from the environment, then from an earlier
# run, then asked for. Names Nook itself knows keep their meaning.
SETTINGS="NOOK_DASHBOARD_DOMAIN NOOK_APPS_DOMAIN NOOK_ADMIN_EMAIL NOOK_AUTH_METHODS
NOOK_SMTP_HOST NOOK_SMTP_PORT NOOK_SMTP_TLS NOOK_SMTP_USERNAME NOOK_SMTP_PASSWORD NOOK_SMTP_FROM
NOOK_GOOGLE_CLIENT_ID NOOK_GOOGLE_CLIENT_SECRET NOOK_GITHUB_CLIENT_ID NOOK_GITHUB_CLIENT_SECRET
NOOK_OIDC_ISSUER_URL NOOK_OIDC_CLIENT_ID NOOK_OIDC_CLIENT_SECRET NOOK_OIDC_PROVIDER_NAME
NOOK_GATEWAY_ACME_DIRECTORY_URL NOOK_SERVICES_NETWORK"

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() {
	printf 'error: %s\n' "$*" >&2
	exit 1
}

# get NAME: the value of the variable called NAME.
get() { eval "printf '%s' \"\${$1-}\""; }
# put NAME VALUE: sets it.
put() { eval "$1=\$2"; }

have() { command -v "$1" >/dev/null 2>&1; }

# can_ask: whether somebody is there to answer. Standard input is the
# script itself in `curl | sh`, so questions go to the terminal.
can_ask() { [ -z "${NOOK_NONINTERACTIVE-}" ] && (: </dev/tty) 2>/dev/null; }

# envline NAME VALUE: a line that systemd's EnvironmentFile and sh read as
# the same value.
envline() {
	printf '%s="%s"\n' "$1" "$(printf '%s' "$2" | sed 's/[\\"`$]/\\&/g')"
}

# secret BYTES: random hex.
secret() { od -An -v -N "$1" -tx1 /dev/urandom | tr -d ' \n'; }

# write_file PATH MODE OWNER: replaces PATH with standard input, atomically
# and never readable by others in between.
write_file() {
	wf_tmp=$(umask 077 && mktemp "$1.XXXXXX")
	cat >"$wf_tmp"
	chown "$3" "$wf_tmp"
	chmod "$2" "$wf_tmp"
	mv -f "$wf_tmp" "$1"
}

# wait_for SECONDS COMMAND...: runs it every second until it succeeds.
wait_for() {
	wait_left=$1
	shift
	until "$@" >/dev/null 2>&1; do
		wait_left=$((wait_left - 1))
		[ "$wait_left" -gt 0 ] || return 1
		sleep 1
	done
}

compose() { docker compose --project-name nook --env-file "$ETC/services.env" --file "$LIB/compose.yaml" "$@"; }

# as USER COMMAND...: runs it as a service account.
as() {
	as_user=$1
	shift
	runuser -u "$as_user" -- "$@"
}

need_root() { [ "$(id -u)" = 0 ] || die "run this as root (sudo)"; }

# --- Checks before anything changes ---

check_machine() {
	[ "$(uname -s)" = Linux ] || die "a Nook server needs Linux"
	[ -d /run/systemd/system ] || die "this machine does not run systemd, which starts Nook's services"
	for tool in curl runuser getent useradd od sed; do
		have "$tool" || die "$tool is missing; install it and run this again"
	done
	have docker || die "Docker is not installed; install Docker Engine (your distribution's docker.io or docker-ce package) and run this again"
	docker info >/dev/null 2>&1 || die "the Docker engine does not answer; start it (systemctl start docker) and run this again"
	docker compose version >/dev/null 2>&1 || die "the Docker Compose plugin is missing (package docker-compose-plugin or docker-compose-v2)"
	case $(docker info --format '{{.OperatingSystem}} {{.SecurityOptions}}') in
	*"Docker Desktop"*) die "Docker Desktop is not supported for a server; use Docker Engine" ;;
	*rootless*) die "rootless Docker is not supported: Nook's agent sets firewall rules for the containers" ;;
	esac
	getent group docker >/dev/null || die "there is no docker group; create it (groupadd docker) and restart Docker"
	memory=$(awk '/^MemTotal/ {print int($2 / 1024)}' /proc/meminfo)
	[ "$memory" -ge 1800 ] || warn "this server has $memory MB of memory; Nook wants at least 2 GB, and 4 GB to build apps comfortably"
	if [ ! -e "$UNITS/nook-gateway.service" ]; then
		have ss || return 0
		for port in 80 443 3002 9443; do
			[ -z "$(ss -Hltn "sport = :$port")" ] || die "port $port is in use; Nook needs it (find the program with: ss -ltnp 'sport = :$port')"
		done
	fi
}

# --- Settings ---

load_settings() {
	for name in $SETTINGS; do put "given_$name" "$(get "$name")"; done
	if [ -f "$ETC/install.env" ]; then
		# shellcheck disable=SC1091 # written by save_settings
		. "$ETC/install.env"
	fi
	for name in $SETTINGS; do
		given=$(get "given_$name")
		[ -z "$given" ] || put "$name" "$given"
	done
}

save_settings() {
	{
		say "# Written by Nook's installer: the answers it was given. To change one,"
		say "# run the installer again with --reconfigure."
		for name in $SETTINGS; do
			value=$(get "$name")
			[ -z "$value" ] || envline "$name" "$value"
		done
	} | write_file "$ETC/install.env" 600 root:root
}

# read_answer PROMPT HOW: one line from the terminal into $answer; HOW is
# "hidden" for secrets.
read_answer() {
	printf '%s' "$1" >/dev/tty
	if [ "$2" = hidden ]; then
		trap 'stty echo </dev/tty; exit 130' INT TERM
		stty -echo </dev/tty
	fi
	answer=
	IFS= read -r answer </dev/tty || true
	if [ "$2" = hidden ]; then
		stty echo </dev/tty
		trap - INT TERM
		printf '\n' >/dev/tty
	fi
}

# ask NAME CHECK QUESTION [DEFAULT] [hidden]: makes sure NAME has a value
# that CHECK accepts.
ask() {
	name=$1 check=$2 question=$3 default=${4-} how=${5-shown}
	value=$(get "$name")
	if [ -n "$value" ] && [ -z "$reconfigure" ]; then
		problem=$($check "$value") || die "$name: $problem"
		return
	fi
	[ -z "$value" ] || default=$value
	if ! can_ask; then
		[ -n "$default" ] || die "$name is not set, and there is no terminal to ask on; set it in the environment"
		problem=$($check "$default") || die "$name: $problem"
		put "$name" "$default"
		return
	fi
	while :; do
		shown=$default
		if [ "$how" = hidden ] && [ -n "$default" ]; then shown="keep the current one"; fi
		read_answer "$question${shown:+ [$shown]}: " "$how"
		[ -n "$answer" ] || answer=$default
		if problem=$($check "$answer"); then break; fi
		say "  $problem" >/dev/tty
	done
	put "$name" "$answer"
}

matches() { printf '%s\n' "$1" | grep -Eq "$2"; }
one_line() { [ "$(printf '%s' "$1" | wc -l)" -eq 0 ]; }

is_text() {
	if [ -n "$1" ] && one_line "$1"; then return; fi
	say "a value is needed"
	return 1
}
is_domain() {
	if one_line "$1" && [ ${#1} -le 180 ] && matches "$1" '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$'; then return; fi
	say "must be a domain name in lower case, such as nook.example.com"
	return 1
}
is_apps_domain() {
	is_domain "$1" || return 1
	case $NOOK_DASHBOARD_DOMAIN in
	"$1") say "must differ from the dashboard's domain" && return 1 ;;
	"auth.$1" | "storage.$1") say "auth and storage under the apps domain are Nook's own; choose another domain" && return 1 ;;
	esac
}
is_email() {
	if one_line "$1" && matches "$1" '^[^][ ,<>"@]+@[^][ ,<>"@]+\.[^][ ,<>"@]+$'; then return; fi
	say "must be an email address"
	return 1
}
is_port() {
	if matches "$1" '^[0-9]{1,5}$' && [ "$1" -ge 1 ] && [ "$1" -le 65535 ]; then return; fi
	say "must be a port number"
	return 1
}
is_https() {
	if one_line "$1" && matches "$1" '^https://[^ ]+$'; then return; fi
	say "must be an https:// address"
	return 1
}
is_network() {
	if one_line "$1" && matches "$1" '^(10|172|192)\.[0-9]{1,3}\.[0-9]{1,3}$'; then return; fi
	say "must be the first three numbers of a free private network, such as 10.213.47"
	return 1
}
is_methods() {
	is_text "$1" || return 1
	for method in $(printf '%s' "$1" | tr ',' ' '); do
		case $method in
		password | google | github | oidc) ;;
		*) say "must be password, google, github or oidc (several with commas)" && return 1 ;;
		esac
	done
}

# uses METHOD: whether people sign in with it.
uses() { case ",$NOOK_AUTH_METHODS," in *",$1,"*) ;; *) return 1 ;; esac }

ask_settings() {
	if can_ask; then
		say
		say "Nook needs two names in DNS that point at this server: one for the dashboard, and an"
		say "apps domain with a wildcard record (*.<apps domain>), where every app gets an address."
		say
	fi
	ask NOOK_DASHBOARD_DOMAIN is_domain "Dashboard domain (such as nook.example.com)"
	ask NOOK_APPS_DOMAIN is_apps_domain "Apps domain (such as apps.example.com)"
	ask NOOK_ADMIN_EMAIL is_email "Your email address (the first administrator, and the contact for certificates)"
	if can_ask && { [ -z "$(get NOOK_AUTH_METHODS)" ] || [ -n "$reconfigure" ]; }; then
		say
		say "How people sign in: password (email and password; needs an SMTP server to send mail),"
		say "google, github, or oidc (any OpenID Connect provider). Several with commas."
	fi
	ask NOOK_AUTH_METHODS is_methods "Sign-in methods" password
	callback="https://$NOOK_DASHBOARD_DOMAIN/auth/callback"
	visitors="https://auth.$NOOK_APPS_DOMAIN/callback"
	if uses password; then
		ask NOOK_SMTP_HOST is_text "SMTP server"
		ask NOOK_SMTP_PORT is_port "SMTP port" 587
		if [ -z "$(get NOOK_SMTP_TLS)" ] || [ -n "$reconfigure" ]; then
			if [ "$NOOK_SMTP_PORT" = 465 ]; then NOOK_SMTP_TLS=tls; else NOOK_SMTP_TLS=${NOOK_SMTP_TLS:-starttls}; fi
		fi
		if [ "$NOOK_SMTP_TLS" != none ]; then
			ask NOOK_SMTP_USERNAME is_text "SMTP user name"
			ask NOOK_SMTP_PASSWORD is_text "SMTP password" "" hidden
		fi
		ask NOOK_SMTP_FROM is_text "Sender of Nook's emails" "Nook <nook@$NOOK_DASHBOARD_DOMAIN>"
	fi
	if uses google; then
		say "Redirect URIs for the Google OAuth client: $callback/google and $visitors/google"
		ask NOOK_GOOGLE_CLIENT_ID is_text "Google client ID"
		ask NOOK_GOOGLE_CLIENT_SECRET is_text "Google client secret" "" hidden
	fi
	if uses github; then
		say "Callback URLs for the GitHub App: $callback/github and $visitors/github"
		ask NOOK_GITHUB_CLIENT_ID is_text "GitHub client ID"
		ask NOOK_GITHUB_CLIENT_SECRET is_text "GitHub client secret" "" hidden
	fi
	if uses oidc; then
		say "Redirect URIs for the OpenID Connect client: $callback and $visitors"
		ask NOOK_OIDC_ISSUER_URL is_https "Issuer URL"
		ask NOOK_OIDC_CLIENT_ID is_text "Client ID"
		ask NOOK_OIDC_CLIENT_SECRET is_text "Client secret" "" hidden
	fi
	[ -n "$(get NOOK_SERVICES_NETWORK)" ] || NOOK_SERVICES_NETWORK=10.213.47
	problem=$(is_network "$NOOK_SERVICES_NETWORK") || die "NOOK_SERVICES_NETWORK: $problem"
	if [ -n "$(get NOOK_GATEWAY_ACME_DIRECTORY_URL)" ]; then
		problem=$(is_https "$NOOK_GATEWAY_ACME_DIRECTORY_URL") || die "NOOK_GATEWAY_ACME_DIRECTORY_URL: $problem"
	fi
}

# addresses HOST: its IPv4 addresses.
addresses() { getent ahostsv4 "$1" | awk '{print $1}' | sort -u; }

# check_names: the records must exist before the first certificate request:
# failed ones count toward the certificate authority's limits.
check_names() {
	missing=
	for host in "$NOOK_DASHBOARD_DOMAIN" "auth.$NOOK_APPS_DOMAIN" "storage.$NOOK_APPS_DOMAIN"; do
		[ -n "$(addresses "$host")" ] || missing="$missing $host"
	done
	[ -n "$missing" ] || return 0
	say
	say "These names do not resolve yet:$missing"
	say
	say "Create these DNS records with this server's public address, then run the same command"
	say "again (your answers are kept):"
	say
	say "  $NOOK_DASHBOARD_DOMAIN  A  <this server's address>"
	say "  *.$NOOK_APPS_DOMAIN  A  <this server's address>"
	say
	die "waiting for DNS"
}

# --- Installing ---

create_users() {
	for user in nook-server nook-gateway nook-agent; do
		getent passwd "$user" >/dev/null && continue
		useradd --system --user-group --no-create-home --home-dir "/var/lib/$user" --shell /usr/sbin/nologin "$user"
	done
}

install_files() {
	mkdir -p "$LIB"
	# The previous version's files go, so a renamed one does not linger.
	rm -rf /usr/local/lib/nook/registry /usr/local/lib/nook/storage /usr/local/lib/nook/systemd
	for path in setup.sh compose.yaml images.env version registry storage systemd; do
		cp -R "$HERE/$path" "$LIB/"
	done
	chown -R root:root "$LIB"
	chmod -R u=rwX,go=rX "$LIB"
	for program in nook nook-server nook-gateway nook-agent; do
		install -m 755 "$HERE/$program" "$BIN/.$program.new"
		mv -f "$BIN/.$program.new" "$BIN/$program"
	done
	for service in nook-server nook-gateway nook-database nook-agent; do
		install -m 644 "$HERE/systemd/$service.service" "$UNITS/$service.service"
	done
}

# create_secrets: once. Losing them would lock Nook out of its own data, so
# an existing file is only ever added to.
create_secrets() {
	[ -f "$ETC/secrets.env" ] || : | write_file "$ETC/secrets.env" 600 root:root
	# shellcheck disable=SC1091 # written below
	. "$ETC/secrets.env"
	for name in POSTGRES_PASSWORD REDIS_PASSWORD STORAGE_ADMIN_PASSWORD STORAGE_NOOK_SECRET STORAGE_REGISTRY_SECRET \
		STORAGE_DATABASES_SECRET REGISTRY_GC_SECRET GATEWAY_SECRET; do
		[ -z "$(get "$name")" ] || continue
		# 160 bits: MinIO accepts at most 40 characters for a secret key.
		put "$name" "$(secret 20)"
		envline "$name" "$(get "$name")" >>"$ETC/secrets.env"
	done
	if [ ! -f "$ETC/secrets.key" ]; then
		"$BIN/nook-server" secrets init --out "$ETC/secrets.key" >/dev/null
	fi
	chown nook-server:nook-server "$ETC/secrets.key"
	chmod 400 "$ETC/secrets.key"
}

# server_cert DIR NAMES: a certificate of Nook's own CA for a service on
# this machine, valid as long as the CA (ten years). An existing one is
# kept until its last five.
server_cert() {
	as nook-server env NOOK_PKI_CA_PATH=/var/lib/nook-server/pki/ca.pem "$BIN/nook-server" registry-cert \
		--out "/var/lib/nook-server/$1" --names "$2" --valid-for 87600h --renew-before 43800h >/dev/null
}

create_certificates() {
	own=/var/lib/nook-server
	for dir in "$own" "$own/pki" "$own/server-tls" "$own/storage-tls" "$own/registry-tls"; do
		install -d -m 700 -o nook-server -g nook-server "$dir"
	done
	server_cert server-tls 127.0.0.1,localhost
	server_cert storage-tls 127.0.0.1,localhost,storage
	server_cert registry-tls "127.0.0.1,localhost,registry,$docker_address"
	install -d -m 755 "$ETC/ca"
	install -m 644 "$own/server-tls/ca.crt" "$ETC/ca/nook-ca.crt"
	# The storage's image runs as 65532 and wants its own file names.
	install -d -m 700 -o 65532 -g 65532 "$ETC/storage-tls"
	install -m 400 -o 65532 -g 65532 "$own/storage-tls/tls.crt" "$ETC/storage-tls/public.crt"
	install -m 400 -o 65532 -g 65532 "$own/storage-tls/tls.key" "$ETC/storage-tls/private.key"
	# The registry's container runs as nook-server but sees only these.
	install -d -m 700 -o nook-server -g nook-server "$ETC/registry-tls"
	for file in tls.crt tls.key ca.crt token-ca.crt; do
		install -m 400 -o nook-server -g nook-server "$own/registry-tls/$file" "$ETC/registry-tls/$file"
	done
}

config_header() {
	say "# Written by Nook's installer and replaced when it runs again. Put your own"
	say "# settings in $ETC/$1.local.env, which it never touches."
}

write_config() {
	# shellcheck disable=SC1091 # part of the release
	. "$LIB/images.env"
	registry_address=$NOOK_SERVICES_NETWORK.10
	redis="redis://:$REDIS_PASSWORD@127.0.0.1:16379/0"
	storage="storage.$NOOK_APPS_DOMAIN"
	{
		envline POSTGRES_PASSWORD "$POSTGRES_PASSWORD"
		envline REDIS_PASSWORD "$REDIS_PASSWORD"
		envline STORAGE_ADMIN_PASSWORD "$STORAGE_ADMIN_PASSWORD"
		envline STORAGE_REGISTRY_SECRET "$STORAGE_REGISTRY_SECRET"
		envline REGISTRY_GC_SECRET "$REGISTRY_GC_SECRET"
		envline REGISTRY_USER "$(id -u nook-server):$(id -g nook-server)"
		envline REGISTRY_ADDRESS "$registry_address"
		envline SERVICES_SUBNET "$NOOK_SERVICES_NETWORK.0/24"
		envline DOCKER_ADDRESS "$docker_address"
	} | write_file "$ETC/services.env" 600 root:root

	{
		config_header server
		envline NOOK_ENV production
		envline NOOK_PUBLIC_URL "https://$NOOK_DASHBOARD_DOMAIN"
		envline NOOK_APPS_BASE_URL "https://$NOOK_APPS_DOMAIN"
		envline NOOK_HTTP_ADDR 127.0.0.1:3002
		envline NOOK_HTTP_TLS_CERT_PATH /var/lib/nook-server/server-tls/tls.crt
		envline NOOK_HTTP_TLS_KEY_PATH /var/lib/nook-server/server-tls/tls.key
		envline NOOK_HTTP_TRUSTED_PROXIES 127.0.0.1/32
		envline SSL_CERT_DIR "$ETC/ca"
		# Postgres and Redis are on this machine's loopback.
		envline NOOK_ALLOW_PLAINTEXT_INTERNAL true
		envline NOOK_POSTGRES_URL "postgres://nook:$POSTGRES_PASSWORD@127.0.0.1:15432/nook?sslmode=disable"
		envline NOOK_REDIS_URL "$redis"
		envline NOOK_GRPC_ADDR 127.0.0.1:9443
		envline NOOK_GRPC_PUBLIC_ADDR 127.0.0.1:9443
		envline NOOK_PKI_CA_PATH /var/lib/nook-server/pki/ca.pem
		envline NOOK_SECRETS_KEY_FILE "$ETC/secrets.key"
		envline NOOK_GATEWAY_SECRET "$GATEWAY_SECRET"
		envline NOOK_BOOTSTRAP_ADMIN_EMAILS "$NOOK_ADMIN_EMAIL"
		envline NOOK_AUTH_METHODS "$NOOK_AUTH_METHODS"
		for name in $SETTINGS; do
			case $name in NOOK_SMTP_* | NOOK_GOOGLE_* | NOOK_GITHUB_* | NOOK_OIDC_*)
				value=$(get "$name")
				[ -z "$value" ] || envline "$name" "$value"
				;;
			esac
		done
		envline NOOK_S3_ENDPOINT https://127.0.0.1:19000
		envline NOOK_S3_PRESIGN_ENDPOINT "https://$storage"
		envline NOOK_S3_BUCKET nook
		envline NOOK_S3_ACCESS_KEY_ID nook-storage
		envline NOOK_S3_SECRET_ACCESS_KEY "$STORAGE_NOOK_SECRET"
		envline NOOK_REGISTRY_ADDR registry:15000
		envline NOOK_REGISTRY_URL "https://$docker_address:15000"
		envline NOOK_REGISTRY_GC_SECRET "$REGISTRY_GC_SECRET"
		envline NOOK_APPDB_IMAGE "$NOOK_POSTGRES_IMAGE"
		envline NOOK_APPDB_BACKUP_BUCKET nook-databases
		envline NOOK_APPDB_S3_ENDPOINT "https://$storage"
		envline NOOK_APPDB_S3_ACCESS_KEY_ID nook-databases
		envline NOOK_APPDB_S3_SECRET_ACCESS_KEY "$STORAGE_DATABASES_SECRET"
	} | write_file "$ETC/server.env" 600 root:root

	{
		config_header gateway
		envline NOOK_ENV production
		envline NOOK_APPS_BASE_URL "https://$NOOK_APPS_DOMAIN"
		envline NOOK_GATEWAY_CONTROL_PLANE_URL https://127.0.0.1:3002
		envline SSL_CERT_DIR "$ETC/ca"
		envline NOOK_ALLOW_PLAINTEXT_INTERNAL true
		envline NOOK_REDIS_URL "$redis"
		envline NOOK_GATEWAY_SECRET "$GATEWAY_SECRET"
		envline NOOK_GATEWAY_TLS_MODE acme
		envline NOOK_GATEWAY_ACME_EMAIL "$NOOK_ADMIN_EMAIL"
		if [ -n "$(get NOOK_GATEWAY_ACME_DIRECTORY_URL)" ]; then
			envline NOOK_GATEWAY_ACME_DIRECTORY_URL "$NOOK_GATEWAY_ACME_DIRECTORY_URL"
		fi
		# The dashboard, and of the storage only what presigned URLs and
		# database backups use.
		envline NOOK_GATEWAY_SITES "$NOOK_DASHBOARD_DOMAIN=https://127.0.0.1:3002,$storage/nook=https://127.0.0.1:19000,$storage/nook-databases=https://127.0.0.1:19000"
	} | write_file "$ETC/gateway.env" 600 root:root

	{
		config_header agent
		# Apps are published on loopback, where the gateway reaches them.
		envline NOOK_AGENT_ADVERTISE_ADDR 127.0.0.1
		envline NOOK_AGENT_GATEWAY_ADDRS 127.0.0.1/32
		envline NOOK_AGENT_REGISTRY_PULL_ADDR "$docker_address:15000"
		envline NOOK_AGENT_BUILD_HOSTS "registry=$docker_address"
		envline NOOK_AGENT_BUILD_EGRESS_ALLOW "$registry_address"
		# Containers reach the database server at Docker's bridge address.
		envline NOOK_AGENT_DB_ADDR "$docker_address"
		envline NOOK_AGENT_DB_PUBLISH_ADDR "$docker_address"
		envline NOOK_AGENT_DB_CLIENT_ADDRS "$docker_address/32"
		# Its backups go to the storage through the gateway, on this machine.
		envline NOOK_AGENT_DB_EGRESS_ALLOW "$(addresses "$storage" | paste -sd, -)"
	} | write_file "$ETC/agent.env" 600 root:root
}

# allow_builds: builds run without root, which needs user namespaces;
# Ubuntu 23.10 and later refuse them to ordinary programs.
allow_builds() {
	restricted=/proc/sys/kernel/apparmor_restrict_unprivileged_userns
	[ -r "$restricted" ] && [ "$(cat "$restricted")" = 1 ] || return 0
	say "Allowing unprivileged user namespaces, which builds need ($SYSCTL)."
	{
		say "# Nook builds images without root, in user namespaces."
		say "kernel.apparmor_restrict_unprivileged_userns=0"
	} | write_file "$SYSCTL" 644 root:root
	sysctl -q -p "$SYSCTL"
}

pull_images() {
	compose --profile setup pull --quiet
	docker image inspect "$NOOK_POSTGRES_IMAGE" >/dev/null 2>&1 || docker pull --quiet "$NOOK_POSTGRES_IMAGE" >/dev/null ||
		die "could not pull $NOOK_POSTGRES_IMAGE"
}

storage_admin() { compose run --rm --no-deps -T storage-admin "$@"; }

# storage_account USER BUCKET SECRET: an account that reaches one bucket.
storage_account() {
	storage_admin admin policy create nook "$2" "/policies/$2.json" </dev/null >/dev/null
	# On standard input, so the secret is on no command line.
	printf '%s\n%s\n' "$1" "$3" | storage_admin admin user add nook >/dev/null
	# Attaching a policy a second time is an error.
	storage_admin admin user info nook "$1" </dev/null | grep -Eq "^PolicyName: *$2\$" ||
		storage_admin admin policy attach nook "$2" --user "$1" </dev/null >/dev/null
}

start_services() {
	compose up --detach --wait --wait-timeout 180 postgres redis storage || {
		compose ps >&2
		die "a service did not start; see: docker compose -p nook logs"
	}
	storage_admin mb --ignore-existing nook/nook nook/nook-registry nook/nook-databases </dev/null >/dev/null
	storage_account nook-storage nook "$STORAGE_NOOK_SECRET"
	storage_account nook-registry nook-registry "$STORAGE_REGISTRY_SECRET"
	storage_account nook-databases nook-databases "$STORAGE_DATABASES_SECRET"
	compose up --detach --wait --wait-timeout 120 registry registry-gc ||
		die "the registry did not start; see: docker compose -p nook logs registry"
}

local_curl() { curl -fsS --max-time 5 --cacert "$ETC/ca/nook-ca.crt" "$@"; }

restart_service() {
	systemctl enable --quiet "$1"
	systemctl restart "$1"
}

not_ready() {
	journalctl -u "$1" -n 20 --no-pager -o cat >&2 || true
	die "$1 did not become ready; its log: journalctl -u $1"
}

start_nook() {
	systemctl daemon-reload
	restart_service nook-server
	wait_for 120 local_curl https://127.0.0.1:3002/readyz || not_ready nook-server
	restart_service nook-gateway
	wait_for 60 local_curl http://127.0.0.1:9102/readyz || not_ready nook-gateway
	systemctl enable --quiet --now nook-database
}

# identity_expired: a node that was off for more than a week has a
# certificate the control plane no longer accepts; joining again keeps it
# the same node.
identity_expired() {
	have openssl && ! openssl x509 -in /var/lib/nook-agent/node.pem -noout -checkend 300 >/dev/null 2>&1
}

join_node() {
	join=$(
		set -a
		# shellcheck disable=SC1091 # written by write_config
		. "$ETC/server.env"
		as nook-server "$BIN/nook-server" join-token
	) || die "could not create a join token"
	NOOK_JOIN_TOKEN=$(printf '%s\n' "$join" | sed -n 's/^NOOK_JOIN_TOKEN=//p')
	export NOOK_JOIN_TOKEN
	joined=$(as nook-agent "$BIN/nook-agent" join --state-dir /var/lib/nook-agent --server 127.0.0.1:9443 \
		--ca-hash "$(printf '%s\n' "$join" | sed -n 's/^NOOK_JOIN_CA_HASH=//p')" 2>&1) || {
		say "$joined" >&2
		die "this server could not join as a node"
	}
	unset NOOK_JOIN_TOKEN
}

start_agent() {
	install -d -m 700 -o nook-agent -g nook-agent /var/lib/nook-agent
	if [ ! -f /var/lib/nook-agent/state.json ] || identity_expired; then
		systemctl stop nook-agent 2>/dev/null || true
		join_node
	fi
	restart_service nook-agent
	# The first start pulls the images builds and the firewall use.
	wait_for 300 local_curl http://127.0.0.1:9101/readyz || not_ready nook-agent
}

# check_public: opens the addresses the way everybody else will. The first
# request also fetches the certificates.
check_public() {
	unreachable=
	for url in "https://$NOOK_DASHBOARD_DOMAIN/healthz" "https://auth.$NOOK_APPS_DOMAIN/" "https://storage.$NOOK_APPS_DOMAIN/nook/"; do
		# Any answer over a valid certificate counts.
		wait_for 20 curl -sS --max-time 20 -o /dev/null "$url" || unreachable="$unreachable $url"
	done
	[ -n "$unreachable" ] || return 0
	warn "these addresses do not answer yet:$unreachable"
	{
		say "Check that both DNS records point at this server and that ports 80 and 443 are open in"
		say "its firewall and at your provider. Nook fetches the certificates by itself once they are;"
		say "the gateway's log says what went wrong: journalctl -u nook-gateway"
	} >&2
}

# newest A B: the later version. sort puts "~" before the end of a line,
# as v0.2.0-rc.1 comes before v0.2.0.
newest() { printf '%s\n%s\n' "$1" "$2" | sed 's/-/~/' | sort -V | tail -n 1 | sed 's/~/-/'; }

# check_version: the database only migrates forward.
check_version() {
	version=$(cat "$HERE/version")
	[ -f "$LIB/version" ] || return 0
	installed=$(cat "$LIB/version")
	if [ "$installed" != "$version" ] && [ "$(newest "$installed" "$version")" = "$installed" ]; then
		die "Nook $installed is installed; going back to $version is not supported"
	fi
	say "Nook $installed is installed; continuing with $version."
}

do_install() {
	need_root
	check_machine
	check_version
	load_settings
	ask_settings
	install -d -m 755 "$ETC"
	save_settings
	check_names
	docker_address=$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null) || docker_address=
	[ -n "$docker_address" ] || die "Docker's default bridge network is turned off; Nook needs it for containers to reach the registry"

	step "Installing the programs and their configuration"
	create_users
	install_files
	create_secrets
	create_certificates
	write_config
	allow_builds
	step "Starting PostgreSQL, Redis, the storage and the registry (the first time, this downloads their images)"
	pull_images
	start_services
	step "Starting Nook"
	start_nook
	step "Connecting this server as a node"
	start_agent
	step "Checking the public addresses"
	check_public

	say
	say "Nook $version is running."
	say
	say "  Dashboard:        https://$NOOK_DASHBOARD_DOMAIN"
	if uses password; then
		say "  Administrator:    create the account $NOOK_ADMIN_EMAIL at https://$NOOK_DASHBOARD_DOMAIN/signup"
	else
		say "  Administrator:    sign in as $NOOK_ADMIN_EMAIL"
	fi
	say "  In a terminal:    nook login https://$NOOK_DASHBOARD_DOMAIN"
	say
	say "Keep a copy of $ETC somewhere safe: without $ETC/secrets.key, Nook's stored secrets and"
	say "database backups cannot be read."
}

# --- Removing ---

confirm_purge() {
	[ -z "$yes" ] || return 0
	can_ask || die "--purge deletes every app, database and backup; confirm it with --yes"
	say "This deletes every app, app database, backup, user and setting of Nook on this server."
	read_answer 'Type "delete nook" to go on: ' shown
	[ "$answer" = "delete nook" ] || die "nothing was removed"
}

# each_id COMMAND... : runs COMMAND with the IDs on standard input as its
# last arguments; does nothing without any.
each_id() {
	ids=$(cat)
	[ -n "$ids" ] || return 0
	# shellcheck disable=SC2086 # one ID per word
	"$@" $ids >/dev/null
}

stop_nook() {
	# The agent first, so it does not start again what stops here.
	systemctl disable --quiet --now nook-agent 2>/dev/null || true
	node=$(sed -n 's/.*"node_id": *"\([0-9a-f-]*\)".*/\1/p' /var/lib/nook-agent/state.json 2>/dev/null) || node=
	if [ -n "$node" ]; then
		docker ps -aq --filter "label=nook.build.node=$node" | each_id docker rm -f -v
		docker ps -aq --filter label=nook.instance --filter "label=nook.node=$node" | each_id docker rm -f -v
		# The database server gets time to archive its last changes, while
		# the storage still runs. It stays, stopped: its volume is data.
		docker ps -q --filter label=nook.database --filter "label=nook.node=$node" | each_id docker stop -t 120
	fi
	if [ -x "$BIN/nook-agent" ] && [ -f "$ETC/agent.env" ]; then
		(
			set -a
			# shellcheck disable=SC1091 # written by write_config
			. "$ETC/agent.env"
			"$BIN/nook-agent" firewall remove
		) || warn "could not remove the firewall rules; restarting the server clears them"
	fi
	for service in nook-database nook-gateway nook-server; do systemctl disable --quiet --now "$service" 2>/dev/null || true; done
	if [ -f "$LIB/compose.yaml" ] && [ -f "$ETC/services.env" ]; then
		if [ -n "$purge" ]; then
			compose --profile setup down --volumes --timeout 60
		else
			compose --profile setup down --timeout 60
		fi
	fi
}

purge_data() {
	if [ -n "$node" ]; then
		docker ps -aq --filter "label=nook.node=$node" | each_id docker rm -f -v
	fi
	docker volume ls -q --filter name=^nook-db- | each_id docker volume rm
	docker network ls -q --filter label=nook.managed=true | each_id docker network rm
	docker images --format '{{.Repository}}:{{.Tag}}' | { grep '^registry:15000/' || true; } | each_id docker rmi -f
	rm -rf /etc/nook /var/lib/nook-server /var/lib/nook-gateway /var/lib/nook-agent
	for user in nook-server nook-gateway nook-agent; do userdel "$user" 2>/dev/null || true; done
}

do_uninstall() {
	need_root
	[ -d "$LIB" ] || [ -d "$ETC" ] || die "Nook is not installed here"
	[ -z "$purge" ] || confirm_purge
	step "Stopping Nook"
	stop_nook
	step "Removing the programs"
	rm -f /etc/systemd/system/nook-server.service /etc/systemd/system/nook-gateway.service \
		/etc/systemd/system/nook-database.service /etc/systemd/system/nook-agent.service
	systemctl daemon-reload
	[ -z "$purge" ] || purge_data
	if [ -f "$SYSCTL" ]; then
		rm -f /etc/sysctl.d/60-nook-userns.conf
		sysctl -q kernel.apparmor_restrict_unprivileged_userns=1 || true
	fi
	rm -f /usr/local/bin/nook /usr/local/bin/nook-server /usr/local/bin/nook-gateway /usr/local/bin/nook-agent
	rm -rf /usr/local/lib/nook
	say
	if [ -n "$purge" ]; then
		say "Nook and its data are gone. The service images Docker downloaded stay; docker image prune -a removes them."
	else
		say "Nook is removed. Its data is kept in $ETC, /var/lib/nook-server, /var/lib/nook-agent and Docker's"
		say "volumes. Installing again picks it up; --uninstall --purge deletes it."
	fi
}

command=${1-}
[ $# -eq 0 ] || shift
reconfigure='' purge='' yes=''
for arg in "$@"; do
	case $arg in
	--reconfigure) reconfigure=1 ;;
	--purge) purge=1 ;;
	--yes) yes=1 ;;
	*) die "unknown option $arg" ;;
	esac
done
case $command in
install) do_install ;;
uninstall) do_uninstall ;;
*) die "usage: setup.sh install [--reconfigure] | uninstall [--purge] [--yes]" ;;
esac
