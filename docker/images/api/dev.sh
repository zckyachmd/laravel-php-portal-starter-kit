#!/bin/sh
set -eu

if [ ! -s product.json ]; then
    echo "Product not configured. Run product:configure --derive in the fresh source checkout first." >&2
    exit 1
fi

if [ -n "${APP_KEY:-}" ]; then
    echo "Dev uses its own key under .docker/dev/keys. Leave APP_KEY blank." >&2
    exit 1
fi

export APP_URL="${APP_URL%:443}"
key_file=/run/portal/app.key
gate=/tmp/portal-install-ready

catalog_sync_allowed() {
    [ "${PORTAL_DEV_DATABASE:-external}" = local ] &&
        [ "${DB_HOST:-}" = postgres ] && [ "${DB_PORT:-}" = 5432 ] &&
        [ -f "$gate" ] && [ "$(cat "$gate")" = local-catalog-sync ]
}
if [ "${1:-}" = install ]; then
    if [ -e "$gate" ]; then
        echo "Use make dev to recreate the gated API before installing." >&2
        exit 1
    fi
    shift
    case "${1:-}" in
        ''|--deploy|--check) ;;
        *) echo "Unsupported install option." >&2; exit 1 ;;
    esac
    if [ "$#" -gt 1 ]; then
        echo "Choose only one install option." >&2
        exit 1
    fi
    mode=${1:-}
    if [ -z "$mode" ] && { [ "${PORTAL_DEV_DATABASE:-external}" != local ] || [ "$DB_HOST" != postgres ] || [ "$DB_PORT" != 5432 ]; }; then
        mode=--check
    fi
    composer install --no-interaction --prefer-dist
    php -r 'require "vendor/autoload.php"; App\Support\Installation\ProductProfile::readConfigured("product.json");'
    # Never generate a replacement application key for an existing database.
    if [ ! -s "$key_file" ]; then
        if [ "$mode" = --check ] || [ -e "$key_file" ]; then
            echo "Existing application key required. Restore the key from its protected backup." >&2
            exit 1
        fi
        if ! php -r '
            try {
                $dsn = "pgsql:host=".getenv("DB_HOST").";port=".getenv("DB_PORT").";dbname=".getenv("DB_DATABASE").";sslmode=".(getenv("DB_SSLMODE") ?: "prefer");
                $pdo = new PDO($dsn, getenv("DB_USERNAME"), getenv("DB_PASSWORD"), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
                exit((int) $pdo->query("SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema()")->fetchColumn() === 0 ? 0 : 1);
            } catch (Throwable) {
                exit(1);
            }
        '; then
            echo "Cannot verify an empty database. Restore the existing application key or review the database first." >&2
            exit 1
        fi
        umask 077
        temporary_key=$(mktemp /run/portal/.app-key.XXXXXX)
        trap 'rm -f "$temporary_key"' EXIT HUP INT TERM
        printf 'base64:%s' "$(openssl rand -base64 32)" > "$temporary_key"
        # Atomic first writer wins if separate installers share this key mount.
        ln "$temporary_key" "$key_file" 2>/dev/null || test -s "$key_file"
        rm -f "$temporary_key"
        trap - EXIT HUP INT TERM
    fi
    export APP_KEY="$(cat "$key_file")"
    export PASSKEYS_USER_HANDLE_SECRET="${PASSKEYS_USER_HANDLE_SECRET:-$APP_KEY}"
    php artisan config:clear
    if [ "$mode" = --check ]; then
        php artisan app:check --no-interaction
    elif [ -n "$mode" ]; then
        php artisan app:install "$mode" --no-interaction
    else
        php artisan app:install --no-interaction
    fi
    # Persist the effective lifecycle mode for ordinary container restarts.
    # An explicit check and every external target remain read-only.
    gate_mode=read-only
    if [ "$mode" != --check ] && [ "${PORTAL_DEV_DATABASE:-external}" = local ] && [ "$DB_HOST" = postgres ] && [ "$DB_PORT" = 5432 ]; then
        gate_mode=local-catalog-sync
    fi
    gate_tmp=$(mktemp "${gate}.XXXXXX")
    printf '%s\n' "$gate_mode" > "$gate_tmp"
    mv "$gate_tmp" "$gate"
    exit 0
fi

if [ "$#" -eq 0 ]; then
    trap 'exit 143' TERM
    trap 'exit 130' INT
    if [ ! -f "$gate" ]; then echo "Waiting for managed Portal installation (make dev)."; fi
    while [ ! -f "$gate" ]; do sleep 1; done
fi
if [ ! -s "$key_file" ]; then
    echo "Development initialization must complete before starting the application." >&2
    exit 1
fi
export APP_KEY="$(cat "$key_file")"
export PASSKEYS_USER_HANDLE_SECRET="${PASSKEYS_USER_HANDLE_SECRET:-$APP_KEY}"
if [ "${1:-}" = catalog ]; then
    if [ "$#" -ne 1 ] || ! catalog_sync_allowed; then
        echo "Catalog synchronization requires an initialized writable local development installation." >&2
        exit 1
    fi
    php artisan catalog:sync --no-interaction
    php artisan app:check --no-interaction
    exit 0
fi
if [ "$#" -eq 0 ]; then
    if catalog_sync_allowed && ! php artisan catalog:sync --no-interaction; then
        echo "Local catalog synchronization failed. Use make dev-catalog after reviewing the error; readiness remains required." >&2
    fi
    if ! php artisan app:check --no-interaction; then
        echo "Portal is not ready; HTTP remains unavailable. Run make dev to reconcile or use DEV_INSTALL_MODE=--deploy for approved migrations." >&2
        while :; do
            sleep 15
            php artisan app:check --no-interaction --quiet >/dev/null 2>&1 && break
        done
    fi
    exec php artisan serve --no-reload --host=0.0.0.0 --port=8000
fi
case "$*" in
    'php artisan queue:work'*|'php artisan schedule:work'*|'php artisan reverb:start'*)
        php artisan app:check --no-interaction ;;
esac
exec "$@"
