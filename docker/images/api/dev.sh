#!/bin/sh
set -eu

if [ -n "${APP_KEY:-}" ]; then
    echo "Dev uses its own key under .local/docker/keys. Leave APP_KEY blank." >&2
    exit 1
fi

export APP_URL="${APP_URL%:443}"
key_file=/run/portal/app.key
if [ ! -s "$key_file" ]; then
    umask 077
    printf 'base64:%s' "$(openssl rand -base64 32)" > "$key_file"
fi
export APP_KEY="$(cat "$key_file")"
export PASSKEYS_USER_HANDLE_SECRET="${PASSKEYS_USER_HANDLE_SECRET:-$APP_KEY}"
if [ "$#" -gt 0 ]; then
    exec "$@"
fi
composer install --no-interaction --prefer-dist
php artisan config:clear
# Only a fresh PostgreSQL volume has a pending initialization.
if [ "$DB_HOST" = postgres ] && [ "$DB_PORT" = 5432 ]; then
    php /usr/local/bin/initialize.php
fi
exec php artisan serve --no-reload --host=0.0.0.0 --port=8000
