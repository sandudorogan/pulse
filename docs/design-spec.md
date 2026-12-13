# Festival Pulse design spec

How the Festival Pulse screens look. [tech-spec.md](tech-spec.md) says what they do; where behaviour is concerned, that page wins. This page replaces its "Look" notes and the mockup colours in `apps/web/src/style.css`.

- **Status:** approved 12 Dec 2026. The attendee app follows section 7.
- **Pictures:** [design/mockups.html](design/mockups.html), static mockups of the main screens (open in a browser).
- **Attendee app:** must pass for a screen of the official NIBIRU app.
- **Web app and master app:** same colours, type and shapes, laid out as working tools.

## 1. Sources and how far to trust them

| Source | Used for |
| --- | --- |
| [App Store listing](https://apps.apple.com/us/app/nibiru/id6787697821), 4 screenshots | App screens: home, calendar, locations, order |
| [Google Play listing](https://play.google.com/store/apps/details?id=com.nibiru.nibiru) | Same promo art as the App Store |
| [nibiru.net](https://nibiru.net), computed styles | Colour tokens, fonts, radii, buttons, logo |

`docs/design/reference/nibiru-logo.svg` is in the repo. The screenshots are not: they belong to NIBIRU and git ignores them. To compare against them, save the App Store images there as `ios-1.png` (home), `ios-2.png` (calendar), `ios-3.png` (locations, light theme) and `ios-4.png` (order).

The logo, and the piece of the home screenshot inside the mockups, are NIBIRU's. Remove both before this repo goes public, unless NIBIRU allows them.

Tags used below:

- **Exact:** read from the site's CSS.
- **Measured:** taken from a screenshot. Sizes are within about 2 pt, colours are approximate because the shots are composited photos.
- **New:** NIBIRU has no such screen; designed here from its parts.

Not seen anywhere public: the tickets, map and profile tabs, any camera screen, any bottom sheet, any notification, loading and error states.

## 2. The look in one paragraph

Pure black. Near-black cards with no shadows. One accent, a soft pink, used for the active item, the primary action and links. Black text on pink. Heavy, tight headings with white body text and grey secondary text. Pills and rounded rectangles. Event art supplies all the other colour.

## 3. Colour

### Dark theme (the only one in the build)

| Token | Value | Use | Source |
| --- | --- | --- | --- |
| `bg` | `#000000` | Screen and page | Exact |
| `surface` | `#111111` | Cards, inputs, sheets, header buttons | Exact |
| `surface-2` | `#1A1A1A` | Tags and chips inside a card | Measured |
| `line` | `#242424` | Borders and separators | Exact |
| `text` | `#FFFFFF` | Primary text | Exact |
| `text-muted` | white at 60 % | Dates, help text, labels | Exact |
| `pink` | `#FF93D9` in the app, `#FFA0D1` on the web | Active state, primary button, links | Measured, Exact |
| `on-pink` | `#000000` | Text and icons on pink | Exact |
| `success` | `#74CA3B` | Saved, uploaded, kept, connected | Exact |
| `danger` | `#FF6A6A` | REC, errors, rejected | Exact |
| `gold` | `#DDBB63` | Late, needs review, raffle | Exact |
| `purple` | `#C1A5FC` | Schedule blocks in the editor | Exact |
| `blue` | `#BCE7FF` | Charts, clip density | Exact |

The app and the site use two slightly different pinks. Keep both, each in its own place.

### Light theme (not built)

NIBIRU also ships a light theme (`ios-3.png`): white screen, `#F5F5F5` cards, `#343434` headings, `#7A7A7A` secondary text, same pink, thin dark border on the active tab pill. An embedded module would have to follow it. The demo stays dark.

## 4. Type

| Where | Font |
| --- | --- |
| Attendee and master apps | The system font: SF Pro on iPhone, Roboto on Android. The real-device screenshots (`ios-2` to `ios-4`) use it. |
| Web | `'Helvetica Now Display', Inter, 'Helvetica Neue', Arial, sans-serif` |

nibiru.net sets everything in Helvetica Now Display. It is a paid Monotype font: **do not copy its files from the site.** Bundle Inter (free, SIL licence) so every machine renders the same; if NIBIRU supplies a Helvetica Now licence, it takes over by name.

The home promo (`ios-1.png`) looks like it is set in Helvetica Now, unlike the other three. If it turns out the shipped app bundles that font, the apps need the licence too.

### App scale (Measured)

| Style | Size / weight | Example |
| --- | --- | --- |
| `display` | 34 / 900 | "Calendar" |
| `title` | 24 / 800 | "Nibiru Events" |
| `subtitle` | 17 / 700 | "Week 2", sheet headings |
| `body` | 15 / 400 | Explanations |
| `card-title` | 15 / 700 | "Rock Days" |
| `label` | 13 / 600 | "See all", price line, field labels |
| `caption` | 12 / 400 | Dates, tags |
| `overline` | 12 / 700, uppercase | Tab pill, "CONTACT DETAILS" |
| `countdown` | 160 / 900, tabular figures (New) | The countdown number |

### Web scale (Exact)

Headings are 700, uppercase, letter spacing -0.02 em: page 34 px (60 px hero), section 30 px, card 18–26 px. Body is 16 / 24. Buttons are 700 at 14 or 16 px. Badges are 11–12 px, uppercase, spacing 0.06 em. A heading may colour its first half pink and leave the rest white.

## 5. Shape, space and icons

| | App | Web |
| --- | --- | --- |
| Screen margin | 16 pt | 14 px on phones, 48 px on desktop |
| Gap between cards | 12 pt | 12–16 px |
| Gap between sections | 32 pt | 48 px |
| Card radius | 12 pt | 16 px rows, 24 px large panels |
| Button radius | 12 pt, full width | Full pill |
| Input radius and height | 12 pt, 44 pt | Full pill for search, 12 px otherwise |
| Chip radius and height | 8 pt, 34 pt | 8 px, 32 px |
| Shadows | None | None; a pink inset glow on the hero only |

Borders are 1 pt `line`. A **pink** 1 pt border marks a focused or summary box (the order summary in the app, the sign-in card on the web).

**Icons:** [Lucide](https://lucide.dev), which the site uses. Outline, 2 px stroke, 24 pt in bars, 16 pt inline. A trailing arrow follows links and primary actions: "See all →", "from 199 RON →".

**Logo:** the swirl alone in app headers and as the small notification icon (white on transparent). The swirl plus NIBIRU wordmark in web headers. Use `nibiru-logo.svg`; never redraw or recolour it beyond white and black. Public release needs NIBIRU's permission.

## 6. Components

| Component | Recipe |
| --- | --- |
| **App header** | Swirl 32 pt, search field (40 pt high, `surface`, `line` border), then 40 pt square icon buttons with radius 12. |
| **Section head** | `title` on the left, pink "See all →" on the right. |
| **Filter chip** | Active: pink fill, black text, no border. Idle: transparent, `line` border, white text. Scrolls sideways. |
| **Event card** | 164 pt wide, poster at 5:7, then title, date, a `surface-2` tag and a pink price line. |
| **Place card** | Two columns, square-ish image, title and one muted line. |
| **Tab bar** | 1 pt top line, five items: Home, Tickets, Map, Calendar, Profile. The active item becomes a 36 pt pink pill with icon and uppercase name; the rest are icons only. |
| **Primary button** | 48 pt, pink, black 700 text, arrow. One per screen. |
| **Secondary button** | Same size, transparent, white 1 pt border. |
| **Disabled button** | Pink at 50 %. |
| **Field** | Label above (`label`, with `*` if required), `surface` fill, `line` border, pink border on focus. |
| **Modal screen** | Centred heading, 32 pt round back button left and close button right. |
| **Summary box** | `surface`, pink border, rows of muted label and white value, a separator, then a bold total. |
| **Status badge** (New) | Full pill, `overline`. `success`, `gold` or `danger` fill with black text. |
| **Bottom sheet** (New) | `surface`, 24 pt top corners, 36×4 pt grey handle, black scrim at 70 %. |

## 7. Attendee app

The five NIBIRU tabs stay as they are. **Pulse adds no tab.** It enters through Home, Profile and the notification, which is what an embedded module would do.

### 7.1 Home

A replica of NIBIRU's home: header, "Nibiru Events" with chips and cards, "Nibiru Locations", tab bar. Only Home and the Pulse screens work; the other tabs show "Not part of this demo". Posters are our own placeholder art with made-up event names.

One Pulse card sits between the header and "Nibiru Events":

| State | Card |
| --- | --- |
| Not joined | Pink border. "Festival Pulse" / "Film the moment. Win the night." / button **Join now →** |
| Joined, waiting | "You're in" with a `success` dot (connected) / "Keep your phone close." |
| Prompt open | Solid pink, black text: "Film now" / time left / arrow. The whole card is tappable. |
| Filmed | Thumbnail, "Your clip is in the raffle", upload badge. |

### 7.2 Join (bottom sheet)

1. Heading **Join Festival Pulse**.
2. Two lines: "Now and then your phone counts down. Film up to 10 seconds with everyone else and you're in the raffle."
3. Three rows with icon, name and reason: Notifications, Camera, Microphone. Each gets a `success` check once granted.
4. Before joining, one line in `textDim` above the button: "Nibiru and its artists may use your clips in promotional materials."
5. Primary **Join now →**.
6. Caption: "By joining you agree to this and accept the raffle rules."

If a permission is refused: that row turns `danger`, and the button becomes **Open settings**. On Android 16+, an extra secondary button offers live updates; it can be skipped.

### 7.3 Prompt screens (New)

Full-screen camera, no header, no tab bar. A black scrim sits behind all text so it reads against stage lights. Close button top left (32 pt circle). Stage name in a pink pill at the top.

```
  COUNTDOWN          READY             RECORDING          SAVED
 ┌───────────┐     ┌───────────┐     ┌───────────┐     ┌───────────┐
 │ × [STAGE] │     │ × [STAGE] │     │ ● REC 0:04│     │   ✓       │
 │           │     │           │     │           │     │ You're in │
 │     4     │     │  camera   │     │  camera   │     │ [thumb]   │
 │           │     │           │     │           │     │ Uploading │
 │ Phone up. │     │  ◎ hold   │     │   ◉ ring  │     │ [My clips]│
 └───────────┘     └───────────┘     └───────────┘     └───────────┘
```

| State | Layout and motion |
| --- | --- |
| **Countdown** | Camera dimmed to 40 %. `countdown` number centred in white, the final second in pink. Under it "Point at the stage." Each second the number drops from 115 % to 100 % in 200 ms, with a light haptic. |
| **Ready** | Camera at full brightness. Caption "Hold to film · 10 s max". Target near the bottom: 84 pt white ring, 64 pt pink core, pulsing to 108 % every 1.6 s. Holding **anywhere** on the screen records. |
| **Recording** | `danger` dot blinking once a second, "REC", timer. A 6 pt pink arc fills around the target over 10 s. The core shrinks to a rounded square. |
| **Too short** | Under 2 s: toast "Hold a bit longer", back to Ready. |
| **Done** | Ring closes, core becomes a black check on pink, one success haptic, 600 ms. |
| **Saved** | Black screen. Check, "You're in the raffle" (`title`), thumbnail at 9:16, upload badge, primary **My clips →**, secondary **Back to home**. |
| **Expired** | Black screen, muted clock icon, "This moment has passed", "Stay close. Another is coming.", **Back to home**. |

A late clip shows a `gold` "Late" badge on Saved and in My clips; it is not an error.

### 7.4 My clips

Reached from Saved, the Home card and Profile. Heading "My clips" (`display`), then a two-column grid of 9:16 thumbnails with stage, time and a badge:

| State | Badge |
| --- | --- |
| Waiting for network | Grey "Waiting" |
| Uploading | Pink "Uploading" |
| Uploaded | `success` "Sent" |
| Failed, will retry | `gold` "Retrying" |

Empty: "No clips yet. Your first countdown will show up here."

### 7.5 Settings (hidden)

Long press on the swirl. Plain fields and switches from section 6. No extra styling.

## 8. Notifications

**Android.** A custom card inside the system frame, so the countdown matches the Live Activity. A custom layout cannot be promoted to a Live Update; the look won over the promotion.

- Small icon: white swirl. The card is colorized black.
- Card: "PULSE", a stage pill and a muted line on the left; the large pink (`#FF93D9`) timer or word on the right.
- Until 10 s before zero: "Get ready" / "Phone up soon." Last 10 s: the system chronometer counting down / "Phone up. Filming in…". At zero: "Film now" / "Tap and hold to record".
- The standard title and text are still set for screen readers.
- Vibration: two short, one long.

**iPhone Live Activity.** Black background, standard system font.

| Part | Content |
| --- | --- |
| Lock screen | Swirl and "Festival Pulse" left, stage pill right; large pink timer; muted "Tap to film" |
| Dynamic Island, compact | Swirl left, pink timer right |
| Minimal | Swirl |

The words must still read correctly at 0:00, because the layout cannot change by itself.

## 9. Master iPhone app

A staff tool in the same skin: black, system font, pink primary buttons, `surface` rows. Header is the swirl plus "Pulse Master", with a two-part segmented control (Schedule, Recorder) like the ticket tabs on the site: active part filled pink. On the check screen, guessed values get a `gold` "?" badge. The recorder shows a `danger` REC dot, and its status bars sit on black at 70 %.

## 10. Web app

A tool for tired staff in a dark tent: dense, legible, the NIBIRU skin without the marketing effects. No auroras, glows or posters.

### 10.1 Theme

Keep the token names in `apps/web/src/style.css`, so class names do not change. Only the values change, plus four new tokens.

| Token | Now | New |
| --- | --- | --- |
| `--color-base` | `#15131c` | `#000000` |
| `--color-panel` | `#1e1b29` | `#111111` |
| `--color-line` | `#2e2a3d` | `#242424` |
| `--color-ink` | `#efedf7` | `#ffffff` |
| `--color-muted` | `#938ead` | `#999999` |
| `--color-accent` | `#ff6a5e` | `#ffa0d1` |
| `--color-live` | `#3ddc84` | `#74ca3b` |
| `--color-warn` | `#ffad5c` | `#ddbb63` |
| `--color-clip` | `#45c4a8` | `#bce7ff` |
| `--color-slot` | `#352a63` | `#2b243b` |
| `--color-slot-line` | `#5b48ad` | `#c1a5fc` |
| `--color-danger` | new | `#ff6a6a` |
| `--color-gold` | new | `#ddbb63` |
| `--color-surface-2` | new | `#1a1a1a` |
| `--font-sans` | default | the web stack in section 4 |

Because `accent` turns from coral to pink, three uses must move to `danger`: the error line in `ui.tsx`, the Rejected badge in `ClipGrid.tsx` and the Reject button in `Editor.tsx`. The "● LIVE" mark in `Monitors.tsx` moves too.

### 10.2 Shared pieces

- **Header:** sticky, 64 px, black at 72 % with a 20 px blur and 1.8 saturation (the site's header). Logo, then "PULSE · MASTER PANEL" with PULSE in pink. Access key as a pill field, clock in tabular figures, "● Live" in `success`.
- **Primary button:** pink pill, black 700 text, 44 px. **Secondary:** pill with a white 60 % border. **Selects:** pills on `surface`.
- **Cards:** `surface`, 1 px `line`, radius 16.
- **Section headings:** 14 px, 700, uppercase, muted, as now.
- **Focus:** 2 px pink outline on everything that can be focused.
- **Press:** scale to 0.98. Transitions 150 ms.

### 10.3 `/operator`

Stage cards on the left, each with one full-width primary **Fire key moment**. "Fire random moment" is secondary. The live prompt heading shows "zero in 7 s" in pink. The three counts are large tabular numbers in cards. Badges: **Key** pink fill, **Random** outline. Connected is `success`, late or missed is `gold`.

### 10.4 `/editor`

| Element | Style |
| --- | --- |
| Query filters | Pill selects in one row |
| Monitors | Black 16:9 in a card with an uppercase caption |
| Schedule blocks | Purple tint with a purple border, radius 8 |
| Master track | `surface-2` with frame thumbnails; gaps stay black |
| Clip density | Blue bars |
| Prompt marker | 2 px pink line with a dot |
| Selection and playhead | Pink at 15 % with a pink edge; white 1 px line |
| Clip card | Radius 12; pink border when focused; badges as in section 6 |
| Footer | **Keep** in `success`, **Reject** outlined in `danger` |

Kept, Rejected and Review always show the word, never colour alone.

### 10.5 `/sim`

Same header and cards. Inputs in a left column, two bar charts (batch plan in pink, uploads per minute in blue), coverage numbers as count cards.

### 10.6 `/demo`

Built to be read from the back of a room. The countdown is pink and as tall as a quarter of the screen. Lanes are `surface-2` pills, 64 px tall: the delay is a white hatch, the phone's own countdown is pink, zero is a 2 px white line. Opened is a white dot, a clip a blue dot. Status words at the right: pink while ready, `success` at zero, `gold` when late or missed. The headline turns `gold` when not every phone was on time. The access key field shows only until a key is set.

## 11. Words and access

- English, as in the store app. Sentence case in the app, uppercase headings on the web.
- Short and direct: "Phone up.", "You're in." No exclamation marks in errors, and every error says what to do next.
- Touch targets at least 44 pt. Text over the camera always has a scrim.
- With reduced motion on: no pulse, no number drop. The ring still fills, because it shows time.
- The countdown is also announced to screen readers. A screen reader user gets a record button that toggles, since holding is not practical for them.

## 12. Build order for the look

1. Web: swap the token values and move the four `danger` uses.
2. `packages/app-kit`: one theme file with sections 3 to 5.
3. Attendee app: Prompt screens first (they are the demo), then Home replica, Join, My clips.
4. Notification colour and icon, then the Live Activity.
5. In `apps/mobile/app.json`, set the Android adaptive icon background to black (owner A, see [team.md](team.md)).

**Done when:** our Home screenshot next to `ios-1.png` differs only in content and the Pulse card.

## 13. Open questions

1. Does NIBIRU, or the hackathon, allow their logo and event posters in the demo? Until then posters are placeholders (7.1). If the logo is not allowed, swap the swirl for a plain "PULSE" wordmark; everything else holds.
2. Is there a Helvetica Now licence? Without one, the web uses Inter.
3. Anyone with the NIBIRU app installed: screenshots of the tickets, map and profile tabs and of one bottom sheet would replace guesses with facts.
