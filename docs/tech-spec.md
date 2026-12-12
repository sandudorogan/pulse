# Tech spec plan

Build brief for the Festival Pulse apps: backend, web app (operator panel and editor), attendee app for Android and iPhone, and the master iPhone app. It is written to be handed to a coding agent on Saturday and followed from top to bottom.

- **Status:** design only. Checked against the Expo, Android, Apple, Firebase, Bun and Hono docs on 10 Dec 2026. Nothing here has run on a phone yet.
- **No code before the event** (rule 5.2). This page holds names, fields and steps, and no code.
- **Sources:** Specs, Plan, Mockups and the 10 Dec meeting. Where they disagree, this page follows the newest decision.
- **Look:** [design-spec.md](design-spec.md) is the UI guide, with pictures in [design/mockups.html](design/mockups.html). The older mockups show the flow only. For colours, type, shapes and screen layout, follow the guide.

## 1. Done means

The build is done when this run works end to end on two Android phones and one iPhone:

1. Three phones join. The operator panel lists them with their clock offsets.
2. The operator sets delays of 0, 3 and 6 s and presses Fire with a 15 s lead.
3. The two Android phones are locked. The iPhone is unlocked with the app open. Each shows its native countdown when its command arrives, and all three hit zero within half a second of each other.
4. A tap opens the app on the same countdown, then the camera. Holding the screen records. The ring closes at 10 s and the clip is saved.
5. One phone is in airplane mode. Its clip waits and uploads when the signal is back.
6. The clips show up in the editor within about 10 s, placed on the timeline at that prompt. A clip filmed with the lens covered is rejected by the filter.
7. The master iPhone photographs a printed program. After a check on the phone, the schedule shows on the editor timeline.
8. The master iPhone films the stage from a tripod. Its feed is the editor's main track, a few seconds behind live. Opening a clip plays it next to the master feed at the same moment.
9. The simulation page shows the batch plan for 30,000 users.

## 2. Decisions already made

| Topic | Decision |
| --- | --- |
| Codebase | One TypeScript repo. All apps share one package of types and rules. |
| Phones | Expo SDK 58 (React Native 0.88) development builds. Expo Go cannot do push. |
| Backend | Bun + Hono, SQLite (`bun:sqlite`, WAL), files on local disk. Runs in Docker on one server (`apps/server/compose.yaml`). Where this spec says "the Mac" for the backend, it means that server. |
| Web | One React + Vite app for the operator panel, the editor and the simulation. No native Mac shell. |
| Countdown | Native on both phones. Android: a notification with the system timer, promoted to a Live Update on Android 16+. iPhone: a Live Activity that the app starts itself when the command arrives. |
| Delivery | Android: FCM data push, so it works on a locked phone. iPhone: WebSocket only, so the app must be open when the command arrives. Decided 12 Dec. No Apple push, so no paid Apple Developer account. |
| Sync rule | The server sends `showAt`, the moment filming starts. The countdown appears when the command arrives, and every countdown ends at `showAt`. No exact-alarm permission. This replaces the 8 Dec idea of showing the notification at the same instant: an iPhone cannot schedule that, and Android would need an extra permission screen. |
| Recording | Hold to record, back camera, 10 s max, auto-stop. One clip per prompt. Filming late is allowed until the prompt expires, and the clip is marked late. |
| Permissions | Asked at Join now: notifications, camera, microphone. Refuse one and you are not enrolled. |
| Batches | A batch gets its prompt at the same moment, so its clips line up. Different batches get different moments. At most 3 prompts per person per night. |
| Master iPhone | A separate app on its own iPhone, with two modes. Schedule import: photograph the printed program and get the schedule back from a vision model on DeepInfra. Recorder: on a tripod, film the stage nonstop in 6 s segments, which become the editor's main track. |
| Editor | One screen: timeline and query filters on top, clip grid with its own filters below. |
| Demo | The video comes first. The live demo runs on our own phones, and a screen recording of a good run is kept as backup. |

## 3. Repo layout

| Path | Holds |
| --- | --- |
| `packages/shared` | Zod schemas, constants, clock-sync maths, batch planner. No platform code. |
| `apps/server` | Bun + Hono backend. |
| `apps/web` | React + Vite: `/operator`, `/editor`, `/sim`. |
| `apps/mobile` | The attendee app: Expo, for Android and iPhone. |
| `apps/mobile/modules/pulse-countdown` | Local Expo module in Kotlin: the Android countdown notification. |
| `apps/mobile/widgets` | The iPhone Live Activity layout (`expo-widgets`). |
| `apps/master` | The master iPhone app: Expo, iPhone only. Schedule import and recorder. |
| `packages/app-kit` | Code both Expo apps use: API client, clock sync, upload queue, theme. |
| `data/` | SQLite file, clips, master-feed segments, frames. Git-ignored. |
| `docs/` | Specs, plus the library list and AI-use notes for hand-in. |

