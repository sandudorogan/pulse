# Libraries, tools and AI use

For hand-in (hackathon rule 5.2). Update it in the same round as a new dependency. Licences as published on npm on 12 Dec 2026.

## Open-source libraries

### Server and web (`apps/server`, `apps/web`, `packages/shared`)

| Library | Used for | Licence |
| --- | --- | --- |
| hono | HTTP and WebSocket server | MIT |
| @anthropic-ai/sdk | Calling Claude for the clip check | Apache-2.0 |
| zod | Checking requests | MIT |
| react, react-dom | Web pages | MIT |
| hls.js | Playing the master feed | Apache-2.0 |
| @fontsource-variable/inter (Inter) | Web font | OFL-1.1 |
| tailwindcss, @tailwindcss/vite | Styling | MIT |
| vite, @vitejs/plugin-react | Web build | MIT |
| typescript | Type checking | Apache-2.0 |
| @types/bun, @types/react, @types/react-dom | Types | MIT |

### Phone apps (`apps/mobile`, `apps/master`, `packages/app-kit`)

All MIT:

- expo, expo-router, expo-dev-client, expo-constants, expo-linking, expo-status-bar
- expo-camera, expo-file-system, expo-keep-awake, expo-notifications, expo-task-manager, expo-widgets, @expo/ui
- expo-battery, expo-crypto, expo-haptics, expo-image-manipulator, expo-screen-orientation, expo-secure-store
- react, react-native, react-native-safe-area-context, react-native-screens, react-native-svg
- eslint, eslint-config-expo

## Third-party brand assets

The NIBIRU logo (`docs/design/reference/nibiru-logo.svg`, copied into `apps/web/src/assets`) belongs to NIBIRU. Remove it before the repo goes public unless they allow it.

## Programs and services

| Name | Used for |
| --- | --- |
| Bun (MIT) | Runtime, package manager, tests, SQLite |
| SQLite (public domain) | Database |
| FFmpeg (LGPL/GPL, depending on the build) | Remuxing segments, thumbnails, clip check |
| Docker | Running the server |
| cloudflared (Apache-2.0) | HTTPS tunnel to the server |
| Firebase Cloud Messaging | Push to Android |
| Claude API (Anthropic) | The AI clip check |
| DeepInfra | Hosting the vision model below |

## AI

### Tools used to build

- **Claude Code** (Anthropic), as the coding agents described in [team.md](team.md). Some commits in the history name Claude models as co-author.

### AI in the product

- **Qwen3-VL** (`Qwen/Qwen3-VL-235B-A22B-Instruct`, run on DeepInfra): the master app reads a photo of the printed program into a schedule. A person checks the result before it is sent.
- **Claude** (`claude-opus-5-5`, Anthropic API): judges three frames of each uploaded clip, only when `ANTHROPIC_API_KEY` is set. The editor shows its answer as an "AI check", and a person can overrule it.

### What was AI-generated

- The source code and technical documents are written by coding agents, directed by the team.
- Test videos are FFmpeg test patterns and demo schedules use invented act names.

### To confirm before hand-in

- Any other AI tool a teammate used (planning, mockups, presentation video, images).
- That every AI-generated picture or video in the presentation is labelled as such.
