1. Concept & Objective

- Product: A spontaneous crowd-sourced content generation module (UGC – User-Generated Content), inspired by BeReal's mechanics (but positioned under its own branding, e.g., Festival Pulse), designed for festivals and concerts (reference case: Nibiru / Beach, Please!).
- Integration: A feature that integrates easily into the festival's existing app (dedicated backend + minimal integration into the existing UI), so attendees don't have to install a separate app.
- Dual Purpose:
  - For users: A gamified campaign/raffle experience with prizes + a personal timeline of festival moments, easy to share on Instagram/TikTok.
  - For organizers and artists: A steady stream of authentic clips from multiple crowd perspectives (marketing material, aftermovie, next-day promo, or music videos), plus analytics/heatmap data (where and when attendees use their phones, popular vs. dead zones, queues, sponsor booth performance).

2. User Flow

- Location / Check-in Based Opt-in: Upon entering the festival (verified via geolocation or in-app check-in), the user receives an invitation to join the campaign/raffle. Only opted-in users who are physically present receive notifications.
- Synchronized Notification: The user receives a push notification (ideally a Live Notification, with high priority and vibration) prompting them to film on the spot. The notification has an expiration window (e.g., 10–30 minutes or max 1 hour) to preserve spontaneity and avoid disturbing users late at night.
- Video Capture:
  - Duration: Maximum 10 seconds (optional dual-camera, BeReal-style).
  - Compression: ~720p (~2–3 MB/clip) to limit data usage and storage.
- Asynchronous Upload: The clip is saved locally on the device and automatically uploaded to the server when the connection allows, avoiding network congestion from simultaneous uploads.
- Rewards (Raffle / Campaign): Participants who film on time are entered into a raffle (or finalist selection). Prizes can be redeemed as early as the next festival day (e.g., in-app drink tokens, signed merch, tickets, meet-and-greet with the artist, feature in the official video, sponsor prizes).

3. Notification Distribution & Stage Synchronization

- Reference Scale: A busy festival day like Nibiru (~20,000–90,000 attendees; working estimate of ~50,000 opted-in users).
- Trigger Types:
  - Key Moments (1–2 times per night): Synchronized with peak headliner moments (e.g., right before a major chorus on the Main Stage / Secondary Stage) or initiated alongside a partner artist to drive traction.
  - Random Moments: Distributed throughout the night (following the crowd density curve – a Gaussian bell curve) to cover both the start and end of the festival, as well as off-stage areas.
- Batching:
  - Notifications are not sent to all users at once (prevents server crashes and avoids blocking stage visibility with thousands of phones raised simultaneously).
  - Goal: Maximize event coverage with fair distribution (every opted-in user receives at least one notification per night). Exact batching formulas to be defined later.
- Backstage Synchronization & Buffer Mechanism:
  - Trigger Source: Either via the SMPTE Timecode standard (where production uses a playback rig – Ableton, QLab) or via an admin panel with a manual button operated from backstage based on the setlist/schedule.
  - Buffered Delivery: The command is sent from the server in advance (tens of seconds or 1–2 minutes before the target moment, e.g., at the start of a track), containing the exact timestamp when the app should display the notification locally. This ensures notifications appear simultaneously on phones despite network latency.

4. Content Processing & Delivery (Backend)

- Automated AI Filtering: An AI filter automatically discards unusable clips (junk – pitch black, excessively shaky, inappropriate) so the marketing team doesn't have to manually sort through thousands of files.
- Metadata Alignment: Valid clips are automatically grouped and aligned based on their metadata timestamp, providing video editors with footage already ordered by concert moments.
- Promotional Collage (Optional): A single collage generated at the end of the day/festival (e.g., featuring 5–10 finalists + the participating artist), ready to use as promotional material for the following day.

5. Hackathon Demo Requirements

- Functional Prototype:
  - Mobile app (standalone for the demo, pitched as an embeddable module) + control/master panel (laptop/server).
  - Buffer Demonstration: A trigger sent from the master panel that arrives with different simulated delays on 3 phones, yet displays the notification simultaneously at the exact same second.
  - Simulation of batch distribution (e.g., 30,000 opted-in users) and asynchronous uploads.
- Presentation Material: A short video/infographic (optionally AI-generated) visually illustrating how the experience works at a real festival and the final output for organizers.

6. app

- We see it as a shared codebase between four comparatively independent apps:

1.  Backend - sends notifications, synchronizes UIs, ingests concert/festival schedule, generates timeline
2.  Mac App - main timeline: shows user videos to the editor
3.  Android App
4.  iPhone App

6.1 app specs

Phone apps

- Both the android and iphone apps would show a live notification which would be triggered by the backend
- it'll show a 5s countdown before the user would have to take out their phone to point it at the stage
- when user opens app, a nice animation would continue the countdown.
- they'd see the phone's camera feed. at the bottom center of which would be a press here subtle animation
- while keeping the finger on the screen, they'd be recording. an animation counding down 10s would play on the screen
  desktop app
- would show user videos
- would show a master timeline to filter the user videos by
- would offer the ability to sort the user videos
- would automatically get rid of offensive content via AI
- the desktop app would have a couple different views
- one video editor like, which would show the main timeline, on top of which would sit the user videos as thumbnails
- another which would show the folder of videos
