# apps/server

Bun + Hono backend. Owner: the backend + web agent. Spec: docs/tech-spec.md section 5.

## Run it

All commands from the repo root.

1. Install `ffmpeg` (`brew install ffmpeg`, or `winget install Gyan.FFmpeg`), then `bun install`.
2. Copy `.env.example` to `.env` and set `PULSE_KEY` to any long random string. `PORT` defaults to 8787.
3. `bun run --filter @pulse/web build`
4. `bun apps/server/src/index.ts`

Start it from the root: Bun reads `.env` from the folder you run it in. The database is `data/pulse.sqlite`.

The operator panel is at `http://localhost:8787/operator`. Type the `PULSE_KEY` into the access key box; the browser remembers it.

While working on the web app, `bun run --filter @pulse/web dev` serves it with reload and passes `/api` and `/ws` to the server on port 8787.

Tests: `bun run --filter @pulse/server test`.

## Android push

Put the Firebase service-account JSON outside git (a name containing `service-account` is ignored by `.gitignore`) and set `FCM_SERVICE_ACCOUNT` in `.env` to its path, from the repo root or absolute. The server prints `Android push: on` when it has it.

## Cloudflare quick tunnel

Phones reach the server through a quick tunnel. It needs no account.

1. Install `cloudflared` (`brew install cloudflared` on a Mac, `winget install Cloudflare.cloudflared` on Windows).
2. With the server running: `cloudflared tunnel --url http://localhost:8787`
3. It prints an `https://<words>.trycloudflare.com` address. Put that in the app's server address setting.

The address changes every time the tunnel starts. Anyone who has it can reach the server, and only `PULSE_KEY` stands in the way, so use a long one and stop the tunnel when you are not testing.

## For the phone apps

Types are in `@pulse/shared`. Every `/api` request carries the header `x-pulse-key`.

| Route | State |
| --- | --- |
| `GET /api/time` | done |
| `POST /api/devices`, `POST /api/devices/:id/join`, `GET /api/devices` | done |
| `POST /api/prompts`, `GET /api/prompts`, `GET /api/prompts/:id` | done |
| `GET /api/prompts/active?deviceId=` | done, `filmed` is always false until clip upload exists |
| `/ws?role=phone&deviceId=…&key=…` | done |
| `PATCH /api/devices/:id`, `POST /api/prompts/:id/ack` | done |
| FCM push to Android | done, needs `FCM_SERVICE_ACCOUNT` |
| `POST /api/clips`, `GET /api/clips`, `PATCH /api/clips/:id` | done, no automatic clip check yet |
| `POST /api/segments`, `GET /api/segments`, `GET /api/master/live.m3u8` | done, master devices only |
| `POST /api/schedule/import`, `GET /api/schedule` | done |

Uploaded files are served under `/files/`. Reading them needs the header or a `pulse_key` cookie.

On the WebSocket the server sends `ping` every 15 s. Answer each with `{"type":"pong"}`: a phone that sends nothing for 35 s is dropped.
