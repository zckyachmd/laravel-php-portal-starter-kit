#!/bin/sh
set -eu
case "${ENV_FILE:-}" in
    /*) test -f "$ENV_FILE" ;;
    *) echo "Set ENV_FILE to an absolute production configuration path" >&2; exit 1 ;;
esac
action=$1
shift
cd "$(dirname "$0")"
directory=$(cd "$(dirname "$ENV_FILE")" && pwd -P)
case "$directory/" in
    "$(pwd -P)"/*) echo "Keep production settings outside the release directory" >&2; exit 1 ;;
esac
compose() {
    docker compose --env-file "$ENV_FILE" -f compose.yaml ${realtime:+"$realtime"} "$@"
}
case "${REALTIME:-false}" in
    true) realtime=--profile=realtime ;;
    false) ;;
    *) exit 1 ;;
esac
config=$(compose config --format json)
printf '%s' "$config" | python3 validate.py "$action"
case "$action" in
    prod) compose pull ;;
    deploy)
        lock=$ENV_FILE.lifecycle.lock
        if ! mkdir "$lock"; then
            echo "Another deployment is active; review the lock before retrying." >&2
            exit 1
        fi
        trap 'rmdir "$lock"' EXIT
        trap 'exit 143' TERM
        trap 'exit 130' INT
        . ./bootstrap-exec.sh
        compose up -d --wait --pull never postgres
        compose --profile realtime stop web scheduler worker reverb api
        compose up -d --no-deps --no-build --pull never --force-recreate api
        if ! portal_bootstrap_exec production --deploy compose; then
            compose stop api
            exit 1
        fi
        compose up -d --no-build --pull never --wait --remove-orphans ;;
    compose) compose "$@" ;;
    *) exit 1 ;;
esac
