#!/usr/bin/env bash
set -euo pipefail

# Publish a demo build from products/<slug>/ as a GitHub Release asset.
# Usage: scripts/release-demo.sh <slug> [version]
# Version defaults to `demo_version` in products/<slug>/README.md.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SLUG="${1:-}"
if [ -z "$SLUG" ]; then
  echo "usage: scripts/release-demo.sh <slug> [version]" >&2
  exit 1
fi

README="products/$SLUG/README.md"
if [ ! -f "$README" ]; then
  echo "missing $README" >&2
  exit 1
fi

VERSION="${2:-}"
if [ -z "$VERSION" ]; then
  VERSION="$(sed -n 's/^demo_version:[[:space:]]*//p' "$README" | head -1 | tr -d '"'"'" | xargs)"
fi
if [ -z "$VERSION" ]; then
  echo "version is not set in $README (demo_version) and not passed as argument" >&2
  exit 1
fi

TAG="demo-${SLUG}-v${VERSION}"
REPO="${SHOP_REPO:-acvid3/shop}"
ZIP="${SLUG}-demo.zip"

echo "Preparing ${ZIP} for ${SLUG} v${VERSION}..."
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
(
  cd "products/$SLUG"
  zip -qr "$TMP/$ZIP" . \
    -x ".env" ".git/*" "node_modules/*" ".venv/*" "__pycache__/*" "*.pyc"
)

if ! git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
  git tag "$TAG"
fi
git push origin main
git push origin "$TAG"

if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  gh release upload "$TAG" "$TMP/$ZIP" --repo "$REPO" --clobber
else
  gh release create "$TAG" "$TMP/$ZIP#Free demo archive (${SLUG} v${VERSION})" \
    --repo "$REPO" \
    --title "${SLUG} v${VERSION} — free demo" \
    --notes "Free demo build for ${SLUG} v${VERSION}. Full documentation: https://github.com/${REPO}/blob/main/products/${SLUG}/README.md"
fi

echo "Release ready:"
echo "https://github.com/${REPO}/releases/download/${TAG}/${ZIP}"
