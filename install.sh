#!/usr/bin/env bash
#
# Install or update Birdy next to BirdNET-Pi.
#
#   curl -fsSL https://raw.githubusercontent.com/ideabake/birdy-pi/main/install.sh | bash
#
# What it does, all inside ~/birdy (plus one systemd unit):
#   ~/birdy/runtime/node   Node.js 24, private to Birdy (nothing is installed system-wide)
#   ~/birdy/app            the release (replaced on every update)
#   ~/birdy/data           your settings and Birdy's own data (never touched by an update)
#   ~/birdy/bin/birdy      update | status | logs | restart | uninstall
#   ~/birdy/bin/birdy-run  what the service starts (goes back a version if an update won't start)
#   /etc/systemd/system/birdy.service
# It never writes inside ~/BirdNET-Pi or ~/BirdSongs.
#
# Options (environment):
#   BIRDY_REPO                the GitHub repository to install from (default ideabake/birdy-pi)
#   BIRDY_TOKEN               a read-only token, only if that repository is private
#   BIRDY_PORT                default 3001
#   BIRDY_BUNDLE              install this release tarball instead of downloading one
#   BIRDY_NO_SERVICE=1        don't install or start the systemd service
#   BIRDY_FORCE=1             reinstall even if this version is already installed
#   BIRDY_TEST=1              skip the Raspberry Pi checks and the Node download (development)

set -euo pipefail

BIRDY_HOME="${BIRDY_HOME:-$HOME/birdy}"
[ -n "$BIRDY_HOME" ] && [ "$BIRDY_HOME" != "/" ] || { echo "BIRDY_HOME is not usable"; exit 1; }
PORT="${BIRDY_PORT:-3001}"
DEFAULT_REPO="ideabake/birdy-pi"
NODE_MAJOR=24
ASSET="birdy-linux-arm64.tar.gz"

say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
note() { printf '  %s\n' "$*"; }
die()  { printf '\n\033[1mBirdy could not be installed:\033[0m %s\n' "$*" >&2; exit 1; }

# Keep what a previous install was told
if [ -z "${BIRDY_REPO:-}" ] && [ -f "$BIRDY_HOME/.repo" ]; then BIRDY_REPO="$(cat "$BIRDY_HOME/.repo")"; fi
if [ -z "${BIRDY_TOKEN:-}" ] && [ -f "$BIRDY_HOME/.token" ]; then BIRDY_TOKEN="$(cat "$BIRDY_HOME/.token")"; fi
if [ -z "${BIRDY_PORT:-}" ] && [ -f "$BIRDY_HOME/.port" ]; then PORT="$(cat "$BIRDY_HOME/.port")"; fi
BIRDY_REPO="${BIRDY_REPO:-$DEFAULT_REPO}"
BIRDY_TOKEN="${BIRDY_TOKEN:-}"

# ---------------------------------------------------------------- checks
say "Checking this machine"
[ "$(id -u)" -ne 0 ] || die "run this as your normal user (the one BirdNET-Pi runs as), not root."

if [ -z "${BIRDY_TEST:-}" ]; then
  [ "$(uname -s)" = "Linux" ] || die "this installer is for the Raspberry Pi that runs BirdNET-Pi."
  [ "$(uname -m)" = "aarch64" ] || die "Birdy needs a 64-bit Raspberry Pi OS (this machine is $(uname -m))."
  command -v systemctl >/dev/null || die "systemd was not found."
  command -v curl >/dev/null || die "curl was not found (sudo apt install curl)."
  mem_mb=$(awk '/MemTotal/ { printf "%d", $2 / 1024 }' /proc/meminfo)
  if [ "$mem_mb" -lt 1800 ]; then
    note "This Pi has ${mem_mb} MB of memory. Birdy is built for a Pi 4 or 5 with 2 GB or more;"
    note "it may be slow here, or make BirdNET-Pi slow."
  fi
  tz="$(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null || echo unknown)"
  [ "$tz" = "Europe/London" ] || note "The Pi's time zone is $tz. Birdy assumes UK time (Europe/London); dates may be a day out."
fi

if [ -f "$HOME/BirdNET-Pi/scripts/birds.db" ]; then
  note "Found BirdNET-Pi in $HOME/BirdNET-Pi"
