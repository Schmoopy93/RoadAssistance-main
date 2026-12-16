#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "[entrypoint] DATABASE_URL is required" >&2
  exit 1
fi

echo "[entrypoint] Running prisma migrate deploy..."
npx prisma migrate deploy --schema=prisma/schema.prisma --config=prisma.config.ts

echo "[entrypoint] Starting API..."
exec node apps/api/dist/index.js
