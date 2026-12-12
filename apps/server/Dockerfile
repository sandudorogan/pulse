# The server and the built web pages in one image. Build from the repo root:
#   docker build -f apps/server/Dockerfile -t pulse .
# Only the workspaces the server needs are copied, so the phone apps are never installed.

FROM oven/bun:1.4-slim AS web
WORKDIR /app
COPY package.json ./
COPY packages/shared packages/shared
COPY apps/server/package.json apps/server/
COPY apps/web apps/web
RUN bun install
WORKDIR /app/apps/web
RUN bun run build

FROM oven/bun:1.4-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
COPY packages/shared packages/shared
COPY apps/server/package.json apps/server/
RUN bun install --production
COPY apps/server/src apps/server/src
COPY --from=web /app/apps/web/dist apps/web/dist

# A new named volume takes this ownership, so the server can write without being root.
RUN mkdir /data && chown bun:bun /data
USER bun
ENV DATA_DIR=/data PORT=8787
VOLUME /data
EXPOSE 8787
CMD ["bun", "apps/server/src/index.ts"]
