#!/bin/sh

portal_bootstrap_exec() {
    target=$1
    mode=$2
    shift 2
    case "$target:$mode" in
        dev:|dev:--deploy|dev:--check|production:--deploy) ;;
        *) echo "Unsupported installation mode." >&2; return 1 ;;
    esac
    bootstrap_environment=$("$@" config --environment) || return 1
    PORTAL_BOOTSTRAP_NAME=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_NAME=//p')
    PORTAL_BOOTSTRAP_USERNAME=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_USERNAME=//p')
    PORTAL_BOOTSTRAP_EMAIL=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_EMAIL=//p')
    PORTAL_BOOTSTRAP_PASSWORD=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_PASSWORD=//p')
    PORTAL_BOOTSTRAP_TEAM_NAME=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_TEAM_NAME=//p')
    PORTAL_BOOTSTRAP_TEAM_DESCRIPTION=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_TEAM_DESCRIPTION=//p')
    PORTAL_BOOTSTRAP_CHAT_ENABLED=true
    PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED=true
    if printf '%s\n' "$bootstrap_environment" | grep -q '^PORTAL_BOOTSTRAP_CHAT_ENABLED='; then
        PORTAL_BOOTSTRAP_CHAT_ENABLED=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_CHAT_ENABLED=//p')
    fi
    if printf '%s\n' "$bootstrap_environment" | grep -q '^PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED='; then
        PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED=$(printf '%s\n' "$bootstrap_environment" | sed -n 's/^PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED=//p')
    fi
    unset bootstrap_environment
    export PORTAL_BOOTSTRAP_NAME PORTAL_BOOTSTRAP_USERNAME PORTAL_BOOTSTRAP_EMAIL PORTAL_BOOTSTRAP_PASSWORD PORTAL_BOOTSTRAP_TEAM_NAME PORTAL_BOOTSTRAP_TEAM_DESCRIPTION PORTAL_BOOTSTRAP_CHAT_ENABLED PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED
    case "$target" in
        dev) entrypoint=/usr/local/bin/docker-dev.sh ;;
        production) entrypoint=/usr/local/bin/portal-production ;;
    esac
    result=0
    "$@" exec -T -e PORTAL_BOOTSTRAP_NAME -e PORTAL_BOOTSTRAP_USERNAME -e PORTAL_BOOTSTRAP_EMAIL -e PORTAL_BOOTSTRAP_PASSWORD -e PORTAL_BOOTSTRAP_TEAM_NAME -e PORTAL_BOOTSTRAP_TEAM_DESCRIPTION -e PORTAL_BOOTSTRAP_CHAT_ENABLED -e PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED api \
        sh "$entrypoint" install ${mode:+"$mode"} || result=$?
    unset PORTAL_BOOTSTRAP_NAME PORTAL_BOOTSTRAP_USERNAME PORTAL_BOOTSTRAP_EMAIL PORTAL_BOOTSTRAP_PASSWORD PORTAL_BOOTSTRAP_TEAM_NAME PORTAL_BOOTSTRAP_TEAM_DESCRIPTION PORTAL_BOOTSTRAP_CHAT_ENABLED PORTAL_BOOTSTRAP_ANNOUNCEMENTS_ENABLED
    return "$result"
}
