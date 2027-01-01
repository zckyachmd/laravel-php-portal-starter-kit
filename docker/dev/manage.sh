#!/bin/sh
set -eu
operation=$1
mode=$2
shift 2
. "$(dirname "$0")/../production/bootstrap-exec.sh"
lock=${DEV_ENV_FILE:?required}.lifecycle.lock
if ! mkdir "$lock"; then
    echo "Another development lifecycle operation is active; review the lock before retrying." >&2
    exit 1
fi
trap 'rmdir "$lock"' EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
case "$operation" in
    down) "$@" --profile "*" down --remove-orphans; exit ;;
    dev-web)
        if [ "$mode" != "" ]; then exit 1; fi
        if ! "$@" exec -T api sh /usr/local/bin/docker-dev.sh php artisan app:check --no-interaction --quiet; then
            echo "The API is not ready. Use make dev for the gated installation lifecycle." >&2
            exit 1
        fi
        "$@" up -d --no-deps --build --force-recreate --wait --wait-timeout 240 web
        exit ;;
    dev-catalog)
        if [ "$mode" != "" ] || [ "${DEV_DATABASE:-local}" != local ]; then
            echo "Use an initialized local development installation for catalog synchronization." >&2
            exit 1
        fi
        running=$("$@" ps --status running --services)
        if ! printf '%s\n' "$running" | grep -Fxq api; then
            echo "The local API is not running. Start it using make dev." >&2
            exit 1
        fi
        "$@" exec -T api sh /usr/local/bin/docker-dev.sh catalog
        exit ;;
    dev-runtime)
        if [ "$mode" != "" ]; then exit 1; fi
        running=$("$@" ps --status running --services)
        selected=""
        for service in ${DEV_RUNTIME_SERVICES:-worker scheduler reverb}; do
            case "$service" in worker|scheduler|reverb) ;; *) echo "Only worker, scheduler or reverb may be restarted." >&2; exit 1 ;; esac
            if printf '%s\n' "$running" | grep -Fxq "$service"; then selected="$selected $service"; fi
        done
        if [ -n "$selected" ]; then
            "$@" restart --timeout 45 $selected
        fi
        exit ;;
    dev|dev-up|dev-rebuild) ;;
    *) exit 1 ;;
esac
case "$mode" in ''|--check|--deploy) ;; *) exit 1 ;; esac
chat_provision=false
# Approved fresh-local default only. Never infer authority to rotate a key.
if [ -z "$mode" ] && [ "${DEV_DATABASE:-local}" = local ]; then
    chat_environment=$("$@" config --environment) || exit 1
    chat_desired=true
    if printf '%s\n' "$chat_environment" | grep -q '^PORTAL_BOOTSTRAP_CHAT_ENABLED='; then
        chat_desired=$(printf '%s\n' "$chat_environment" | sed -n 's/^PORTAL_BOOTSTRAP_CHAT_ENABLED=//p')
    fi
    chat_path=$(printf '%s\n' "$chat_environment" | sed -n 's/^PORTAL_CHAT_KEY_FILE=//p')
    unset chat_environment
    # New dev template has this exact path. Do not rewrite existing blank/custom configuration.
    if [ "$chat_desired" = true ] && [ "$chat_path" = /run/portal-chat/keys.json ]; then
        chat_provision=true
        python3 "$(dirname "$0")/provision-chat-key.py" prepare
    fi
fi
"$@" --profile "*" stop caddy web worker scheduler reverb api
if [ "${DEV_DATABASE:-local}" = local ]; then
    "$@" up -d --wait postgres
fi
if [ "$operation" = dev-rebuild ]; then
    "$@" build
fi
"$@" up -d --no-deps --force-recreate api
if [ "$chat_provision" = true ]; then
    if ! python3 "$(dirname "$0")/provision-chat-key.py" provision "$@"; then
        "$@" stop api
        exit 1
    fi
fi
if ! portal_bootstrap_exec dev "$mode" "$@"; then
    "$@" stop api
    exit 1
fi
"$@" up -d --wait --wait-timeout 240 --remove-orphans
