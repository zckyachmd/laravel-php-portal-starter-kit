.DEFAULT_GOAL := help
DEV_ENV ?= docker/dev/.env
DEV = docker compose --env-file "$(DEV_ENV)" -f docker/dev/compose.yaml --profile dev $(foreach profile,$(PROFILES),--profile $(profile))
export ENV_FILE VERSION DATABASE PROXY

.PHONY: help dev dev-up dev-down dev-rebuild prod prod-build deploy release

help:
	@echo 'make dev | dev-up | dev-down | dev-rebuild [PROFILES="mail queue"]'
	@echo 'make prod | prod-build | deploy ENV_FILE=/absolute/path [DATABASE=local] [PROXY=caddy]'
	@echo 'make release VERSION=v1.2.3'

$(DEV_ENV): docker/dev/.env.example
	@test -e "$@" || (umask 077 && cp "$<" "$@")

dev dev-up dev-rebuild: $(DEV_ENV)
	$(DEV) up -d $(if $(filter dev-rebuild,$@),--build) --wait --wait-timeout 240

dev-down: $(DEV_ENV)
	$(DEV) down --remove-orphans

prod prod-build deploy:
	@sh docker/production/manage.sh $@

release:
	@sh docker/production/release.sh