- Bun workspaces at the root. `android/` and `ios/` are generated by `npx expo prebuild` and stay out of git.
- The Android owner builds with `npx expo run:android --device` on Windows. The iPhone owner builds with `npx expo run:ios --device` on the Mac.
- Pick one app identifier once (for example `app.festivalpulse.demo`) and use it as Android package, iOS bundle id and Firebase app. The URL scheme is `pulse`.
- The master app has its own bundle id (for example `app.festivalpulse.demo.master`) and is built with `npx expo run:ios --device` from `apps/master`.

## 4. Shared rules (`packages/shared`)

### Constants

| Name | Value | Meaning |
| --- | --- | --- |
| `LEAD_SECONDS` | 15 (range 5–60) | Time from Fire to `showAt`. |
| `EXPIRY_SECONDS` | 600 | How long after `showAt` a clip still counts. |
| `RECORD_MAX_SECONDS` | 10 | Auto-stop. |
| `RECORD_MIN_SECONDS` | 2 | Shorter takes are thrown away. |
| `VIDEO` | 720p, H.264, 2 Mbps | About 2.5 MB per clip. |
| `SEGMENT_SECONDS` | 6 | Master-feed segment length. |
| `MAX_PROMPTS_PER_NIGHT` | 3 | Per person. |
| `BATCH_SIZE` | 4,000 | People per prompt in the simulation. |

### Prompt message

The same fields travel on every channel: FCM data, WebSocket and REST. FCM values are sent as strings.

| Field | Type | Meaning |
| --- | --- | --- |
| `promptId` | string | Also the dedupe key on the phone. |
| `kind` | `key` or `random` | Key moment or random moment. |
| `label` | string | Shown in the notification, for example the stage name. |
| `showAt` | UTC ms, server clock | Countdown zero. Filming starts. |
| `expiresAt` | UTC ms, server clock | After this the prompt is closed. |
| `showAtDevice`, `expiresAtDevice` | UTC ms, that phone's clock | For native countdowns. See clock sync. |

### Clock sync

- `GET /api/time` returns the server time. The phone asks 5 times and keeps the sample with the shortest round trip.
- Offset = server time + half the round trip − phone time. The phone stores it and sends it to the server at sign-up and on every return to the foreground.
- In the app, countdowns run on server time (phone time + offset).
- Native countdowns cannot run our code, so their times are converted to the phone's clock: `showAtDevice` = `showAt` − offset. The server does this for the Android push. The iPhone app does it itself before it starts the Live Activity.

### Batch planner

A pure function, used by the simulation page.

- **Input:** number of users, batch size, max prompts per person, night window, key moments, number of random moments, a seed.
- **Moments:** random moments are drawn from a bell curve over the night, so most land at peak crowd.
- **Batches:** users are shuffled once with the seed. Each moment takes the next batch from that list and wraps around. One pass over the list is a round: users ÷ batch size moments, rounded up.
- **Rules it must hold:** every user gets at least one prompt, nobody gets more than three, nobody gets two prompts less than 30 minutes apart.
- **Output:** per moment, the time and the batch size, plus coverage numbers (share of users reached; prompts per user as minimum, average and maximum).

## 5. Backend (`apps/server`)

### Tables

| Table | Main columns |
| --- | --- |
| `devices` | `id`, `platform`, `name`, `push_token`, `joined`, `clock_offset_ms`, `sim_delay_ms`, `last_seen_at`, role |
| `prompts` | `id`, `kind`, `label`, `show_at`, `expires_at`, `created_at` |
| `deliveries` | `prompt_id`, `device_id`, `channel`, `planned_send_at`, `sent_at`, `push_result`, `received_at`, `opened_at` |
| `clips` | `id`, `prompt_id`, `device_id`, `recorded_at`, `duration_ms`, `late`, `file`, `thumb`, `status`, `reject_reason`, `brightness`, `ai_json`, `uploaded_at` |
| `segments` | `id`, `device_id`, `seq`, `started_at`, `duration_ms`, `file` |
| `schedule_slots` | `id`, `night`, `stage`, `artist`, `starts_at`, `ends_at`, `end_guessed`, `source`. Filled by the schedule import. |
| `jobs` | `id`, `type`, `ref_id`, `state`, `attempts`, `error` |

