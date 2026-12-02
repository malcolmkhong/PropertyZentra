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
#
# IMPORTANT (deploy failures): the platform deploy pipeline (.zscripts/build.sh)
# also invokes `bun run build`. In that context the BUILD_ID env var is set and
# build.sh has its own EXIT trap that restores the dev preview server. This
# script must NOT restart the dev server itself in that context — otherwise a
# 1.4GB dev server comes back DURING the packaging/tar/upload phase and the
# sandbox gets OOM-killed again, which is the root cause of
# "Sorry, there was a problem deploying the code".
set -u
cd "$(dirname "$0")/.."

# Platform deploy context: .zscripts/build.sh exports BUILD_ID.
# Local manual builds (bun run build in a terminal / dev flow) have no BUILD_ID.
IN_PLATFORM_DEPLOY=0
if [ -n "${BUILD_ID:-}" ]; then
  IN_PLATFORM_DEPLOY=1
  echo "[deploy-build] platform deploy context detected (BUILD_ID=${BUILD_ID}) — dev server stays stopped; build.sh will restore it."
fi

echo "[deploy-build] stopping dev server to free memory..."
pkill -f "next dev" 2>/dev/null || true
pkill -f "next-server" 2>/dev/null || true
sleep 1

echo "[deploy-build] running next build..."
./node_modules/.bin/next build
BUILD_EXIT=$?

if [ "$BUILD_EXIT" -eq 0 ]; then
  cp -r .next/static .next/standalone/.next/ || BUILD_EXIT=$?
  cp -r public .next/standalone/ || BUILD_EXIT=$?
fi

if [ "$IN_PLATFORM_DEPLOY" -eq 0 ]; then
  echo "[deploy-build] restarting dev preview server (detached)..."
  bun scripts/dev-server.ts >/dev/null 2>&1 || true
fi

if [ "$BUILD_EXIT" -eq 0 ]; then
  echo "[deploy-build] done."
else
  echo "[deploy-build] build FAILED (exit $BUILD_EXIT)."
fi
exit "$BUILD_EXIT"
