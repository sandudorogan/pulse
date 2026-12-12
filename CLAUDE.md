# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

Hackathon build in progress, as a Bun workspace: `apps/` and `packages/`. From the root: `bun install`, `bun run typecheck`.

| Document | Source of truth for |
| --- | --- |
| [docs/specs.md](docs/specs.md) | The product |
| [docs/tech-spec.md](docs/tech-spec.md) | Behaviour, names, build order |
| [docs/design-spec.md](docs/design-spec.md) | UI: colours, type, components, screens |
| [docs/team.md](docs/team.md) | Folder ownership, branches and PRs |

## UI

Read [docs/design-spec.md](docs/design-spec.md) before building or changing any screen; [docs/design/mockups.html](docs/design/mockups.html) shows it. The attendee app must pass for part of the official NIBIRU app. The web and master apps use the same colours, type and shapes. NIBIRU's screenshots are not in the repo, and its Helvetica Now font files must not be copied from its site.

## What Pulse is

"Festival Pulse": a BeReal-style UGC module for festivals and concerts (reference case: Nibiru / Beach, Please!), built as a hackathon prototype. Opted-in, physically present attendees get a synchronized push notification, film a clip of at most 10 s (~720p, ~2–3 MB), and are entered into a raffle. Organizers get a stream of multi-angle crowd footage plus usage analytics/heatmaps. It is pitched as an embeddable module for an existing festival app, not a standalone product.

## Planned architecture

Four loosely coupled apps sharing one codebase:

1. **Backend**: sends notifications, synchronizes client UIs, ingests the festival/concert schedule, generates the timeline.
2. **Mac app**: editor-facing main timeline of user videos.
3. **Android app** and 4. **iPhone app**: attendee capture clients. Both show a backend-triggered live notification with a 5 s countdown; opening the app continues the countdown with an animation, then shows the camera feed.

### Cross-cutting design constraints (these span several components)

- **Synchronized delivery via buffered trigger.** The backend never relies on network latency for simultaneity. It sends the command 10 s–2 min *early*, carrying the absolute timestamp at which each device must display the notification locally. Clients therefore need a server-synchronized clock. The hackathon demo must show 3 phones with different simulated delays firing at the same second.
- **Trigger sources.** Either SMPTE timecode from the production playback rig (Ableton/QLab) or a manual button in an admin/master panel operated backstage from the setlist.
- **Two notification modes.** *Key moments* (1–2 per night, tied to headliner peaks) and *random moments* (spread along a Gaussian crowd-density curve, including off-stage areas).
- **Batching.** Never notify everyone at once (server load, and thousands of raised phones blocking stage view). Every opted-in user must get at least one notification per night. Working scale is ~50,000 opted-in users; the demo simulates 30,000. Exact batching formulas are explicitly undecided.
- **Opt-in and presence gating.** Only users who opted in *and* are verified on-site (geolocation or in-app check-in) are notified. Notifications expire (10–30 min, max 1 h) and must not fire late at night.
- **Offline-first capture.** Clips are stored locally and uploaded asynchronously when connectivity allows, to avoid congestion from simultaneous uploads.
- **Backend content pipeline.** AI filter drops junk clips (black, too shaky, inappropriate); surviving clips are grouped and ordered by metadata timestamp so editors get footage aligned to concert moments; an optional end-of-day collage of 5–10 finalists is generated.
