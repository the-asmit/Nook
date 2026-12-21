#!/bin/sh
# Installs Nook:
#
#   curl -fsSL @SITE_URL@/install.sh | sh
#
# On a Linux server with Docker it sets up all of Nook; it is safe to run
# again, to update or repair it. With --cli, and on macOS, it installs only
# the nook command.
#
# It downloads a release from GitHub, checks it against the release's
# checksums (and, where cosign is installed, the signature on those), and
# runs the setup script inside. Options: see usage below, or --help.
set -eu

SITE_URL='@SITE_URL@'
REPOSITORY='@REPOSITORY@'

usage() {
	cat <<TEXT
Installs Nook on this machine.

  curl -fsSL $SITE_URL/install.sh | sh
  curl -fsSL $SITE_URL/install.sh | sh -s -- [options]

Options:
  --version VERSION  install this version (default: the latest release)
  --cli              install only the nook command (the default on macOS)
  --reconfigure      ask every question again
  --uninstall        remove Nook and keep its data
  --purge            with --uninstall: also delete all of its data
  --yes              with --purge: do not ask for confirmation
  --help             show this text

A server's settings can come from the environment instead of questions:
  NOOK_DASHBOARD_DOMAIN, NOOK_APPS_DOMAIN, NOOK_ADMIN_EMAIL, NOOK_AUTH_METHODS and
  the settings of the sign-in method (NOOK_SMTP_*, NOOK_GOOGLE_*, NOOK_GITHUB_*, NOOK_OIDC_*).
  NOOK_NONINTERACTIVE=1 never asks and fails when one is missing.

Documentation: $SITE_URL/docs/installation/
TEXT
}

die() {
	printf 'error: %s\n' "$*" >&2
	exit 1
}
say() { printf '%s\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }

# fetch URL FILE: downloads over HTTPS, following redirects only to HTTPS.
# A mirror named with NOOK_DOWNLOAD_URL may use plain http.
fetch() {
	curl --proto "$protocols" --proto-redir "$protocols" -fsSL --retry 3 --connect-timeout 15 -o "$2" "$1"
}

# latest_version: the newest release, read from where GitHub redirects its
# "latest" page.
latest_version() {
	latest=$(curl --proto '=https' -fsSLI --retry 3 --connect-timeout 15 -o /dev/null -w '%{url_effective}' "https://github.com/$REPOSITORY/releases/latest") ||
		die "could not reach GitHub to find the latest release"
	case $latest in
	*/releases/tag/v*) printf '%s' "${latest##*/tag/}" ;;
	*) die "$REPOSITORY has no release yet; name one with --version" ;;
	esac
}

sha256_of() {
	if have sha256sum; then
		sha256sum "$1" | cut -d' ' -f1
	elif have shasum; then
		shasum -a 256 "$1" | cut -d' ' -f1
	else
		die "neither sha256sum nor shasum is installed"
	fi
}

# verify FILE: the file must match its line in the release's checksums.
verify() {
	expected=$(awk -v name="$1" '$2 == name {print $1}' "$work/checksums.txt")
	[ -n "$expected" ] || die "the release's checksums do not list $1"
	[ "$(sha256_of "$work/$1")" = "$expected" ] || die "$1 does not match its checksum; it is damaged or was changed. Nothing was installed"
}

# verify_signature: the checksums were signed by this repository's release
# workflow. Without cosign they are only as trustworthy as the download.
verify_signature() {
	have cosign || return 0
	fetch "$base/$checksums.sigstore.json" "$work/checksums.sigstore.json" || die "could not download the signature of $checksums"
	cosign verify-blob --bundle "$work/checksums.sigstore.json" \
		--certificate-oidc-issuer https://token.actions.githubusercontent.com \
		--certificate-identity-regexp "^https://github.com/(?i:$REPOSITORY)/\.github/workflows/release\.yml@refs/tags/v" \
		"$work/checksums.txt" >/dev/null 2>&1 || die "the signature of $checksums is not valid. Nothing was installed"
	say "The signature is valid."
}

# as_root COMMAND...: runs it as root, through sudo when needed.
as_root() {
	if [ "$(id -u)" = 0 ]; then
		"$@"
	elif have sudo; then
		# sudo drops the environment; hand over the settings by name (values
		# such as passwords must not be on the command line).
		settings=$(env | sed -n 's/^\(NOOK_[A-Z0-9_]*\)=.*/\1/p' | paste -sd, -)
		sudo ${settings:+--preserve-env="$settings"} "$@"
	else
		die "this needs root; run it as root or install sudo"
	fi
}