Clip `status` is one of `uploaded`, `kept`, `rejected`, `review`. All times are UTC ms on the server clock. A device's role is attendee or master. A master device is never a prompt target.

### HTTP API

Everything sits under `/api` and requires the header `x-pulse-key`.

| Method and path | Used by | Does |
| --- | --- | --- |
| `GET /time` | phones | Server time for clock sync. |
| `POST /devices` | phones | Create or update: id, platform, name, role, push token, clock offset. |
| `POST /devices/:id/join` | phones | Marks the phone enrolled, after all three permissions are granted. |
| `GET /devices`, `PATCH /devices/:id` | operator | List phones. Set name and simulated delay. |
| `POST /prompts` | operator | Fire: kind, label, lead, expiry, optional device list. |
| `GET /prompts`, `GET /prompts/:id` | web | History. One prompt with its deliveries and counts. |
| `GET /prompts/active?deviceId=` | phones | The open prompt for this phone, if any. Called on every app open. |
| `POST /prompts/:id/ack` | phones | `received` or `opened`, with the time. |
| `POST /clips` | phones | Multipart upload: file, clip id, prompt id, device id, `recordedAt`, duration. The same id twice is accepted and ignored. |
| `GET /clips`, `PATCH /clips/:id` | editor | Filter by prompt, time range and status; sort; search. Keep or reject by hand. |
| `POST /segments` | master app | Multipart upload: file, `seq`, `startedAt`, duration. |
| `GET /segments` | editor | Segment list, for drawing the main track. |
| `GET /master/live.m3u8` | editor | The master feed as one HLS stream. |
| `POST /schedule/import` | master app | The night and its slots from the schedule import. Validates them and replaces that night's slots. |
| `GET /schedule` | editor | Stages, artists and times, for the top filters and the schedule track. |

Clip files, thumbnails and HLS segments are served as static files from `data/`. The built web app is served by the same server.

### WebSocket `/ws`

- Phones connect while the app is open and get `prompt` messages. This is the foreground path and the Android fallback. For iPhones it is the only path. The server pings every 15 s, so a dead connection is noticed.
- The web app connects as a panel and gets `device`, `delivery`, `clip` and `segment` events, so both screens update live. A schedule import sends a schedule event, and the editor reloads the schedule.
- Use the WebSocket and static-file helpers of Hono's Bun adapter. Take the import path from the current Hono docs.

### Firing a prompt

1. `showAt` = now + lead. `expiresAt` = `showAt` + expiry. Save the prompt.
2. For each enrolled target phone, plan a send at now + that phone's simulated delay.
3. At the planned time, send on WebSocket if the phone is connected, and send the FCM push to Android phones as well. An iPhone gets the command only over WebSocket. The phone ignores a `promptId` it has already handled.
4. Record the push result and each ack. The panel shows how many seconds before `showAt` each phone got the command.

No retries in the build. A phone that misses the command still sees the prompt when the app is opened. An iPhone that is not connected at Fire shows as not connected in the panel.

### Push to Android (FCM HTTP v1)

- Use `firebase-admin` with the service-account file. If it misbehaves under Bun, call the HTTP v1 send endpoint directly with a service-account token.
- Data-only message: `data` holds the prompt fields, `android.priority` is `high`, `android.ttl` is the seconds left until `showAt` plus 60.
- Do not put `title` or `message` inside `data`. `expo-notifications` would then show a notification of its own.

### Clip check

Job type `clip_check`. Two run at a time, and their state is kept in `jobs` so a restart resumes them.

1. `ffprobe` reads duration and streams. No video stream, or under 2 s: `rejected`, reason `too_short`.
2. `ffmpeg` cuts three frames at 10 %, 50 % and 90 % of the clip, 512 px wide. The middle one is the thumbnail.
3. `ffmpeg` with `blackdetect` and `signalstats` gives the share of black time and the average brightness. Over 80 % black: `rejected`, reason `too_dark`. Brightness is stored for sorting.
4. A DeepInfra vision model looks at the three frames: `Qwen/Qwen4-35B-A3B` through the OpenAI-compatible endpoint, reasoning off, JSON schema output. Fields: `usable`, `offensive`, `reasons` (dark, blurry, shaky, covered lens, offensive, other), `description` (15 words at most), `tags`.
5. `usable` and not `offensive`: `kept`. Otherwise `rejected` with the reasons. Three failed attempts: `review`.

- The API key lives only in the server's environment.
- The editor labels these results as an AI check (rule 9.2).
- Keep the model call behind one function. The Plan leaves open moving this check to DeepInfra, so that the build needs one provider.

### Master feed

Job type `segment_remux`.

