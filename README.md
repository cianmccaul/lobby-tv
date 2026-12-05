# Lobby

**A slideshow for a waiting-room TV that you run from your phone. It keeps going offline and has its own background radio.**

Live demo: **<https://lobby-cianmccaul.vercel.app>**. Open the TV on a laptop, then the remote on your phone.

Lobby spun out of a waiting-room TV I built for a real clinic. The demo is set up for **Brightside Dental**, a made-up
practice with its own name, logo, colours and copy.

![The TV intro on a laptop: the slideshow already playing in a frame, with Start and the pairing code beside it](docs/screenshots/tv-intro-laptop.png)

| The TV | The remote (phone) | The admin |
| --- | --- | --- |
| ![Welcome slide with the clock and the weather](docs/screenshots/tv-welcome.png) | ![The remote: what's on, Back / Pause / Next, radio, slide grid](docs/screenshots/remote-light.png) | ![The admin: preview, slides in order, the picture library](docs/screenshots/admin-light.png) |
| ![Next free appointments with a booking QR](docs/screenshots/tv-next.png) | ![The remote in dark mode](docs/screenshots/remote-dark.png) | ![The admin in dark mode](docs/screenshots/admin-dark.png) |
| ![Practice numbers and an award](docs/screenshots/tv-numbers.png) | ![The TV intro on a phone](docs/screenshots/tv-intro-phone.png) | ![The landing page](docs/screenshots/landing-light.png) |
| ![A sample review, marked as a sample](docs/screenshots/tv-review.png) | ![The TV on a phone turned sideways](docs/screenshots/tv-phone-landscape.png) | |

## What it does

**The TV (`/tv`)**
- **Intro:** it opens with the slideshow already playing in a framed TV, the pairing QR and code, and **Start full screen**. On a phone it's a small TV with Start under it.
- **Starting:** OK on the TV's remote (Enter) or a click starts it. Nobody pressing anything? It starts itself after 20 seconds, so an unattended TV still runs.
- **Exiting:** Esc, a TV remote's Back, leaving full screen, or the **Exit** button (it appears when the mouse moves or the screen is tapped) all go back to the intro. After an exit it waits two minutes before starting itself again.
- **Slides:** five kinds:
  - Welcome, with the clock and the weather.
  - Next free appointments, with a booking QR. The times are made up.
  - Numbers and an award.
  - Patient reviews, made up and labelled "Sample review".
  - Pictures.
- **On screen:** crossfades, a progress bar, big type and TV safe margins (no text in the outer 5%).
- **Keys:** ◀ ▶ step, OK pauses and plays.
- **Paused:** nothing is drawn over the slide. It plays again by itself after 15 minutes.
- **Offline:** a service worker keeps the page, its code, the latest feed, the pictures and the music. With no Wi-Fi it still opens and runs. The weather and the next-free times drop out once the feed is more than 2 hours old.
- **Updates:** it reloads only when a new version is deployed.
- **Opening hours:** with "Blank the screen outside opening hours" on, it goes black when the practice is closed, and the radio rests.

**The remote (`/remote`)**
- **Pairing:** scan the TV's QR, or type its 6-character code.
- **Controls:**
  - What's on now.
  - Back / Pause / Next.
  - A grid of every slide: tap one to show it.
  - Lobby FM on or off, and volume.
- **Polling:** fast while it's on screen and slow otherwise. The TV follows within a second.

**The admin (`/admin`)**
- **Slides:** in order, with drag to reorder (or ↑ ↓), each switched on or off.
- **Editing:** edit the built-in slides' text.
- **Pictures:** a library of 10 photos to add or remove.
- **Settings:** opening hours with "blank outside hours", radio settings and timing.
- **Preview:** a live preview with Back / Pause / Next under it.
- **Saving:** changes save to the room on their own and reach the TV between slides.
- **No uploads:** nothing can be uploaded, so the public demo never hosts strangers' pictures.

**Lobby FM (demo)**
- **Starting:** off until it's switched on, from the remote or the admin's "start with the TV".
- **Bundled music:** it plays five bundled royalty-free tracks ([CREDITS.md](CREDITS.md)) and never streams a real station.
- **Reconnecting:** if playback drops it reconnects (every 5 s until it's back).
- **Blocked sound:** if the TV's browser blocks sound until someone presses a key, the remote says **"Press OK on the TV's remote once"**, and one press starts it.

**Rooms**
- **No accounts:** each TV makes its own random room, so every visitor gets their own.
- **Expiry:** rooms expire after 2 hours with nobody using them. A TV only watching doesn't count as using it; the remote and the admin do.
- **Rate limits:** making rooms, pairing, commands and saves are all rate-limited.

## How it works

- **Stack:** Next.js 16 (App Router) and TypeScript, on Vercel. Upstash Redis holds the rooms. No database, no accounts.
- **`core/`**: plain TypeScript with no framework: the content and feed, hours, remote commands and state, rooms, rate limits and the radio's state machine. The unit tests cover this.
- **The feed:** what the TV downloads is built field by field from a whitelist (`publicFeed` and `FEED_KEYS` in `core/content.ts`), and a test fails if any other key appears.
- **TV ↔ phone:** HTTP polling. Commands go into a short list in the room. The TV asks for them every 0.4 s while a remote or the admin is open (they mark the room "awake" for 20 s each time they ask), every 2 s for 10 minutes after any activity, and every 15 s otherwise. It doesn't ask at all while its tab is hidden.
- **Without Redis:** if the Upstash variables aren't set, Lobby still works **on one computer**. Rooms live in the browser, and the TV, remote and admin talk between tabs over `BroadcastChannel`. The TV's pairing card says so.
- **Offline:** `public/tv-sw.js` (scope `/tv`). The page, the feed and the status check are network-first with a cached fallback. Code, pictures and music are cache-first. The radio fetches each track into memory, so the cached copy is the one that plays.

## Environment variables

Add these to the Vercel project (Settings → Environment Variables), then redeploy:

| Name | Value |
| --- | --- |
| `UPSTASH_REDIS_REST_URL` | Your Upstash database's REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | Its REST token |

The `KV_REST_API_URL` / `KV_REST_API_TOKEN` pair that Vercel's Upstash integration adds works too. Never commit
either. `.env*` is git-ignored, and `.env.example` lists the names with no values.

### Upstash command budget

These are rough figures per room:

| What's open | Redis commands |
| --- | --- |
| A TV on its own (visible) | about 4 a minute (30 a minute for its first 10 minutes) |
| A TV in a hidden tab | none |
| A TV plus an open remote or admin | about 400 a minute (the TV asks every 0.4 s, the remote every 0.7 s) |
| Each remote button press or admin save | about 10 (including re-arming the room's 2-hour expiry) |

A typical demo visit (a TV and a couple of minutes on the remote) costs about 1,000 commands. Polls are
rate-limited in memory, so a flood of polls costs nothing. To spend less, raise `FAST_MS` in `core/remote.ts`. That
costs some speed: the TV follows the remote within roughly `FAST_MS` plus one round trip.

## Running it

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:3000>. Without the Upstash variables it runs in one-computer mode.

## Tests

```bash
npm test
```

Unit tests (`tests/`, Node's own runner): the feed whitelist, the schedule and hours, remote commands and state, room expiry and rate limits, and the radio's states.

```bash
npm run build && npm run e2e
```

End-to-end tests (`e2e/`, Playwright):

- **Remote:** the TV and the remote in separate browsers, with the TV following each command within 1 s.
- **Admin:** edits, drag, ↑ ↓, on/off and pictures reaching the TV.
- **Radio:** including the "blocked" state.
- **Offline:** the TV with the network cut.
- **One-computer mode.**
- **The intro:** on a laptop and an iPhone.
- **Sizes:** the TV at 1920×1080 and 1280×720 (every slide inside the safe area) and the remote at 390×844.
- **Accessibility:** axe with 0 violations on the remote, admin, landing, credits and booking pages in light and dark, and on the TV intro.
- **Also checked:** reduced motion and no console errors.

The e2e run also refreshes the screenshots in `docs/screenshots`. It starts its own servers (ports 3100 and 3101) with an in-memory store, so it needs no Redis.

## Credits

The pictures and music are CC0, the type is SIL OFL and the weather comes from Open-Meteo. Full list in [CREDITS.md](CREDITS.md).

Built by [Cian McCaul](https://cianmccaul.vercel.app).
