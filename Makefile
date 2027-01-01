.DEFAULT_GOAL := help
DEV_ENV ?= docker/dev/.env
DEV_DATABASE ?= local
DEV_INSTALL_MODE ?=
DEV_WEB_MODE ?= $(shell sed -n 's/^DEV_WEB_MODE=//p' "$(DEV_ENV)" 2>/dev/null)
DEV_TOOLS ?= $(shell sed -n 's/^DEV_TOOLS=true$$/true/p' "$(DEV_ENV)" 2>/dev/null)
PROFILES ?= $(shell sed -n 's/^COMPOSE_PROFILES=//p' "$(DEV_ENV)" 2>/dev/null | tr ',' ' ')
export DEV_ENV_FILE := $(abspath $(DEV_ENV))
DEV = docker compose --env-file "$(DEV_ENV_FILE)" -f docker/dev/compose.yaml \
    $(if $(filter local,$(DEV_DATABASE)),--profile database) \
    $(if $(filter true,$(DEV_TOOLS)),-f docker/dev/tools/compose.yaml) \
    $(foreach profile,$(filter mail storage queue scheduler realtime redis,$(PROFILES)),--profile $(profile))
export ENV_FILE VERSION REALTIME DEV_DATABASE DEV_WEB_MODE DEV_RUNTIME_SERVICES

.PHONY: help product-ready dev-env dev dev-up dev-down dev-rebuild dev-web dev-runtime dev-catalog prod deploy release

help:
	@echo 'make dev-env | dev | dev-up | dev-down | dev-rebuild [PROFILES="mail queue"] [DEV_WEB_MODE=hmr|preview]'
	@echo 'make dev-web DEV_WEB_MODE=preview  # switch only web mode'
	@echo 'make dev-catalog  # insert missing core permission definitions for the running writable local API'
	@echo 'make dev-runtime DEV_RUNTIME_SERVICES="worker reverb scheduler"  # restart running PHP daemons'
	@echo 'make dev DEV_INSTALL_MODE=--deploy  # apply pending migrations explicitly'
	@echo 'make prod | deploy ENV_FILE=/absolute/path [REALTIME=true]'
	@echo 'make release VERSION=v1.2.3'

product-ready:
	@test -s api/product.json || { echo "Product not configured. In api: composer install && php artisan product:configure --derive" >&2; exit 1; }
	@if [ -f api/vendor/autoload.php ]; then cd api && php -r 'require "vendor/autoload.php"; App\Support\Installation\ProductProfile::readConfigured("product.json");'; fi

$(DEV_ENV): docker/dev/.env.example docker/dev/generate-env.sh | product-ready
	@sh docker/dev/generate-env.sh "$<" "$@"

dev-env: product-ready $(DEV_ENV)

dev dev-up dev-rebuild dev-web dev-runtime: product-ready $(DEV_ENV)
	@sh docker/dev/manage.sh "$@" "$(DEV_INSTALL_MODE)" $(DEV)

dev-catalog: product-ready
	@test -f "$(DEV_ENV)" || (echo 'Existing local development environment required. Run make dev first.' >&2; exit 1)
	@sh docker/dev/manage.sh "$@" "$(DEV_INSTALL_MODE)" $(DEV)

dev-down: $(DEV_ENV)
	@sh docker/dev/manage.sh down "" $(DEV)

prod deploy:
	@sh docker/production/manage.sh $@

release:
	@sh docker/production/release/tag.sh