uninstall() {
	setup=/usr/local/lib/nook/setup.sh
	if [ -f "$setup" ]; then
		as_root sh "$setup" uninstall ${purge:+--purge} ${yes:+--yes}
	elif [ -d /etc/nook ]; then
		[ -n "$purge" ] || die "Nook is already removed; its data is still in /etc/nook, /var/lib/nook-* and Docker's nook volumes"
		die "Nook's programs are already gone; install it again, then uninstall with --purge to delete the data"
	elif [ -f /usr/local/bin/nook ]; then
		as_root rm -f /usr/local/bin/nook
		say "Removed the nook command."
	else
		die "Nook is not installed here"
	fi
}

# main holds everything, so a download cut off halfway runs nothing.
main() {
	version='' only_cli='' action=install reconfigure='' purge='' yes=''
	while [ $# -gt 0 ]; do
		case $1 in
		--version)
			[ $# -ge 2 ] || die "--version needs a version, such as v0.1.0"
			version=$2
			shift
			;;
		--version=*) version=${1#*=} ;;
		--cli) only_cli=1 ;;
		--reconfigure) reconfigure=1 ;;
		--uninstall) action=uninstall ;;
		--purge) purge=1 ;;
		--yes) yes=1 ;;
		--help | -h)
			usage
			return
			;;
		*) die "unknown option $1 (see --help)" ;;
		esac
		shift
	done
	if [ "$action" = uninstall ]; then
		uninstall
		return
	fi
	[ -z "$purge" ] || die "--purge only goes with --uninstall"

	for tool in curl tar awk sed mktemp paste; do have "$tool" || die "$tool is not installed"; done
	case $(uname -s) in
	Linux) os=linux ;;
	Darwin) os=darwin only_cli=1 ;;
	*) die "there is no installer for $(uname -s); on Windows, download the nook command from https://github.com/$REPOSITORY/releases" ;;
	esac
	case $(uname -m) in
	x86_64 | amd64) arch=amd64 ;;
	aarch64 | arm64) arch=arm64 ;;
	*) die "Nook runs on amd64 and arm64, not on $(uname -m)" ;;
	esac

	protocols='=https'
	if [ -n "${NOOK_DOWNLOAD_URL-}" ]; then
		[ -n "$version" ] || die "NOOK_DOWNLOAD_URL needs --version"
		case $NOOK_DOWNLOAD_URL in http://*) protocols='=http,https' ;; esac
	fi
	[ -n "$version" ] || version=$(latest_version)
	number=${version#v}
	printf '%s\n' "$number" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+([.+-][0-9A-Za-z.+-]+)?$' || die "$version is not a version such as v0.1.0"
	base=${NOOK_DOWNLOAD_URL:-https://github.com/$REPOSITORY/releases/download}/v$number

	if [ -n "$only_cli" ]; then package=nook; else package=nook-server; fi
	archive=${package}_${number}_${os}_${arch}.tar.gz
	checksums=nook_${number}_checksums.txt

	work=$(mktemp -d "${TMPDIR:-/tmp}/nook-install.XXXXXX")
	trap 'rm -rf "${work:?}"' EXIT
	trap 'exit 130' INT TERM
	say "Downloading Nook $number for $os/$arch."
	fetch "$base/$checksums" "$work/checksums.txt" || die "there is no release $version (could not download $base/$checksums)"
	verify_signature
	fetch "$base/$archive" "$work/$archive" || die "could not download $base/$archive"
	verify "$archive"
	say "The checksum matches."
	mkdir "$work/release"
	tar -xzf "$work/$archive" -C "$work/release" --no-same-owner 2>/dev/null || tar -xzf "$work/$archive" -C "$work/release"

	if [ -n "$only_cli" ]; then
		as_root mkdir -p /usr/local/bin
		as_root install -m 755 "$work/release/nook" /usr/local/bin/nook
		say "Installed $(/usr/local/bin/nook version | head -n 1) as /usr/local/bin/nook."
		say "Next: nook login <your dashboard's address>"
		return
	fi
	as_root sh "$work/release/setup.sh" install ${reconfigure:+--reconfigure}
}

main "$@"
