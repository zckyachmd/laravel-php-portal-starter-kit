ARG NODE_IMAGE=node:24.24.0-bookworm-slim
ARG CADDY_IMAGE=caddy@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
FROM ${NODE_IMAGE} AS development
WORKDIR /project/web
COPY docker/images/web/dev.sh /usr/local/bin/portal-dev
CMD ["sh", "/usr/local/bin/portal-dev"]

FROM ${NODE_IMAGE} AS build
WORKDIR /project/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ .
COPY LICENSE.md THIRD_PARTY_NOTICES.md /project/
COPY licenses/ /project/licenses/
COPY scripts/third-party-notices.mjs /project/scripts/third-party-notices.mjs
ARG PORTAL_SOURCE_URL=""
ARG PORTAL_SOURCE_REVISION=""
ARG PORTAL_DISTRIBUTION=""
ARG PORTAL_URL_PREFIX=""
ENV PORTAL_URL_PREFIX=${PORTAL_URL_PREFIX}
RUN npm run build \
    && if [ -n "$PORTAL_URL_PREFIX" ]; then \
        mkdir -p "site$PORTAL_URL_PREFIX" && cp -a dist/. "site$PORTAL_URL_PREFIX/" \
        && cp dist/index.html site/index.html && rm -rf dist && mv site dist; \
    fi

FROM ${CADDY_IMAGE} AS production
ARG PORTAL_URL_PREFIX=""
LABEL portal.url-prefix=${PORTAL_URL_PREFIX}
COPY docker/production/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /project/web/dist /srv
RUN chown -R 10001:10001 /data /config
USER 10001:10001