1. Save the uploaded MP4. Remux it to one MPEG-TS file with `ffmpeg -c copy`, with no re-encode, through the HLS muxer (`single_file`): beside the `.ts` it writes a `.m3u8` index of byte ranges of about `SEGMENT_SECONDS`, cut at keyframes. Cut one small frame from it as well, for the timeline strip.
2. `live.m3u8` is built on each request from the `segments` table in `seq` order: an event playlist (version 4) with target duration 7 or the longest piece, and for each segment a discontinuity tag, its `PROGRAM-DATE-TIME` from `started_at`, then each of its byte ranges with its duration. A long stage video or the sample thus plays a few seconds at a time instead of downloading whole first. The pieces add up to the segment's probed duration.

The editor's player reads at most two segments ahead (`maxBufferLength`), not the hls.js default of up to 60 MB.
3. Missing segments are skipped. They show up when they arrive.

### Schedule import

`POST /schedule/import` takes what the master app sends: `night` (a date) and `slots`. Each slot has `stage`, `artist`, `startsAt` and `endsAt` as clock times (`HH:MM`, as printed), and `endGuessed`.

1. Check every slot: stage and artist are not empty, and both times parse. A slot that fails is left out and reported back.
2. Turn the clock times into UTC ms, using the night's date in the Europe/Bucharest time zone. Use the supplied `startDay` and `endDay` offsets from the night date (0–6). For older clients without offsets, times before noon belong to the next day.
3. Reject non-increasing intervals. With an explicit start day, an empty end marks a start-only event. Store it with equal timestamps.
4. In one transaction, delete that night's slots and insert the new ones.
5. Answer with the number of stored and rejected slots, and send the schedule event to the panels.

- Validate here even though a person has already checked the rows on the phone. The shape of a model's output is never trusted.
- Fallback: `data/schedule.json` in the same shape, posted to the same endpoint by a small script.
- A schedule made up for the demo is labelled as made up (rule 9.5).

### Environment

In `.env`, never committed, with a `.env.example` beside it: `PORT`, `PUBLIC_URL`, `PULSE_KEY`, `DATA_DIR`, `FCM_SERVICE_ACCOUNT`, `DEEPINFRA_API_KEY`.

### Network

- Phones reach the server over HTTPS: a reverse proxy on the Docker host that passes WebSockets, or the compose `tunnel` profile (a Cloudflare quick tunnel).
- The address changes on each start, so the app's hidden settings screen can change the server address without a rebuild.
- Phones stay on mobile data or on our own hotspot. Putting phones on the venue Wi-Fi needs the organizers' consent (rule 5.8).

## 6. Phone app, shared part (`apps/mobile`)

The attendee app: one Expo app for both platforms. Everything in this section is shared code.

**Packages:** `expo-dev-client`, `expo-router`, `expo-notifications`, `expo-task-manager`, `expo-camera`, `expo-file-system`, `expo-haptics`, `expo-keep-awake`, `expo-widgets`, `@expo/ui`, `react-native-reanimated`, `react-native-svg`. Install them with `npx expo install`, so the versions match the SDK.

### Screens

| Screen | What it does |
| --- | --- |
| Home | A festival-app style home with the Join Festival Pulse sheet. After joining it shows "You are in" and the last prompt. |
| Join | Explains the raffle in two lines, then asks the three permissions in order. One line under the button covers image consent and raffle rules. |
| Prompt | Countdown, camera ready, recording, done, saved. |
| My clips | The phone's own clips with their upload state. |
| Settings | Hidden behind a long press on the logo. Server address, device name, clock offset, test countdown, keep screen awake. |

### Sign-up and Join

1. First launch: create a device id, keep it in storage, run clock sync, `POST /devices`.
2. Join now: on Android create the notification channel first, then ask for notifications, camera and microphone.
3. All three granted: an Android phone gets its push token from `getDevicePushTokenAsync` and sends it. An iPhone sends no token. Then `POST /devices/:id/join`.
4. Any refused: the phone stays not enrolled. Show what is missing and a button to the system settings.

### How a prompt reaches the app

| App state | Path |
| --- | --- |
| Open | WebSocket `prompt` message, then the Prompt screen straight away. An iPhone also starts its Live Activity (section 8). |
| Background or closed | Android: native countdown from the push (section 7). A tap opens the app. iPhone: nothing arrives until the app is opened. |
| Any open or resume | `GET /prompts/active`. If a prompt is open and not filmed yet, go to the Prompt screen. This also covers a tap that carries no link. |

### Prompt screen states

