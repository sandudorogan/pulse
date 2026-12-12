# apps/mobile: notes for agent A

Read [AGENTS.md](AGENTS.md) for Expo rules, and the root [CLAUDE.md](../../CLAUDE.md) and [docs/team.md](../../docs/team.md) for the team setup. This file records what part A built, how it was checked, and what is still open. Last updated 12 Dec 2026, at `main` `5c71f19`.

## What is built

| Area | Files | State |
|---|---|---|
| Shared client: REST, clock sync, WebSocket | `packages/app-kit/src/*` | Done. `PulseApi` uploads a `Blob` (`new File(uri)` from expo-file-system), as Expo's `fetch` requires. |
| Store, session, push token, prompt handling | `src/state.ts`, `src/session.ts` | Done. Android registers its FCM token on start. An iPhone gets prompts over the WebSocket only. |
| Home, Join sheet, My clips, settings sheet | `src/app/index.tsx`, `src/Nibiru.tsx`, `src/PulseCard.tsx`, `src/JoinSheet.tsx`, `src/app/clips.tsx`, `src/Timeline.tsx`, `src/SettingsSheet.tsx` | Home is a NIBIRU replica (design spec 7.1): header, Pulse card, made-up events and locations, tab bar. Only Home and Profile → My clips work; other tabs say "Not part of this demo". The Pulse card opens the Join sheet, the open prompt, Record now (camera button) or My clips. My clips (`/clips`) is the timeline of **only this phone's clips** (tap to play, `src/app/clip/[id].tsx`); the user decided other people's clips show only in the web editor. Settings: long press on the swirl. |
| Connect link | `src/app/connect.tsx`, `scripts/connect-qr.mjs` | `pulse://connect?server=…&key=…&name=…` asks, then saves the server, key and device name and reconnects. `node apps/mobile/scripts/connect-qr.mjs <server> <key> [name]` prints it as a QR code locally (toqr from the Expo CLI). The key must never go into an online QR generator, GitHub or chat. |
| Record | `src/app/prompt/[id].tsx` | "Get ready" until 10 s before `showAt`, then 10 to 0 with a heavy haptic each second. Holding the screen records. The countdown exists to give the attendee time to film, so recording may start at any point during it ("Hold to start now"): this is intended, not a bug. Max 10 s, under 2 s is discarded. After the clip is queued it shows Saved (thumbnail, upload badge, My clips / Back to home). |
| Upload queue | `src/uploads.ts` | On disk (`pulse-clips.json`, `documents/clips/`). Retries back off at 2, 5, 15 and 30 s, then every 60 s. A 4xx answer (except 408 and 429) marks the clip `rejected`. Manual retries are in Settings. |
| FCM background task | `src/tasks.ts` | Reads the data message from `data.dataString`, starts the native countdown, then acks `received`. It passes `vibrate: false` when the app is in the foreground. |
| Android native countdown | `modules/pulse-countdown/android/...` | `PulseCountdownService`, a `shortService` foreground service with a wake lock, runs the countdown:<br>- **Waiting:** "Get ready", no timer.<br>- **Last 10 s:** the system timer counts 10 to 0, with a 90 ms alarm-usage buzz each second.<br>- **At zero:** a 600 ms buzz and "Film now".<br>The notification is promoted to a Live Update on Android 16+. If the service cannot start, it falls back to a plain notification. |
| Firebase and EAS | `app.config.js`, `eas.json` | `google-services.json` is gitignored. EAS reads it from the secret file variable `GOOGLE_SERVICES_JSON`. EAS project `@alexandervld/festival-pulse`, build profile `development`. |

## Checked on the Galaxy S24 Ultra (Android 17)

All of this passed (details in #21 and #25):
- FCM push with the app open, with the phone locked, and with the app swiped away.
- On the lock screen, 10 buzzes exactly 1 s apart, then a long buzz and "Film now".
- Tapping the notification opens Record.
- A server prompt runs through Record, then back to Home.
- Record now, and holding during the countdown.
- The settings sheet.

**Known gap:** the dev build needs about 9 s to wake from a cold push, because it loads its JS from Metro. Keep the prompt lead at 15 s or more, or use a release (`preview`) build for the demo.

## How to run it on the Galaxy (Windows)

1. Start the local server from the repo root. The service-account JSON stays outside the repo, for example in Downloads:
   `PULSE_KEY=dev DATA_DIR=<scratch dir> FCM_SERVICE_ACCOUNT=<path to adminsdk json> bun apps/server/src/index.ts`
   It must print `Android push: on`.
2. Start Metro from `apps/mobile`: `bun x expo start --dev-client --port 8081`. Never with `CI=1`: that turns file watching off, and Metro then serves stale code.
3. Connect the phone by USB, then forward both ports: `adb reverse tcp:8081 tcp:8081` and `adb reverse tcp:8787 tcp:8787`. The app's default server is `http://localhost:8787` with key `dev`, **but the user's Galaxy stays on the shared server `https://pulse.dorogans.com`**: never repoint it to localhost or send it a connect link. Test local-only features with a fake device made with curl, or in the web editor.
4. Open the dev client: `adb shell am start -a android.intent.action.VIEW -d "exp+festival-pulse://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"`.
5. Fire a prompt: `curl -X POST -H "x-pulse-key: dev" -H "content-type: application/json" -d '{"kind":"key","label":"Main Stage","leadSeconds":20}' http://localhost:8787/api/prompts`.

## Gotchas

- The shared server's key is the user's to type. Never type it on the phone or paste it anywhere.
- **Metro misses changes after `git rebase` or `git pull`** and keeps serving old modules (an "Unable to resolve" error, or an old UI). Restart it with `--clear`.
- **Native changes need a new EAS build.** JS-only changes don't: Metro serves them. The venue network is slow, so batch native changes and run one build at the end. Download the APK with a resumable `curl -L -C -` loop, then run `adb install -r`.
- The local Gradle build is not practical here, because it wants the NDK (about 1 GB).
- **Expo SDK 58 ships native modules as prebuilt AARs** (`local-maven-repo`), so a patch to a module's Android source does nothing unless the module is listed in `expo.autolinking.android.buildFromSource` in `package.json`. `expo-camera` is, for `patches/expo-camera@58.0.15.patch` (persistent recording, so the camera can switch while filming). Check a build with `unzip` + `grep` on `classes*.dex` for a patched field name.
- On Android the responder grant (onPressIn) can arrive before the bubbled onTouchStart: tell the first finger from a second by `touches.length`, not by order.
- Git Bash mangles `adb shell` paths: prefix the command with `MSYS_NO_PATHCONV=1`.
- Files are checked out with CRLF line endings, so normalise `\r\n` before scripted string replacements.
- The round gear floating on the right is the dev client's menu button. A long press there can open the element inspector.
- Don't take screenshots or tap the phone while the user is using it, because the screen shows their personal apps.

## Still open

- **Release (`preview`) build for the demo phones:** faster cold start, and no dev menu.
- **Timetable:** empty until someone calls `POST /api/schedule/import` for the night.
- **iPhone:** B owns it (Live Activity, `widgets/`).
- **Idea for later (user, 12 Dec):** film with the front and back cameras at once, BeReal style. On Android, CameraX concurrent camera with `CompositionSettings` (front camera as a picture-in-picture), in a small native module of our own, since expo-camera doesn't expose it. On iPhone, `AVCaptureMultiCamSession`.
