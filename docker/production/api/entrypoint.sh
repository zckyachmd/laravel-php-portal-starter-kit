#!/bin/sh
set -eu
umask 027

: "${APP_KEY:?APP_KEY required}" "${DB_HOST:?DB_HOST required}"
: "${DB_DATABASE:?DB_DATABASE required}" "${DB_USERNAME:?DB_USERNAME required}"

case "$APP_URL" in
    https://?*) ;;
    *) echo "APP_URL must use HTTPS" >&2; exit 1 ;;
esac

if [ ! -w storage/logs ]; then
    echo "storage/logs must be writable by UID 33 and GID 33" >&2
    exit 1
fi

exec "$@"
