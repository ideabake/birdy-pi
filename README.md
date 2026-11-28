<div align="center">

<img src="site/icon.svg" width="88" alt="Birdy">

# Birdy

**A friendlier dashboard for [BirdNET-Pi](https://github.com/Nachtzuster/BirdNET-Pi).**<br>
See what your garden has heard, on the Raspberry Pi you already have.

[Website](https://ideabake.github.io/birdy-pi/) · [Install](#install) · [Releases](https://github.com/ideabake/birdy-pi/releases)

[![Latest release](https://img.shields.io/github/v/release/ideabake/birdy-pi?color=2f6b4a&label=release)](https://github.com/ideabake/birdy-pi/releases/latest)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-2f6b4a)](LICENSE)
![Runs on Raspberry Pi 4 and 5](https://img.shields.io/badge/runs%20on-Raspberry%20Pi%204%20%26%205-2f6b4a)

<br>

<a href="https://ideabake.github.io/birdy-pi/"><img src="site/img/today.png" width="820" alt="Birdy's Today page: the bird just heard, today's numbers against a usual day, and detections through the day"></a>

<sub>The Today page, drawn with example data. Try the rest on the <a href="https://ideabake.github.io/birdy-pi/">website</a>.</sub>

</div>

<br>

Birdy runs on the same Raspberry Pi as BirdNET-Pi, next to it, and turns its detections into
pages you'll want to open. Install it with [one line](#install).

Birdy only **reads** from BirdNET-Pi. It never changes BirdNET-Pi's files, database or settings,
and removing Birdy leaves BirdNET-Pi exactly as it was.

## What it does

- **Today:** The bird just heard, and today against a usual day, hour by hour.
- **Seasons:** Who lives with you, who arrives for summer or winter, and when each came and went.
- **A page for each bird:** Its day, its year, its recordings and facts drawn from your own data.
- **Likely or not:** With a free eBird key, birds that would never visit your garden are held back. You have the last word.
- **Learn:** Quiz rounds on your garden's birds, by ear and by eye, with picture-only rounds for children.
- **Spotted:** Log the birds you actually see, with a league for everyone in the house.
- **Watchlist:** The bell tells you about a new bird, an unusual one, one back after a month away, or any you choose.
- **Share:** Turn a day, a fact or the whole garden year into a picture.

<p align="center">
  <img src="site/img/card-fact.png" width="300" alt="A share card: Swifts stayed 109 days">
  &nbsp;&nbsp;
  <img src="site/img/card-year.png" width="300" alt="A share card: the garden year as a chart of twelve birds">
</p>
<p align="center"><sub>Two share cards drawn by Birdy, with example data.</sub></p>

## What you need

- A Raspberry Pi 4 or 5 (2 GB or more) already running BirdNET-Pi, on 64-bit Raspberry Pi OS.
- BirdNET-Pi left on its defaults for two settings: bird names in **English** and recordings
  saved as **mp3**.
- The UK. The "is this bird likely here?" check, the Learning course and the garden facts are
  written for British birds.

## Install

1. Connect to your Pi the way you did when you set up BirdNET-Pi (for example
   `ssh yourname@birdnetpi.local`).
2. Paste this line and press Enter. It takes a few minutes and ends with an address like
   `http://birdnetpi.local:3001`.

   ```bash
   curl -fsSL https://raw.githubusercontent.com/ideabake/birdy-pi/main/install.sh | bash
   ```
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

**Updates:** Birdy looks for a newer version a few times a day. When there is one, a dot appears
on the page menu and **Settings** shows "Update now". It takes about two minutes and keeps all
your data. If a new version won't start, Birdy goes back to the one before by itself.

The same, and a few other things, from the Pi:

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

Now and then an update changes how Birdy starts, which needs the Pi's password; Settings then
asks you to run `birdy update` on the Pi instead. `update` keeps all your data. `uninstall` asks first, and `uninstall --keep-data` leaves your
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
- **Something else using port 3001?** Install with `BIRDY_PORT=3080` added just before `bash` in
  the install line (`… | BIRDY_PORT=3080 bash`).
- **Back up `~/birdy/data`** if you care about your sightings and kept recordings: they can't be
  recreated.

---

## For whoever maintains this copy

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

## Licence

[MIT](LICENSE). Bird photos, recordings and text fetched while Birdy runs (Wikipedia, iNaturalist, eBird) keep their own licences.

The robin photo in the picture above is by [Francis C. Franklin](https://commons.wikimedia.org/wiki/File:Erithacus_rubecula_with_cocked_head.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0).
