# Birdy

A friendlier dashboard for [BirdNET-Pi](https://github.com/Nachtzuster/BirdNET-Pi). It runs on the
same Raspberry Pi, next to BirdNET-Pi, and shows what your garden has heard: today against a
usual day, arrivals and departures through the year, each bird's own page, a watchlist, a quiz
for learning the birds by ear and by eye, and a log of the birds you have seen yourselves.

Birdy only **reads** from BirdNET-Pi. It never changes BirdNET-Pi's files, database or settings,
and removing Birdy leaves BirdNET-Pi exactly as it was.

## What you need

- A Raspberry Pi 4 or 5 (2 GB or more) already running BirdNET-Pi, on 64-bit Raspberry Pi OS.
- BirdNET-Pi left on its defaults for two settings: bird names in **English** and recordings
  saved as **mp3**.
- The UK. The "is this bird likely here?" check, the Learning course and the garden facts are
  written for British birds.
- The install line you were sent. It holds a private key: don't post it anywhere.

## Install

1. Connect to your Pi the way you did when you set up BirdNET-Pi (for example
   `ssh yourname@birdnetpi.local`).
2. Paste the install line and press Enter. It takes a few minutes and ends with an address like
   `http://birdnetpi.local:3001`.
3. Open that address on a phone or computer on your home network. The first visit is a short
   setup:
   1. **BirdNET-Pi**: Birdy finds it and checks it can read it.
   2. **Your garden**: a name, and the location (filled in from BirdNET-Pi).
   3. **Who's watching**: the people who will tap "Spotted" and play the quizzes. Optional.
   4. **eBird**: optional, see below.
   5. **Start**: Birdy reads your detections (a minute or two) and opens.

Everything Birdy installs is in `~/birdy`, plus one service file so it starts with the Pi.

### eBird (optional, free)

BirdNET sometimes names a bird that would never be in your garden. With an eBird key, Birdy
checks each bird against what birdwatchers report near you at that time of year and holds back
the unlikely ones (you can always see and overrule them on the Held back page). It also adds a
"Garden vs the county" chart.

Get a key at [ebird.org/api/keygen](https://ebird.org/api/keygen): sign in or make a free
account, fill in the short form (say it's for a personal garden bird dashboard), and paste the
key into setup, or later into Settings. Fetching four years of local history takes a few hours
in the background; Birdy works meanwhile.

## Looking after it

On the Pi:

```bash
~/birdy/bin/birdy update
```

```bash
~/birdy/bin/birdy status
```

```bash
~/birdy/bin/birdy logs
```

```bash
~/birdy/bin/birdy uninstall
```

`update` keeps all your data. `uninstall` asks first, and `uninstall --keep-data` leaves your
settings, sightings, learning progress and kept recordings in `~/birdy/data`.

Change the garden's name, location, people and eBird key any time from **Settings** (in the
page menu at the top left).

## Good to know

- **Anyone on your home network can open Birdy**, as with BirdNET-Pi. There is no login.
- **Recordings older than about a month** are deleted by BirdNET-Pi. Birdy keeps the best three
  per bird each month, and a few clean ones per bird for the quizzes, in `~/birdy/data`
  (about 20 MB a month).
- **Phone notifications and "Add to Home Screen" need a secure (https) address**, and
  `http://…local:3001` is not one. The bell at the top of Birdy works without it. To get them,
  install [Tailscale](https://tailscale.com/download/linux) on the Pi and your phone, then on
  the Pi run `sudo tailscale serve --bg 3001` and open the `https://…ts.net` address it prints.
  Then turn notifications on from the Watchlist page.
- **Something else using port 3001?** Install with `BIRDY_PORT=3080` added before `bash` in the
  install line.
- **Back up `~/birdy/data`** if you care about your sightings and kept recordings: they can't be
  recreated.

---

## For whoever maintains this copy

### Sending someone an install line

The repository is private, so the line carries a read-only token.

1. On GitHub: Settings → Developer settings → Fine-grained tokens → Generate. Repository access:
   only this repository. Permissions: **Contents: Read-only**. One token per friend lets you
   revoke one without breaking the others.
2. Send them this, with the three blanks filled in:

```text
curl -fsSL -H "Authorization: Bearer TOKEN" -H "Accept: application/vnd.github.raw" https://api.github.com/repos/OWNER/REPO/contents/install.sh | BIRDY_REPO=OWNER/REPO BIRDY_TOKEN=TOKEN bash
```

The token is saved on their Pi (`~/birdy/.token`, readable only by them) so `birdy update` works.
When it expires, send a new line; running it again updates in place.

### Making a release

Push a tag (`git tag v1.0.0 && git push origin v1.0.0`). The Release workflow runs the tests on
an arm64 Linux runner, builds `birdy-linux-arm64.tar.gz` (the built frontend, the backend and
its packages, compiled for the Pi) and attaches it to a GitHub release. The installer always
takes the latest release, so nothing compiles on the Pi.

### Developing

```bash
export PATH=/opt/homebrew/opt/node@24/bin:$PATH   # Node 24
cd backend && npm ci && npm test
cd frontend && npm ci && npm test && npm run build
```

To run it against any BirdNET-Pi database (a copy is fine), from `backend/`:

```bash
BIRDY_DATA_DIR=/tmp/birdy-data BIRDNET_CONF=/path/to/birdnet.conf PORT=3003 node server.js
```

With an empty data folder it starts in setup mode; `BIRDNET_CONF` points the wizard at a
`birdnet.conf` (its folder must hold `scripts/birds.db`). See [CLAUDE.md](CLAUDE.md) for how the
code is laid out.
