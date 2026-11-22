#!/usr/bin/env bash
# Build the release bundle: tests, the built frontend, and the backend with its packages for THIS
# machine's platform. The release workflow runs it on an arm64 Linux runner, so nothing has to
# compile on the Pi.
#   Usage: scripts/make-release.sh [version]   →   dist/birdy-<platform>.tar.gz
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
version="${1:-dev-$(date +%Y%m%d%H%M)}"
case "$(uname -s)-$(uname -m)" in
  Linux-aarch64) arch=linux-arm64 ;;
  Linux-x86_64)  arch=linux-x64 ;;
  Darwin-arm64)  arch=darwin-arm64 ;;
  *) arch="$(uname -s | tr '[:upper:]' '[:lower:]')-$(uname -m)" ;;
esac
if [ "$(node -p 'process.versions.node.split(".")[0]')" != "24" ]; then
  echo "Build with Node 24 (found $(node -v))"
  exit 1
fi

echo "== backend: install and test"
(cd "$root/backend" && npm ci && npm test)
echo "== frontend: install, test, build"
(cd "$root/frontend" && npm ci && npm test && npm run build)

stage="$(mktemp -d)"
trap 'rm -rf "${stage:?}"' EXIT
mkdir -p "$stage/backend/data" "$stage/frontend"
# Runtime files only: no tests, no packages (installed fresh below), no local state
for item in app.js server.js setupApp.js db.js scheduler.js package.json package-lock.json config routes services scripts utils; do
  cp -R "$root/backend/$item" "$stage/backend/$item"
done
cp "$root/backend/data/birdColors.js" "$root/backend/data/birdColors.json" "$stage/backend/data/"
(cd "$stage/backend" && npm ci --omit=dev)
cp -R "$root/frontend/dist" "$stage/frontend/dist"
cp -R "$root/deploy" "$stage/deploy"
cp "$root/install.sh" "$stage/install.sh"
printf '%s\n' "$version" > "$stage/VERSION"
printf '%s\n' "$arch" > "$stage/ARCH"

mkdir -p "$root/dist"
out="$root/dist/birdy-$arch.tar.gz"
tar -czf "$out" -C "$stage" .
echo "== built $out ($(du -h "$out" | cut -f1)), version $version"
