ARG NODE_IMAGE=node:24.24.0-bookworm-slim
FROM ${NODE_IMAGE} AS dev
WORKDIR /project/web
CMD ["sh", "-ec", "npm ci && exec npm run dev -- --host 0.0.0.0 --port 5173 --strictPort"]
