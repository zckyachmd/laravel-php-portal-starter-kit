#!/bin/sh
set -eu

if [ "$DB_HOST" != postgres ] || [ "$DB_PORT" != 5432 ]; then
    echo "Dev migrations require the local postgres service on port 5432." >&2
    exit 1
fi
if [ -n "${APP_KEY:-}" ]; then
    echo "Dev uses its own key under .local/docker/keys. Leave APP_KEY blank." >&2
    exit 1
fi

key_file=/run/portal/app.key
if [ ! -s "$key_file" ]; then
    umask 077
    printf 'base64:%s' "$(openssl rand -base64 32)" > "$key_file"
fi
export APP_KEY="$(cat "$key_file")"
if [ "$#" -gt 0 ]; then
    exec "$@"
fi
composer install --no-interaction --prefer-dist
php artisan config:clear
# Only a fresh PostgreSQL volume has a pending initialization.
php /usr/local/bin/initialize.php
exec php artisan serve --no-reload --host=0.0.0.0 --port=8000
