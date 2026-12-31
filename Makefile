.DEFAULT_GOAL := help
DEV_ENV ?= docker/dev/.env
DEV_DATABASE ?= local
export DEV_ENV_FILE := $(abspath $(DEV_ENV))
DEV = docker compose --env-file "$(DEV_ENV_FILE)" -f docker/dev/compose.yaml \
    $(if $(filter local,$(DEV_DATABASE)),--profile database) \
    $(if $(filter true,$(DEV_TOOLS)),-f docker/dev/tools/compose.yaml) \
    $(foreach profile,$(PROFILES),--profile $(profile))
export ENV_FILE VERSION REALTIME DEV_PWA

.PHONY: help dev dev-up dev-down dev-rebuild prod migrate deploy release

help:
	@echo 'make dev | dev-up | dev-down | dev-rebuild [PROFILES="mail queue"] [DEV_PWA=true]'
	@echo 'make prod | migrate | deploy ENV_FILE=/absolute/path [REALTIME=true]'
	@echo 'make release VERSION=v1.2.3'

$(DEV_ENV): docker/dev/.env.example
	@test -e "$@" || (umask 077 && sed \
		-e "s/^DB_PASSWORD=$$/DB_PASSWORD=$$(openssl rand -hex 24)/" \
		-e "s/^AWS_ACCESS_KEY_ID=$$/AWS_ACCESS_KEY_ID=$$(openssl rand -hex 12)/" \
		-e "s/^AWS_SECRET_ACCESS_KEY=$$/AWS_SECRET_ACCESS_KEY=$$(openssl rand -hex 24)/" \
		"$<" > "$@")

dev dev-up dev-rebuild: $(DEV_ENV)
	$(DEV) up -d $(if $(filter dev-rebuild,$@),--build) --wait --wait-timeout 240

dev-down: $(DEV_ENV)
	$(DEV) --profile "*" down --remove-orphans

prod migrate deploy:
	@sh docker/production/manage.sh $@

release:
	@sh docker/production/release/tag.sh
