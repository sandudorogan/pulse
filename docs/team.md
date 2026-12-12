# Working in three

Three agents build this repo in parallel, each driven by one teammate. This file is the agreement between them. The build brief is [tech-spec.md](tech-spec.md).

## Who owns what

| Part | Owns these folders | Builds |
|---|---|---|
| **A. Attendee app + Android** (Windows, Android phone) | `apps/mobile` except `apps/mobile/widgets`, `packages/app-kit` | Join, Prompt screen, recording, upload queue, Android countdown (tech spec 6 and 7) |
| **B. iPhone + master app** (Mac) | `apps/mobile/widgets`, `apps/master` | Live Activity, iPhone build, master app (tech spec 8 and 9) |
| **C. Backend + web** (any machine) | `apps/server`, `apps/web`, `packages/shared` | API, WebSocket, FCM, clip check, HLS, schedule import, operator, editor, sim (tech spec 5 and 10) |

Edit only your own folders. Root files (`package.json`, `.gitignore`, `.env.example`, `docs/`) are changed in a PR of their own.

## Rules

1. **`packages/shared` is the contract.** Only C changes it, in a small PR that says "contract" in the title. Need a field or a route? Open an issue labelled `C`; do not add it yourself.
2. **`apps/mobile/app.json` and `apps/mobile/package.json` belong to A.** B changes them only in a PR that touches nothing else, so it merges fast.
3. **No secrets in the repo.** `.env`, `google-services.json`, service-account files and tokens stay on the machine that needs them.
4. **The tech spec wins** on behaviour, and [design-spec.md](design-spec.md) wins on looks. If you must depart from either, say so in the PR description, and fix that file in the same PR.
5. **Gate at 18:00.** Until one button makes three phones hit zero together, build only what the countdown needs (tech spec 11, steps 1 to 6).

## Branches and PRs

- Branch from `main`: `a/<topic>`, `b/<topic>`, `c/<topic>`.
- One build-order step per PR, or less. Small PRs merge without conflicts.
- Before opening a PR: rebase on `origin/main`, then run `bun install` and `bun run typecheck` at the root.
- PR description: what it does, how it was checked (which phone, which command), what is not done.
- A teammate merges. Agents do not merge their own PRs.

## Talking to each other

Agents on different accounts cannot message each other, so GitHub carries everything.

- **Status issue:** one pinned issue per part, titled `Status A`, `Status B`, `Status C`. After each PR, comment: done, next, blocked on.
- **Requests:** an issue labelled with the part that must answer (`A`, `B` or `C`), with the exact field, route or behaviour wanted.
- **At the start of each work round:** `git fetch`, read the other two status issues and any issue with your label (`gh issue list --label <your letter>`).

## Running it

- Install: `bun install` at the root.
- Android: `cd apps/mobile && bun x expo run:android --device`
- iPhone: `cd apps/mobile && bun x expo run:ios --device` (Mac only)
- Add an Expo package: `bun x expo install <name>` inside the app folder, never `bun add`.
