ARG NODE_IMAGE=node:24.24.0-bookworm-slim
ARG NGINX_IMAGE=nginx:1.31.11-alpine
FROM ${NODE_IMAGE} AS build
WORKDIR /project/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ .
ARG PORTAL_URL_PREFIX=""
ENV PORTAL_URL_PREFIX=${PORTAL_URL_PREFIX}
RUN npm run build \
    && if [ -n "$PORTAL_URL_PREFIX" ]; then \
        mkdir -p "site$PORTAL_URL_PREFIX" && cp -a dist/. "site$PORTAL_URL_PREFIX/" \
        && cp dist/index.html site/index.html && rm -rf dist && mv site dist; \
    fi

FROM ${NGINX_IMAGE} AS production
ARG PORTAL_URL_PREFIX=""
LABEL portal.url-prefix=${PORTAL_URL_PREFIX}
COPY docker/production/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /project/web/dist /usr/share/nginx/html