else
  note "No BirdNET-Pi database at $HOME/BirdNET-Pi/scripts/birds.db."
  note "Birdy will install, but its setup page will ask you to fix that first."
fi

updating=""
if [ -d "$BIRDY_HOME/app" ]; then updating=1; fi
if [ -z "$updating" ] && [ -z "${BIRDY_NO_SERVICE:-}" ] && command -v ss >/dev/null && ss -ltn 2>/dev/null | grep -q ":$PORT "; then
  die "something else is already using port $PORT. Run again with BIRDY_PORT=<another port>, for example BIRDY_PORT=3080."
fi

mkdir -p "$BIRDY_HOME/runtime" "$BIRDY_HOME/data" "$BIRDY_HOME/bin"
chmod 700 "$BIRDY_HOME/data"
tmp="$(mktemp -d "$BIRDY_HOME/.install.XXXXXX")"
trap 'rm -rf "${tmp:?}"' EXIT

# ---------------------------------------------------------------- Node.js
NODE="$BIRDY_HOME/runtime/node/bin/node"
if [ -n "${BIRDY_TEST:-}" ]; then
  NODE="$(command -v node)"
elif [ ! -x "$NODE" ] || [ "$("$NODE" -p 'process.versions.node.split(".")[0]')" != "$NODE_MAJOR" ]; then
  say "Downloading Node.js $NODE_MAJOR (private to Birdy)"
  base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt" || die "could not reach nodejs.org. Is the Pi online?"
  file="$(awk '/linux-arm64\.tar\.gz$/ { print $2 }' "$tmp/SHASUMS256.txt")"
  [ -n "$file" ] || die "nodejs.org has no Node $NODE_MAJOR build for this Pi."
  curl -fSL --progress-bar "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c --quiet -) || die "the Node.js download was damaged. Run the install again."
  rm -rf "${BIRDY_HOME:?}/runtime/node.new"
  mkdir -p "$BIRDY_HOME/runtime/node.new"
  tar -xzf "$tmp/$file" -C "$BIRDY_HOME/runtime/node.new" --strip-components=1
  rm -rf "${BIRDY_HOME:?}/runtime/node"
  mv "$BIRDY_HOME/runtime/node.new" "$BIRDY_HOME/runtime/node"
  note "Node.js $("$NODE" -v)"
fi

