# Pulse

**Festival Pulse** is a BeReal-style moment for festivals and concerts. When the show peaks, every opted-in attendee on site gets the same notification at the same second, films up to 10 seconds, and the organizer gets the crowd's footage lined up with the stage video. It is built as a module that lives inside an existing festival app, here the NIBIRU app (reference case: Nibiru / Beach, Please!).

Built in one day at the HACKSTAGE hackathon, Bucharest, 12 December 2026.

## Demo

[![Pulse demo video: the stage camera between two attendees' phones, filming the same moment](docs/demo/poster.jpg)](docs/demo/Pulse-demo.mp4)

[Watch the demo (MP4, 62 s)](docs/demo/Pulse-demo.mp4). The soundtrack is generic; the footage is real.

[Watch the narrated walkthrough (MP4, 4 min 36 s, 720p)](docs/demo/Pulse-walkthrough-720p.mp4): joining and consent, the clock sync, the Master panel, filming, My clips, the editor, analytics and the batch plan, with the 62 s demo at the end.

[Pitch deck (PowerPoint, 12 slides)](docs/demo/Pulse-deck.pptx): the problem, how it works, the live test, analytics, scale and infrastructure, and the backlog.

[Product presentation (PDF, 19 slides)](docs/demo/Pulse-product-presentation.pdf): each step with real app screens, the rules that respect the crowd, what is real and what is simulated, and how it is built. The same walkthrough plays in the browser at <https://vladalex98.github.io/pulse/>.

## How it works

1. **The operator fires a moment.** From the web operator panel, by hand or from the setlist, the backend schedules a notification a few seconds ahead.
2. **Phones count down together.** Each phone gets the notification early (push or WebSocket) with an absolute time on a server-synced clock, so all of them hit zero at the same second, whatever their network delay.
3. **Attendees film.** Each phone records up to 10 seconds, keeps the clip on disk and uploads it when the network allows.
4. **The editor lines it up.** The server checks the clips, and the web editor places every angle on one timeline, in sync with the stage video, ready to cut into a moment.

## Repository

A Bun workspace.

| Folder | What it is |
|---|---|
| `apps/server` | Bun + Hono + SQLite: REST API, WebSocket, FCM push, clip checks, schedule import |
| `apps/web` | React + Vite: operator panel and the multi-angle editor |
| `apps/mobile` | Expo attendee app: NIBIRU-style home, join, countdown, recording, upload queue, Android native countdown |
| `apps/master` | Expo master app: films the stage camera feed on the server-synced clock, following the schedule |
| `packages/shared` | Types and constants shared by every app (the contract) |
| `packages/app-kit` | Client kit for the apps: REST, clock sync, WebSocket |

## Run it locally

Install from the repo root:

```sh
bun install
```

Start the server (port 8787) with a local key:

```sh
PULSE_KEY=dev bun apps/server/src/index.ts
```

Optional environment: `DATA_DIR` (where the database and clips go), `FCM_SERVICE_ACCOUNT` (path to a Firebase service-account file, for Android push), `DEEPINFRA_API_KEY` (AI clip descriptions), `PORT`. Keep those files and keys outside the repo.

Start the web app on port 5173; it proxies `/api`, `/ws` and `/files` to the server:

```sh
bun run --cwd apps/web dev
```

Run the attendee app on an Android phone (see [apps/mobile/CLAUDE.md](apps/mobile/CLAUDE.md) for the full setup):

```sh
cd apps/mobile && bun x expo run:android --device
```

Type-check everything:

```sh
bun run typecheck
```

## Documents

| Document | Covers |
|---|---|
| [docs/specs.md](docs/specs.md) | The product |
| [docs/tech-spec.md](docs/tech-spec.md) | Behaviour, names, build order |
| [docs/design-spec.md](docs/design-spec.md) | UI: colours, type, components, screens |
| [docs/team.md](docs/team.md) | Who owns what, branches and PRs |
