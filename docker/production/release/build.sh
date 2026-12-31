#!/bin/sh
set -eu
: "${IMAGE_BASE:?Set registry and repository prefix}" "${VERSION:?Set release version}"
output=${RELEASE_DIR:-portal-release}
mkdir "$output"
for service in api web; do
    image="$IMAGE_BASE-$service:$VERSION"
    docker buildx build --platform linux/amd64,linux/arm64 --push \
        --metadata-file "$output/$service.json" \
        --build-arg "PORTAL_URL_PREFIX=${PORTAL_URL_PREFIX:-}" \
        --target production -f "docker/images/$service/Dockerfile" -t "$image" .
    digest=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["containerimage.digest"])' "$output/$service.json")
    printf '%s_IMAGE=%s-%s@%s\n' "$(echo "$service" | tr '[:lower:]' '[:upper:]')" "$IMAGE_BASE" "$service" "$digest" >> "$output/images.env"
done
printf 'PORTAL_URL_PREFIX=%s\n' "${PORTAL_URL_PREFIX:-}" >> "$output/images.env"
cp docker/production/compose.yaml docker/production/manage.sh docker/production/validate.py \
    docker/production/.env.example docs/DEPLOYMENT.md "$output/"
cp -R docker/production/database "$output/"
