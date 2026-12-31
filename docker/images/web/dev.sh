#!/bin/sh
set -eu
npm ci
if [ "${DEV_PWA:-false}" = true ]; then
    npm run build
    exec npm run preview -- --host 0.0.0.0 --port 5173 --strictPort
fi
exec npm run dev -- --host 0.0.0.0 --port 5173 --strictPort
