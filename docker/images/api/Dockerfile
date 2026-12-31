ARG PHP_CLI=php:8.5.14-cli
ARG PHP_FPM=php:8.5.14-fpm
ARG COMPOSER_IMAGE=composer:2.11.4
FROM ${COMPOSER_IMAGE} AS composer
FROM ${PHP_CLI} AS development
COPY docker/images/api/php-extensions.sh /tmp/php-extensions.sh
RUN sh /tmp/php-extensions.sh && rm /tmp/php-extensions.sh
COPY --from=composer /usr/bin/composer /usr/bin/composer
WORKDIR /project/api
COPY docker/images/api/dev.sh /usr/local/bin/docker-dev.sh
COPY docker/images/api/initialize.php /usr/local/bin/initialize.php
CMD ["sh", "/usr/local/bin/docker-dev.sh"]

FROM ${PHP_FPM} AS production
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
    && chmod -R g+rX,go-w app bootstrap config database lang public resources routes artisan composer.json \
    && chown -R www-data:www-data storage
COPY docker/images/api/production.sh /usr/local/bin/portal-production
RUN mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
USER 33:33
ENTRYPOINT ["sh", "/usr/local/bin/portal-production"]
CMD ["php-fpm"]
