#!/bin/sh
set -eu
# The Git index, not an ignored local or CI-generated manifest, selects a product release.
if git ls-files --error-unmatch api/product.json >/dev/null 2>&1; then
    test -f api/product.json && test ! -L api/product.json && test -s api/product.json || {
        echo "Tracked product manifest must be a nonempty regular file." >&2
        exit 1
    }
    matrix='{"include":[{"profile":"configured","product_id":"","frontend":true}]}'
    publish=false
    if [ "${GITHUB_REF_TYPE:-}" = tag ] && printf '%s' "${GITHUB_REF_NAME:-}" | grep -Eq '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'; then
        publish=true
    fi
else
    test ! -e api/product.json && test ! -L api/product.json || {
        echo "Unexpected untracked product manifest in CI checkout." >&2
        exit 1
    }
    matrix='{"include":[{"profile":"team_workspace","product_id":"018f0000-0000-7000-8000-000000000101","frontend":true},{"profile":"single_workspace","product_id":"018f0000-0000-7000-8000-000000000102","frontend":false}]}'
    publish=false
fi
printf 'matrix=%s\npublish=%s\n' "$matrix" "$publish" >> "${GITHUB_OUTPUT:?}"