# ---------------------------------------------------------------- the release
bundle="${BIRDY_BUNDLE:-}"
if [ -z "$bundle" ]; then
  say "Downloading the latest Birdy"
  api="https://api.github.com/repos/$BIRDY_REPO"
  auth=(-H "X-GitHub-Api-Version: 2022-11-28")
  if [ -n "$BIRDY_TOKEN" ]; then auth+=(-H "Authorization: Bearer $BIRDY_TOKEN"); fi
  curl -fsSL "${auth[@]}" -H "Accept: application/vnd.github+json" "$api/releases/latest" -o "$tmp/release.json" \
    || die "could not get the latest release from github.com/$BIRDY_REPO. Is the Pi online? (If there is no release yet, there is nothing to install.)"
  read -r version asset_url < <("$NODE" -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const a = (r.assets || []).find((x) => x.name === process.argv[2]);
    console.log(r.tag_name || "unknown", a ? a.url : "");
  ' "$tmp/release.json" "$ASSET")
  [ -n "${asset_url:-}" ] || die "release $version has no $ASSET."
  if [ -f "$BIRDY_HOME/app/VERSION" ] && [ "$(cat "$BIRDY_HOME/app/VERSION")" = "$version" ] && [ -z "${BIRDY_FORCE:-}" ]; then
    note "Already on $version, the latest."
  else
    curl -fSL --progress-bar "${auth[@]}" -H "Accept: application/octet-stream" "$asset_url" -o "$tmp/$ASSET" || die "the download failed. Run the install again."
    bundle="$tmp/$ASSET"
  fi
fi

if [ -n "$bundle" ]; then
  say "Installing"
  rm -rf "${BIRDY_HOME:?}/app.new"
  mkdir -p "$BIRDY_HOME/app.new"
  tar -xzf "$bundle" -C "$BIRDY_HOME/app.new" 2>/dev/null || die "that file is not a Birdy release. Nothing was changed."
  [ -f "$BIRDY_HOME/app.new/backend/server.js" ] || die "that file is not a Birdy release."
  if [ -z "${BIRDY_TEST:-}" ] && [ "$(cat "$BIRDY_HOME/app.new/ARCH" 2>/dev/null)" != "linux-arm64" ]; then
    die "that release was built for $(cat "$BIRDY_HOME/app.new/ARCH" 2>/dev/null || echo another machine), not a Raspberry Pi."
  fi
  # The native modules must load under this Node before anything is replaced
  (cd "$BIRDY_HOME/app.new/backend" && "$NODE" -e 'new (require("better-sqlite3"))(":memory:").close(); require("@resvg/resvg-js")') \
    || die "the release does not run on this machine. Nothing was changed."
  rm -rf "${BIRDY_HOME:?}/app.old" "${BIRDY_HOME:?}/app.failed"
  rm -f "$BIRDY_HOME/.update-pending" "$BIRDY_HOME/.update-failed"
  if [ -d "$BIRDY_HOME/app" ]; then
    # The previous version stays until the new one has started (bin/birdy-run goes back to it if not)
    mv "$BIRDY_HOME/app" "$BIRDY_HOME/app.old"
    mv "$BIRDY_HOME/app.new" "$BIRDY_HOME/app"
    printf '0\n' > "$BIRDY_HOME/.update-pending"
  else
    mv "$BIRDY_HOME/app.new" "$BIRDY_HOME/app"
  fi
  note "Birdy $(cat "$BIRDY_HOME/app/VERSION" 2>/dev/null || echo '(local build)')"
fi

install -m 755 "$BIRDY_HOME/app/deploy/birdy" "$BIRDY_HOME/bin/birdy"
install -m 755 "$BIRDY_HOME/app/deploy/birdy-run" "$BIRDY_HOME/bin/birdy-run"
printf '%s\n' "$BIRDY_REPO" > "$BIRDY_HOME/.repo"
if [ -n "$BIRDY_TOKEN" ]; then (umask 077 && printf '%s\n' "$BIRDY_TOKEN" > "$BIRDY_HOME/.token"); fi
printf '%s\n' "$PORT" > "$BIRDY_HOME/.port"

# ---------------------------------------------------------------- the service
if [ -z "${BIRDY_NO_SERVICE:-}" ]; then
  say "Starting Birdy"
  sed -e "s|@USER@|$(id -un)|g" -e "s|@BIRDY_HOME@|$BIRDY_HOME|g" -e "s|@PORT@|$PORT|g" \
    "$BIRDY_HOME/app/deploy/birdy.service" > "$tmp/birdy.service"
  sudo install -m 644 "$tmp/birdy.service" /etc/systemd/system/birdy.service
  sudo systemctl daemon-reload
  sudo systemctl enable birdy.service >/dev/null 2>&1
  sudo systemctl restart birdy.service
  ok=""
  for _ in $(seq 1 30); do
    if curl -fsS -m 2 "http://127.0.0.1:$PORT/api/config" >/dev/null 2>&1; then ok=1; break; fi
    sleep 1
  done
  [ -n "$ok" ] || die "Birdy was installed but did not start. See why with: $BIRDY_HOME/bin/birdy logs"
  if [ -f "$BIRDY_HOME/.update-failed" ]; then
    die "$(cat "$BIRDY_HOME/.update-failed") did not start, so Birdy went back to $(cat "$BIRDY_HOME/app/VERSION" 2>/dev/null || echo the previous version). Nothing was lost. See why with: $BIRDY_HOME/bin/birdy logs"
  fi
fi

host="$(hostname 2>/dev/null || echo raspberrypi)"
host="${host%.local}"
if [ -n "${BIRDY_NO_SERVICE:-}" ]; then
  say "Birdy is installed in $BIRDY_HOME (no service was set up, as asked)."
  exit 0
fi
say "Birdy is ${updating:+up to date and }running."
note "Open it from any phone or computer on your home network:"
note ""
note "    http://$host.local:$PORT"
note ""
if [ -z "$updating" ]; then note "The first visit walks you through setup (about two minutes)."; fi
note "Later: $BIRDY_HOME/bin/birdy update | status | logs | uninstall"
exit 0
