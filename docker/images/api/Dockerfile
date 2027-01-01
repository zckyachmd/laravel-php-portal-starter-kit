ARG PHP_CLI=php:8.5.14-cli
ARG PHP_FPM=php:8.5.14-fpm
ARG COMPOSER_IMAGE=composer:2.11.4
ARG NODE_IMAGE=node:24.24.0-bookworm-slim
FROM ${COMPOSER_IMAGE} AS composer
FROM ${PHP_CLI} AS development
COPY docker/images/api/php-extensions.sh /tmp/php-extensions.sh
RUN sh /tmp/php-extensions.sh && rm /tmp/php-extensions.sh
COPY --from=composer /usr/bin/composer /usr/bin/composer
WORKDIR /project/api
COPY docker/images/api/dev.sh /usr/local/bin/docker-dev.sh
CMD ["sh", "/usr/local/bin/docker-dev.sh"]

FROM ${PHP_FPM} AS production-runtime
COPY docker/images/api/php-extensions.sh /tmp/php-extensions.sh
RUN sh /tmp/php-extensions.sh && rm /tmp/php-extensions.sh
COPY --from=composer /usr/bin/composer /usr/bin/composer
WORKDIR /project/api
ENV COMPOSER_ALLOW_SUPERUSER=1
COPY api/composer.json api/composer.lock ./
RUN composer install --no-dev --prefer-dist --no-interaction --no-scripts --no-autoloader
COPY --chown=0:33 api/ .
RUN mkdir -p storage/app/private storage/app/public storage/framework/cache/data storage/framework/sessions storage/framework/views \
    && composer dump-autoload --no-dev --optimize \
    && php -r 'require "vendor/autoload.php"; App\Support\Installation\ProductProfile::readConfigured("product.json");' \
    && chmod -R g+rX,go-w app bootstrap config database lang public resources routes artisan composer.json product.json \
    && chown -R www-data:www-data storage
COPY docker/images/api/production.sh /usr/local/bin/portal-production
RUN mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
USER 33:33
ENTRYPOINT ["sh", "/usr/local/bin/portal-production"]
CMD ["php-fpm"]

# Build-only Node stage reuses the web toolchain; no Node runtime is added to API.
FROM ${NODE_IMAGE} AS production-notices
WORKDIR /project
ARG PORTAL_SOURCE_URL=""
ARG PORTAL_SOURCE_REVISION=""
ARG PORTAL_DISTRIBUTION=""
COPY --from=production-runtime /project/api/composer.lock /project/api/composer.lock
COPY --from=production-runtime /project/api/vendor /project/api/vendor
COPY LICENSE.md THIRD_PARTY_NOTICES.md /project/
COPY licenses/ /project/licenses/
COPY scripts/third-party-notices.mjs /project/scripts/third-party-notices.mjs
RUN node scripts/third-party-notices.mjs api

FROM production-runtime AS production
COPY --from=production-notices --chown=0:33 /project/api/THIRD_PARTY_NOTICES.txt /project/api/third-party-dependencies.json /project/api/LICENSE.txt /project/api/THIRD_PARTY_NOTICE_POLICY.md /project/api/
