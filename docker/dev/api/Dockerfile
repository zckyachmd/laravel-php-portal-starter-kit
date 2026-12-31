ARG PHP_IMAGE=php:8.5.14-cli
ARG COMPOSER_IMAGE=composer:2.11.4
FROM ${COMPOSER_IMAGE} AS composer
FROM ${PHP_IMAGE} AS base
COPY docker/shared/php-extensions.sh /tmp/php-extensions.sh
RUN sh /tmp/php-extensions.sh && rm /tmp/php-extensions.sh
COPY --from=composer /usr/bin/composer /usr/bin/composer
WORKDIR /project/api
COPY docker/dev/api/entrypoint.sh /usr/local/bin/docker-dev.sh
COPY docker/dev/api/initialize.php /usr/local/bin/initialize.php
CMD ["sh", "/usr/local/bin/docker-dev.sh"]