| State | When | Shows |
| --- | --- | --- |
| Countdown | Before `showAt` | A large number counting down on server time, with the camera already warming up behind it. |
| Ready | From `showAt` to `expiresAt` | Full-screen camera, a close button, the 10 s label and a pulsing hold target at the bottom centre. |
| Recording | Finger down | REC mark, timer and a ring around the button that fills over 10 s. |
| Done | Release after 2 s, or 10 s reached | The ring closes, the button turns into a check, one haptic tap. |
| Saved | After Done | Raffle entry, upload state and a button to My clips. |
| Expired | After `expiresAt` | A short note that this moment has passed. |

### Recording

- `CameraView` in video mode, back camera, 720p, 2 Mbps. On iPhone, set the codec to H.264 in the record options, because the bitrate setting needs a codec.
- Finger down starts `recordAsync` with a 10 s maximum. Finger up calls `stopRecording`.
- Under 2 s: delete the file and return to Ready.
- `recordedAt` is the server time at finger down. A clip started more than 10 s after `showAt` is marked late.
- Move the file from the cache into the app's documents folder under the clip id, then add it to the upload queue.

### Upload queue

- A list kept on disk: clip id, file, fields, attempts, state.
- It runs after each save, on app start, on return to the foreground, and on a timer while items wait.
- Upload as multipart with the `File` upload method of `expo-file-system`. Check the option names in the SDK 58 docs. Any 2xx answer counts as done.
- Retry after 2, 5, 15 and 30 s, then every 60 s.
- Uploads run while the app is open. Background upload is not part of the build.

### Look

- Follow [design-spec.md](design-spec.md): sections 3 to 6 for tokens and components, section 7 for each screen, section 8 for both countdowns.
- All colours, fonts, radii and spacing live in one theme file in `packages/app-kit`.
- Animations with Reanimated: countdown number, pulsing hold target, ring, check.

## 7. Android

### Wake-up

- A task defined at the top level of the app's entry file with `TaskManager.defineTask` and registered with `Notifications.registerTaskAsync`.
- It receives the data message as a JSON string, even after the app was swiped away. It calls the native module, then sends the `received` ack.
- The path to `google-services.json` goes in `expo.android.googleServicesFile`.

### Native module `pulse-countdown`

Created with `npx create-expo-module@latest --local`.

| Function | Does |
| --- | --- |
| `showCountdown(prompt)` | Shows the countdown notification for this prompt. |
| `cancel(promptId)` | Removes it. Called when the clip is saved or the prompt expires. |
| `canPromote()` | Says whether Live Updates are allowed for the app. |
| `openPromotionSettings()` | Opens the system screen for it. |

### Step A: the notification

This alone is enough to pass the 18:00 gate.

- Channel `pulse_prompt`, high importance, with a vibration pattern. A channel cannot be changed after it is created, so settle the pattern before the first install or change the channel id.
- Ongoing, title set, standard style, alert only once.
- `setWhen(showAtDevice)`, `setUsesChronometer(true)`, `setChronometerCountDown(true)`. The system draws the timer.
- A tap opens `pulse://prompt/<promptId>`.
- `setTimeoutAfter` at `expiresAtDevice`, so the notification always goes away.

### Step B: exact behaviour at zero

- `showCountdown` starts a foreground service of type `shortService` that owns the notification. A high-priority FCM message is what allows this start from the background.
- At `showAt` minus 5 s it vibrates. At `showAt` it swaps the notification for "Film now", vibrates again and stops itself.
- The service may live for about 3 minutes, so a lead above 170 s uses step A only.
- If the start is refused (`ForegroundServiceStartNotAllowedException`, which happens when FCM lowered the priority), fall back to step A.

### Step C: Live Update (Android 16+)

- Manifest permission `android.permission.POST_PROMOTED_NOTIFICATIONS`. There is no dialog for it.
- Request promotion on the same notification with `setRequestPromotedOngoing`, from a recent `androidx.core` (1.17 or newer).
- Keep it promotable: ongoing, title set, standard style, no custom layout, not colorized, not a group summary.
- The status-bar chip shows the timer while it is above zero. Older phones show the same notification unpromoted.
- If `canPromote()` is false, the Join screen offers the settings shortcut. It is optional and does not block enrolment.

### Manifest and phone settings

- From the module's manifest: `FOREGROUND_SERVICE`, `POST_PROMOTED_NOTIFICATIONS`, `VIBRATE`, and the service with `foregroundServiceType="shortService"`.
- On the demo phones, set the app's battery use to unrestricted, so the system does not put it to sleep.

## 8. iPhone

**Decided 12 Dec:** the iPhone gets its command over WebSocket only. There is no Apple push, so no paid Apple Developer account and no APNs key are needed.

