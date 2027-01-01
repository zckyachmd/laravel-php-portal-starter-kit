#!/bin/sh
set -eu
umask 027

php -r 'require "vendor/autoload.php"; App\Support\Installation\ProductProfile::readConfigured("product.json");'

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

gate=/tmp/portal-install-ready
if [ "${1:-}" = install ]; then
    if [ "$#" -ne 2 ] || [ "$2" != --deploy ] || [ -e "$gate" ]; then
        echo "Use the deployment procedure to install through the gated API." >&2
        exit 1
    fi
    if [ -e "${APP_CONFIG_CACHE:-bootstrap/cache/config.php}" ]; then
        echo "Production installation requires uncached configuration; rebuild the immutable API image." >&2
        exit 1
    fi
    php artisan app:install --deploy --no-interaction
    touch "$gate"
    exit 0
fi
case "$*" in
    php-fpm*)
        trap 'exit 143' TERM
        trap 'exit 130' INT
        if [ ! -f "$gate" ]; then echo "Waiting for managed Portal deployment."; fi
        while [ ! -f "$gate" ]; do sleep 1; done
        if ! php artisan app:check --no-interaction; then
            echo "Portal is not ready; FastCGI remains unavailable. Review the installation and run the managed deployment procedure." >&2
            while :; do
                sleep 15
                php artisan app:check --no-interaction --quiet >/dev/null 2>&1 && break
            done
        fi ;;
    'php artisan queue:work'*|'php artisan schedule:work'*|'php artisan reverb:start'*)
        php artisan app:check --no-interaction ;;
esac
exec "$@"
