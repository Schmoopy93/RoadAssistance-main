# syntax=docker/dockerfile:1
FROM node:24-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL

COPY . .
RUN npm ci --legacy-peer-deps \
  && npm run build -w @krecem/shared \
  && npm run build -w @krecem/api \
  && npm run build -w @krecem/web \
  && npm prune --omit=dev --legacy-peer-deps \
  && npm install prisma@7.10.1 --no-save --legacy-peer-deps

FROM node:24-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY --from=build /app ./
COPY docker/entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

EXPOSE 4000
ENTRYPOINT ["/entrypoint.sh"]