**What this means:** the app must be open and the phone unlocked when the command arrives. iOS closes the connection a few seconds after the app goes to the background. Once the Live Activity has started, the phone can be locked, and the countdown stays on the lock screen and in the Dynamic Island.

**Needs:** iOS 16.4 or newer (the SDK minimum) and an Apple ID signed in to Xcode on the Mac. A free account signs builds that work for 7 days.

### Setup

- `expo-widgets` config plugin. Leave `enablePushNotifications` off and leave the default app group.
- Do not add a `widgets` entry for the activity. The docs warn that it breaks the build.
- `expo-notifications` config plugin with `enableRemoteNotifications: false`, so the iPhone build carries no push entitlement. The package stays, for the permission dialog and for Android.

### The activity

A file in `apps/mobile/widgets`, made with `createLiveActivity('PulseCountdown', …)`.

- The layout function starts with the `'widget'` directive. Inside it: no hooks, no imports, no values from outside the function. Only `@expo/ui/swift-ui` components.
- Props: `promptId`, `label`, `showAtDevice`, `expiresAtDevice`, all plain values.
- `banner` (lock screen): "Festival Pulse", the label, and a `Text` with `timerInterval` from now to `showAtDevice`, counting down. The system draws the timer.
- `compactLeading`: an icon. `compactTrailing`: the same timer. `minimal`: the icon.
- The layout cannot change by itself at zero, so its words must also make sense at 0:00. Use "Tap to film".

### Starting it

1. A `prompt` message arrives on the WebSocket.
2. The app works out `showAtDevice` and `expiresAtDevice` from its stored clock offset.
3. It calls `PulseCountdown.start(props, 'pulse://prompt/<promptId>')`, gives one haptic tap and goes to the Prompt screen.
4. The Prompt screen runs the in-app countdown. The Live Activity is what the user sees after locking the phone or leaving the app.
5. A second haptic tap at zero.

If `start` fails, for example because Live Activities are switched off in the iPhone's settings, carry on with the in-app countdown alone.

### Staying connected

- While the phone is enrolled and the app is open, keep the screen awake with `expo-keep-awake`. A phone that locks itself drops the connection. The hidden settings screen has a switch for this.
- Reconnect the WebSocket on every return to the foreground, and on a 2 s timer while it is down. After each reconnect, call `GET /prompts/active`.
- Home shows a small connected or not connected mark.

### Ending and limits

- When the clip is saved or the prompt has expired, end every instance from `PulseCountdown.getInstances()` with immediate dismissal.
- An iPhone with the app closed or in the background gets no command. It sees the prompt only if the app is opened before `expiresAt`.
- Starting the countdown by push is not in the build. It would need a paid Apple Developer account, an APNs key and iOS 17.2.

## 9. Master iPhone app (`apps/master`)

Look: [design-spec.md](design-spec.md) section 9.

A second Expo app, iPhone only, for the organizer's phone. It has two modes: schedule import and recorder. It is not an attendee phone, so it never joins and never gets a prompt.

**Needs:** its own iPhone on iOS 16.4 or newer. It uses no push and no widgets, so a free Apple account signs it.

**Packages:** `expo-dev-client`, `expo-router`, `expo-camera`, `expo-image-manipulator`, `expo-file-system`, `expo-keep-awake`, `expo-secure-store`, `expo-battery`.

**From `packages/app-kit`:** API client, clock sync, upload queue, theme.

### Screens

| Screen | What it does |
| --- | --- |
| Home | "Pulse Master", a switch between Schedule and Recorder, and a settings button. |
| Schedule, capture | Camera in picture mode with a frame guide: "Fit the program in the frame". |
| Schedule, check | The parsed schedule grouped by stage. Guessed values are marked. Tap a row to fix it. Buttons: Retake and Send to Mac. |
| Recorder | Landscape. Live time, link to the Mac, segments sent, battery, free space. Hold to stop. |
| Settings | Server address, access key, DeepInfra token, night date, device name. |

On first launch the app creates a device id, runs clock sync and calls `POST /devices` with the role `master`.

### Schedule import

1. Take the photo with `CameraView` in picture mode.
2. Shrink it to 2,048 px on the long side as JPEG with `expo-image-manipulator`, and read it as base64.
3. Send it to DeepInfra's OpenAI-compatible endpoint, `https://api.deepinfra.com/v1/openai/chat/completions`, with the header `Authorization: Bearer <token>`. The message content has one text part with the instructions and one `image_url` part whose URL is `data:image/jpeg;base64,<data>`.
4. Ask for structured output: `response_format` of type `json_schema` with `strict`, a low temperature, and a `max_tokens` large enough for a full program.
5. Parse the answer. If it was cut off (finish reason `length`) or does not match the schema, show the error with Retake and Try again.
6. Show the check screen. Send to Mac calls `POST /schedule/import`.

