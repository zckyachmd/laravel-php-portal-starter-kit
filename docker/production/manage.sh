#!/bin/sh
set -eu
case "${ENV_FILE:-}" in
    /*) test -f "$ENV_FILE" ;;
    *) echo "Set ENV_FILE to an absolute production configuration path" >&2; exit 1 ;;
esac
action=$1
directory=$(cd "$(dirname "$ENV_FILE")" && pwd -P)
case "$directory/" in
    "$(pwd -P)"/*)
        echo "Keep production settings outside the checkout" >&2
        exit 1 ;;
esac
set -- --env-file "$ENV_FILE" -f docker/production/compose.yaml --profile production
case "${DATABASE:-external}" in
    local) set -- "$@" -f docker/production/postgres.yaml ;;
    external) ;;
    *) exit 1 ;;
esac
case "${PROXY:-external}" in
    caddy) set -- "$@" -f docker/production/caddy.yaml ;;
    external) ;;
    *) exit 1 ;;
esac
config=$(docker compose "$@" config --format json)
printf '%s' "$config" | python3 docker/production/validate.py "$action"
case "$action" in
    prod) docker compose "$@" pull api web ;;
    prod-build) docker compose "$@" build api web ;;
    deploy)
        docker compose "$@" up -d --no-build --pull never --wait api web worker scheduler ;;
esac
