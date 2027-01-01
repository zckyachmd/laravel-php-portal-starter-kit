#!/bin/sh
set -eu

template=$1
target=$2
if [ -e "$target" ] || [ -L "$target" ]; then
    exit 0
fi

umask 077
temporary=$(mktemp "${target}.tmp.XXXXXX")
trap 'rm -f "$temporary"' EXIT HUP INT TERM

db_password=$(openssl rand -hex 24)
aws_key=$(openssl rand -hex 12)
aws_secret=$(openssl rand -hex 24)
reverb_app_id=$(openssl rand -hex 12)
reverb_app_key=$(openssl rand -hex 24)
reverb_app_secret=$(openssl rand -hex 32)
redis_password=$(openssl rand -hex 32)

sed \
    -e "s/^DB_PASSWORD=$/DB_PASSWORD=$db_password/" \
    -e "s/^AWS_ACCESS_KEY_ID=$/AWS_ACCESS_KEY_ID=$aws_key/" \
    -e "s/^AWS_SECRET_ACCESS_KEY=$/AWS_SECRET_ACCESS_KEY=$aws_secret/" \
    -e "s/^REVERB_APP_ID=$/REVERB_APP_ID=$reverb_app_id/" \
    -e "s/^REVERB_APP_KEY=$/REVERB_APP_KEY=$reverb_app_key/" \
    -e "s/^REDIS_PASSWORD=$/REDIS_PASSWORD=$redis_password/" \
    -e "s/^REVERB_APP_SECRET=$/REVERB_APP_SECRET=$reverb_app_secret/" \
    "$template" > "$temporary"

# Publish atomically without replacing a concurrently created configuration.
ln "$temporary" "$target" 2>/dev/null || { [ -e "$target" ] || [ -L "$target" ]; }