- **Model:** a vision model from DeepInfra's list. The docs' own example is `Qwen/Qwen3-VL-235B-A22B-Instruct`. Keep the id in one constant, and check on the model's page that it supports JSON output.
- **Schema:** Each slot has a stage, title (`artist`), kind, and start and end times with calendar day offsets. Day 0 is the first date shown. Set the night in Settings to that date.
- **Instructions to the model:** read every stage and every act, copy names as printed, never invent an act, and leave out what cannot be read. Return null for missing ends. Master estimates missing interval ends from the next event on the same stage and sets `endGuessed`. Milestones and open-ended events keep only their start.
- **Why the check screen exists:** DeepInfra's docs warn that a model in JSON mode may fill in a value instead of saying it does not know. Rows with `endGuessed` are marked with a question mark.
- **Token:** the account's API key never goes into the app or the repo. Create a scoped token in DeepInfra (a scoped JWT) limited to this one model, with a spending limit and an expiry of a few days. Type it into Settings. The app keeps it in `expo-secure-store`.

### Recorder

- Held in landscape on a tripod, with the screen kept awake.
- `CameraView` in video mode, back camera, 720p, 2 Mbps, H.264.
- Records 6 s, saves, starts the next recording at once, and uploads finished segments one at a time, in order, to `POST /segments`.
- Each segment carries `seq`, `startedAt` on server time and its measured duration.
- A short gap between segments is expected and accepted. If uploads fall behind, recording goes on, segments wait on the phone, and the queue drains later.
- A segment is deleted from the phone once the server confirms it.
- The top bar shows the live time and whether segments are reaching the Mac. The bottom bar shows segments sent out of segments recorded, battery and free space.
- Stopping takes a long press, so a bump cannot end the recording. The mode switch is locked while recording.

## 10. Web app (`apps/web`)

React + Vite + TypeScript, Tailwind for styling, `hls.js` for the master feed. It uses the same API and WebSocket as the phones.

Look: [design-spec.md](design-spec.md) section 10, which lists the theme values for `src/style.css`.

### `/operator`

| Area | Content |
| --- | --- |
| Phones | Name, platform, enrolled, connected, last seen, clock offset, delay field (0–10 s). |
| Fire | Kind, label, lead, expiry, target (all enrolled or a selection) and one large Fire button. |
| Live prompt | Countdown to `showAt` on the server clock. One row per phone: sent, received (seconds before `showAt`), channel, opened, clip uploaded. |
| Counts | Sent, received before `showAt`, late, clips in, kept, rejected. |
| History | Earlier prompts with the same counts. |

### `/editor`

One screen.

| Area | Content |
| --- | --- |
| Query filters (top) | Night, stage, artist, prompt. They choose what the timeline shows. |
| Timeline | Time ruler, imported schedule track, master-feed track drawn as a strip of frames with gaps visible, clip-density track and a marker per prompt. Click a marker or drag a range to select a moment. |
| Main player | The HLS stream. Its position follows the selection, mapped through the segments' date-time tags. |
| Clip grid (bottom) | Thumbnails for the selected moment: phone name, offset from `showAt`, duration, status, AI description. New clips appear live. |
| Grid filters | Status, on time or late, brightness, sort (time, brightness, duration), search in description and tags. They narrow only the grid. |
| Clip view | Plays the clip next to the master feed at the clip's `recordedAt`. Keep and Reject buttons. |

### `/sim`

- **Inputs:** users (30,000), batch size (4,000), max prompts (3), night window, key moments, random moments, seed.
- **Plan:** the output of the shared batch planner, as a bar per moment plus the coverage numbers.
- **Uploads:** 10 % of each batch films, and each upload waits a random time that averages 3 minutes. A second chart shows uploads per minute, to make the point that they do not arrive in one spike.

### `/demo`

The buffer demo on a projector. It only watches; `/operator` fires, and its **Demo view** button opens this page in its own window.

- **Before Fire:** the enrolled phones, each with its delay and clock offset.
- **Countdown:** seconds to `showAt` on the server clock, large. One lane per targeted phone, from Fire to past zero: the delay until `sentAt`, then the phone counting down from `receivedAt`, all ending on one zero line.
- **After zero:** how many phones had the command before zero, then each phone's opened mark and clip.
- Back to the phones 2 minutes after zero.

## 11. Build order

The owners follow the Plan tab. Steps 7 and 8 are shared code, so both platforms get them. The master app (step 10) is its own track. It starts at noon, next to the countdown work.

