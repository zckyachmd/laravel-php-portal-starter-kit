#!/bin/sh
set -eu
npm ci
case "${DEV_WEB_MODE:-hmr}" in
    hmr)
        export VITE_PORTAL_DEV_PUSH=true
        exec npm run dev -- --host 0.0.0.0 --port 5173 --strictPort ;;
    preview)
        unset VITE_PORTAL_DEV_PUSH
        npm run build
        exec npm run preview -- --host 0.0.0.0 --port 5173 --strictPort ;;
    *) echo "DEV_WEB_MODE must be hmr or preview." >&2; exit 1 ;;
esac
