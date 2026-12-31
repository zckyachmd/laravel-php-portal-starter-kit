#!/bin/sh
set -eu
apt-get update && apt-get install -y --no-install-recommends git unzip libpq-dev libzip-dev libicu-dev libpng-dev libjpeg-dev libwebp-dev \
    && docker-php-ext-configure gd --with-jpeg --with-webp \
    && docker-php-ext-install -j4 pdo_pgsql zip intl gd pcntl bcmath \
    && rm -rf /var/lib/apt/lists/*
