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

## Run it in Docker

From the repo root, with `.env` filled in as above. The image holds the server, the built web pages and `ffmpeg`.

```
docker compose -f apps/server/compose.yaml up -d --build
docker compose -f apps/server/compose.yaml logs -f server
```

- The database and uploads live in the `pulse_data` volume, so a rebuild keeps them. `down -v` deletes them.
- Another host port: `PUBLISHED_PORT=9000 docker compose -f apps/server/compose.yaml up -d`.
- Phones need HTTPS. Put your own reverse proxy (with WebSocket upgrade for `/ws`) in front, or add `--profile tunnel` before `up` for a Cloudflare quick tunnel and read its address from `logs tunnel`.
- Android push: copy the key in with `docker compose -f apps/server/compose.yaml cp <file> server:/data/service-account.json`, then set `FCM_SERVICE_ACCOUNT=/data/service-account.json` in `.env` and run `up -d` again.
- Every countdown is timed by the server's clock, so keep the host synced with NTP.

## No keys, for testing

Runs with no `.env`, no access key, no Firebase and no AI key. The second command loads a mock night (schedule, stage feed, eight clips) from free [Mixkit](https://mixkit.co/) stock video.

```
docker compose -f apps/server/compose.yaml -f apps/server/compose.open.yaml up -d --build
docker compose -f apps/server/compose.yaml exec server bun apps/server/src/demoSeed.ts
```

A phone app can be given any key. Android over USB works with the app's default address after `adb reverse tcp:8787 tcp:8787`; over Wi-Fi, use `http://<this computer's address>:8787` in a development build. Anyone on the same network can use the server, so do not put a tunnel in front of it in this mode. Push stays off: a prompt reaches a phone while the app is open.

## Android push

Put the Firebase service-account JSON outside git (a name containing `service-account` is ignored by `.gitignore`) and set `FCM_SERVICE_ACCOUNT` in `.env` to its path, from the repo root or absolute. The server prints `Android push: on` when it has it.

## Clip check

Every upload is checked, two at a time. A restart picks up the unfinished ones.

1. No picture, or shorter than 2 s: rejected, `too_short`.
2. More than 80 % black: rejected, `too_dark`.
3. With `ANTHROPIC_API_KEY` in `.env`, three frames of the clip go to Claude (`claude-opus-5-5`), which answers kept or rejected with reasons. Frames of real people leave the server here, and each clip costs roughly a few cents at most.

Without the key, clips that pass steps 1 and 2 are marked `review` for a person to decide. So are clips the model declines or fails on three times. An editor's Keep or Reject is never overwritten.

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
| `GET /api/prompts/active?deviceId=` | done |
| `/ws?role=phone&deviceId=…&key=…` | done |
| `PATCH /api/devices/:id`, `POST /api/prompts/:id/ack` | done |
| FCM push to Android | done, needs `FCM_SERVICE_ACCOUNT` |
| `POST /api/clips`, `GET /api/clips`, `PATCH /api/clips/:id` | done |
| `POST /api/segments`, `GET /api/segments`, `GET /api/master/live.m3u8` | done, master devices only |
| `POST /api/schedule/import`, `GET /api/schedule` | done |

Uploaded files are served under `/files/`. Reading them needs the header or a `pulse_key` cookie.

On the WebSocket the server sends `ping` every 15 s. Answer each with `{"type":"pong"}`: a phone that sends nothing for 35 s is dropped.
