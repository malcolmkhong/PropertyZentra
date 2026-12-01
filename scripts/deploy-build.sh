#!/usr/bin/env bash
# Production build used for deployments.
#
# The sandbox has ~4GB RAM and the dev server alone consumes ~1.4GB, so a
# concurrent `next build` gets OOM-killed by the kernel (exit 137) during
# compilation / page-data collection. This script therefore:
#   1. stops the dev server to free memory,
#   2. runs the production build (and copies static assets into standalone),
#   3. restarts the dev preview server fully detached so it survives,
#      regardless of whether the build succeeded.
set -u
cd "$(dirname "$0")/.."

echo "[deploy-build] stopping dev server to free memory..."
pkill -f "next dev" 2>/dev/null
pkill -f "next-server" 2>/dev/null
sleep 1

echo "[deploy-build] running next build..."
./node_modules/.bin/next build
BUILD_EXIT=$?

if [ "$BUILD_EXIT" -eq 0 ]; then
  cp -r .next/static .next/standalone/.next/ || BUILD_EXIT=$?
  cp -r public .next/standalone/ || BUILD_EXIT=$?
fi

echo "[deploy-build] restarting dev preview server (detached)..."
bun scripts/dev-server.ts >/dev/null 2>&1 || true

if [ "$BUILD_EXIT" -eq 0 ]; then
  echo "[deploy-build] done."
else
  echo "[deploy-build] build FAILED (exit $BUILD_EXIT); dev server restarted anyway."
fi
exit "$BUILD_EXIT"
