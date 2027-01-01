#!/bin/sh
set -eu
: "${IMAGE_BASE:?Set registry and repository prefix}" "${VERSION:?Set release version}"
source_url=${PORTAL_SOURCE_URL:-${GITHUB_SERVER_URL:-}/${GITHUB_REPOSITORY:-}}
source_revision=$(git rev-parse HEAD)
if ! python3 -c 'import sys,urllib.parse; p=urllib.parse.urlsplit(sys.argv[1]); assert p.scheme=="https" and p.hostname and p.path not in ("", "/") and not any((p.username,p.password,p.query,p.fragment))' "$source_url" 2>/dev/null; then
    echo "Set PORTAL_SOURCE_URL to the recipient-accessible nonsecret HTTPS source repository." >&2; exit 1
fi
output=${RELEASE_DIR:-portal-release}
mkdir "$output"
for service in api web; do
    image="$IMAGE_BASE-$service:$VERSION"
    docker buildx build --platform linux/amd64,linux/arm64 --push \
        --metadata-file "$output/$service.json" \
        --build-arg "PORTAL_URL_PREFIX=${PORTAL_URL_PREFIX:-}" \
        --build-arg "PORTAL_SOURCE_URL=$source_url" --build-arg "PORTAL_SOURCE_REVISION=$source_revision" --build-arg PORTAL_DISTRIBUTION=1 \
        --target production -f "docker/images/$service/Dockerfile" -t "$image" .
    digest=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["containerimage.digest"])' "$output/$service.json")
    printf '%s_IMAGE=%s-%s@%s\n' "$(echo "$service" | tr '[:lower:]' '[:upper:]')" "$IMAGE_BASE" "$service" "$digest" >> "$output/images.env"
done
printf 'PORTAL_URL_PREFIX=%s\n' "${PORTAL_URL_PREFIX:-}" >> "$output/images.env"
cp docker/production/compose.yaml docker/production/manage.sh docker/production/validate.py docker/production/bootstrap-exec.sh \
    docker/production/.env.example docs/DEPLOYMENT.md "$output/"
cp -R docker/production/database "$output/"

cp LICENSE.md THIRD_PARTY_NOTICES.md "$output/"
