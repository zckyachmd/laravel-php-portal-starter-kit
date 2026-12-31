#!/bin/sh
set -eu
version=${VERSION:?Set VERSION=v1.2.3}
if ! printf '%s' "$version" | grep -Eq '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' || [ "$(printf '%s' "$version" | wc -l)" -ne 0 ]; then
    echo "Expected VERSION=v1.2.3" >&2
    exit 1
fi
test "$(git status --porcelain)" = "" || { echo "Commit changes first" >&2; exit 1; }
git fetch origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse FETCH_HEAD)" || { echo "Check out the latest origin/main" >&2; exit 1; }
git tag -a "$VERSION" -m "Release $VERSION"
git push origin "refs/tags/$VERSION"