| Step | Who | Result |
| --- | --- | --- |
| 1 | Backend + web | Repo, workspaces, `/time`, `/devices`, WebSocket and a bare operator page with the phone list. |
| 2 | Android, iPhone | Development build on all three phones. Sign-up, clock sync, WebSocket connected. |
| 3 | Everyone | Fire starts an in-app countdown over WebSocket on three open phones, zero together. This is the fallback, and it is built first. |
| 4 | Android | Step A notification from a push, with the app in the background. |
| 5 | iPhone | Live Activity started by the app on a WebSocket prompt. Then lock the phone and check the lock screen. |
| 6 | Backend + web | FCM sender, delay per phone, acks, delivery rows. |
| Gate, 18:00 | Everyone | One button, two locked Android phones and the iPhone with the app open, zero together. A phone that fails runs the fallback from step 3. |
| 7 | Android | Join screen with permissions, Prompt screen, recording. |
| 8 | iPhone | Upload queue with retry, My clips. |
| 9 | Backend + web | Clip upload, clip check jobs, clip list, editor grid. |
| 10 | Master iPhone, backend | Master app: development build, schedule import end to end, then the recorder. Backend: import endpoint, segments, HLS, master feed as the main track in the editor. |
| 11 | Android | Step B service, step C Live Update, animations, theme. |
| 12 | Backend + web | Timeline, filters, clip view, simulation page. |
| 13 | Everyone | Two full runs of section 1. Record the screen of a good run. Freeze at 08:00. |

## 12. Check these first

Each one is a short test to run before building on top of it.

| Risk | Test | If it fails |
| --- | --- | --- |
| Expo cannot import the shared workspace package | Import one constant from `packages/shared` in the app, in step 2. | Copy the shared files into the app with a sync script. |
| The Android task does not wake after the app is swiped away | Send a data message to a swiped-away app on both Android phones. | Keep the app in recents during the demo and set battery use to unrestricted. |
| The foreground service start is refused | Call step B from the background task and watch logcat. | Ship step A only. |
| Samsung does not promote the notification | Check `canPromote()` and the status bar on the Galaxy S24 Ultra (Android 17). | Leave it unpromoted. Nothing else changes. |
| The Live Activity does not start from the app | Start a test countdown from the hidden settings screen in step 2, then lock the phone. | In-app countdown only on the iPhone. |
| The free Apple account refuses to sign the iPhone build | Build to the iPhone in the first hour. | Check that no push entitlement is left in the build. If the app group is refused, leave `expo-widgets` out of the iPhone build and use the in-app countdown. |
| The iPhone loses the WebSocket while it waits | Leave the iPhone on Home for 10 minutes, then fire. | Shorter server ping, and check that the screen stays awake. |
| The gap between master-feed segments is long | Record 10 segments and measure the gaps. | Accept up to 1 s. Above that, stop and restart on a timer instead of using the maximum duration. |
| The model misreads the printed program | Run the photo of a real program through it three times on Saturday afternoon and compare the results. | Fix the rows on the check screen, try another vision model, or load the hand-written schedule JSON. |
| Two Expo apps in one repo clash over dependencies | Build both apps to a phone during setup. | Give each app its own install, and copy the shared app code into both. |
| `hls.js` stumbles on phone-made segments | Play 10 remuxed segments in Chrome. | Play the MP4 segments one after another from `GET /segments`. |
| The tunnel is blocked or slow at the venue | Open the tunnel address from a phone on mobile data in the first hour. | Server and phones on one hotspot, using the server's local address. |

## 13. Not in the build

Dual camera, SMPTE timecode, promo collage, heatmap and map view, raffle draw, geolocation check-in, native Mac shell, background upload, retakes, user accounts, iPhone countdown started by push, Reveal in Finder and drag into Premiere from the editor.

## 14. Needed on the day

- **Firebase:** a project with the Android app added, `google-services.json` and a service-account key.
- **Apple:** an Apple ID signed in to Xcode on the Mac. A free account is enough. Its builds stop working after 7 days, so build the iPhone app on Saturday.
- **On the server:** Docker with Compose, and a clock synced with NTP. The image carries `ffmpeg` and `ffprobe`.
- **Master iPhone:** a second iPhone on iOS 16.4 or newer, with tripod, power bank and free storage.
- **DeepInfra:** an account, a scoped token for the vision models with a spending limit, and a photo of a real festival program to test with.
- **Hand-in (rule 5.2):** `docs/libraries.md` with every library and AI tool used, and a note of what was AI-generated. Keep it up to date while building.
