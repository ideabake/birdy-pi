# Birdy for BirdNET-Pi (the shareable version)

Express + React/Vite dashboard that installs **on the same Raspberry Pi as BirdNET-Pi** and is set
up through a browser wizard. It began as a cleaned copy of a personal dashboard; the local AI
(chat, written journal, field guides), the Chorus, call types, all Python and the Mac sync were
left out. UK only: `config/ukStatus.json`, `config/learning.json`, `config/birdKnowledge.json` and
`Europe/London` are fixed. User docs: [README.md](README.md).

## Ground rules
- **BirdNET-Pi is read-only.** Never write inside `~/BirdNET-Pi` or `~/BirdSongs`, never open
  BirdNET-Pi's `birds.db` read-write, and never hold a read on it for long: it uses SQLite's
  rollback journal and drops a detection after three locked attempts (`scripts/utils/reporting.py`).
  Only `services/detectionsSync.js` and `services/setup.js` (one count query) touch it.
- **No household details in the repo**: no names, coordinates, hostnames or place names. Everything
  site-specific comes from the wizard and lives in the data folder.
- **No LLM and no Python.** Text is fixed templates over real numbers (`services/gardenFacts.js`).

## How it runs
```
BirdNET-Pi (untouched)                         Birdy (~/birdy on the Pi)
 ~/BirdNET-Pi/scripts/birds.db ── read-only, new rows each minute ──▶ data/detections.db  (Birdy's copy)
 ~/BirdSongs/Extracted/By_Date ── read in place (AUDIO_BASE) ──────▶ audio, spectrograms
 /etc/birdnet/birdnet.conf ───── read once by the wizard
 http://localhost/stream ◀────── proxied by /api/audio/live
                                                data/config.json, spotters.json, avatars/, app.db, clips/, learning/
```
- `backend/server.js` is the entry point. No `data/config.json` → `setupApp.js` (wizard endpoints
  only, none of the dashboard's modules loaded). Otherwise `app.js`. When the wizard finishes, the
  setup server closes and `app.js` starts in the same process.
- `backend/config/site.js` loads `config.json` and fills `process.env` for anything not already
  set (paths under `BIRDY_DATA_DIR`, location, eBird, push keys). **Import it first**: other modules
  read env as they load. That is also why saving Settings exits the process (systemd restarts it);
  only spotters apply live (`services/sightings.js` re-reads the file when it changes).
- `services/detectionsSync.js`: `syncNew()` appends rows with rowid ≥ the copy's highest in chunks of
  5,000, one short read each; `reconcile()` (03:30) re-copies the last 35 days and any day whose
  count differs, for detections deleted or relabelled in BirdNET-Pi, then the derived tables are
  rebuilt. `BIRDNET_DB_PATH` is the copy, so `db.js` and every query written for birds.db use it;
  `BIRDNET_SOURCE_DB` is the live file. `last_ok` next to the copy drives `/api/health`.
- `app.js` start order: listen → first copy (awaited) → eBird feed → derived tables → `ready`. Until
  then `/api/*` answers 503 and the frontend's `SiteGate` (`src/site.jsx`) shows progress from
  `GET /api/config`.
- `services/setup.js` (`detectBirdnet`, `testEbird`, `saveSettings`, `saveSpotters`) backs both the
  wizard (`/api/setup/*`) and Settings (`routes/settings.js`, `/api/settings`). Keys never leave the
  server (`settingsView`). `publicConfig()` is `GET /api/config`: site name, spotters, `features`
  (`ebird`, `push`, `liveStream`) and the eBird county.
- `services/jobs.js` runs the one-off scripts in child processes after startup: learning photos
  (iNaturalist) and, with an eBird key, the four-year history backfill. Both are resumable; state in
  `data/jobs.json`, shown on the Settings page.
- Scheduled (`scheduler.js`, Europe/London): reconcile 03:30, clip keeper 04:30, learning clips
  04:40, eBird refresh 05:00, weather 00:05 with a catch-up at 00:30.
- Frontend: `src/site.jsx` (gate and `useSite()`), `pages/Setup.jsx`, `pages/Settings.jsx`, shared
  form pieces in `components/setup/fields.jsx`. Pages: `/`, `/seasons`, `/insights`, `/learn`,
  `/watchlist`, `/held-back`, `/settings`, `/species/<Genus_species>` (`src/router.js`).
- Install: one public line, `curl -fsSL https://raw.githubusercontent.com/ideabake/birdy-pi/main/install.sh | bash`.
  `install.sh` (checks, private Node 24 in `~/birdy/runtime`, latest release into
  `~/birdy/app`, `deploy/birdy.service`), `deploy/birdy` (update, status, logs, restart, uninstall),
  `scripts/make-release.sh` and `.github/workflows/release.yml` (bundle built on arm64 Linux).

- **Updates from the page** (`services/updates.js`, `/api/updates`, `components/settings/UpdateCard.jsx`,
  words in `src/updates/model.js`): only on an installed Birdy (`app/VERSION` is `vX.Y.Z` and
  `~/birdy/bin/birdy` exists), never a dev checkout. A check of GitHub's latest release every 6 h;
  "Update now" runs `bin/birdy update` with `BIRDY_NO_SERVICE=1` (no sudo), then the process exits
  and systemd starts the new version. The service starts `deploy/birdy-run` (`~/birdy/bin/birdy-run`):
  `install.sh` leaves `~/birdy/.update-pending` and the previous version in `app.old`; `server.js`
  removes both once listening (`confirmStart`); a version that has not got that far in two starts
  is swapped back on the third (`app.failed`, `.update-failed`). The POSTs need `X-Birdy: 1`.
  **A release must still run under the previous release's `birdy.service`**, because the page
  cannot rewrite it: when the template changes, `needsSsh` makes Settings ask for `birdy update`
  over SSH. Release notes are shown on the card, so write them for the people using Birdy.

## Conventions (unchanged from the original)
- **Likelihood filter, one rule everywhere** (`services/likelihood.js`): raw queries on the
  detections add `AND shown(Date, Sci_Name)` or go through `services/speciesFilter.js`; charts read
  the derived tables (`services/derived.js`: `species_day_all`, view `species_day`, `species_hour`,
  `day_summary`). Without eBird history every species-day scores at least 35 and is shown, except
  what `ukStatus.json` or a Reject verdict holds back.
- **Dates:** `utils/localDate.js` (`localDate()`, SQL `local_date()`), never `toISOString()` or
  `date('now')`.
- **Request params:** `utils/validate.js`.
- **Frontend colours:** design tokens only (`src/styles/tokens.css`); `src/styles/colors.test.js`
  fails on a hex or a default Tailwind colour. Cards lead with the finding; method goes behind ⓘ.
  Design rules: docs/DESIGN_SYSTEM.md.
- **Learning rounds** play sound with their own `<audio>`, never `useAudio()`, and media URLs are
  opaque ids: a file name would give the answer away.
- Don't cache `db.prepare()` at module level or keep a `getDatabase()` handle long-term.

## Commands
```bash
export PATH=/opt/homebrew/opt/node@24/bin:$PATH     # Node 24; other versions build better-sqlite3 wrongly
cd backend && npm ci && npm test                     # node:test on fixture databases
cd frontend && npm ci && npm test && npm run build   # Vitest; the server serves frontend/dist
BIRDY_DATA_DIR=/tmp/birdy-data BIRDNET_CONF=/path/to/birdnet.conf PORT=3003 node server.js   # from backend/
scripts/make-release.sh v0.0.0-test                  # a bundle for this machine, in dist/
BIRDY_HOME=/tmp/birdyhome BIRDY_TEST=1 BIRDY_NO_SERVICE=1 BIRDY_BUNDLE=dist/birdy-darwin-arm64.tar.gz bash install.sh
BIRDY_HOME=/tmp/birdyhome BIRDY_NODE=$(command -v node) PORT=3003 /tmp/birdyhome/bin/birdy-run   # start it as the service would
```

## Known gaps
- **Never yet run on a real Pi.** The installer's Linux path (Node download, systemd unit, port and
  memory checks) and the timings on Pi hardware are untested. The first derived build and a
  likelihood rescore run on the main thread (about 1.5 s for 800k detections on an M-series Mac);
  measure on a Pi 4 and move them to a child process if they block for long.
- The eBird key check and county lookup (`testEbird`) have not been run against the live API.
- `services/learning/media.js` and `questions.js` still carry the song-or-call question, which needs
  `call_types.db` from the original's Python worker; without it the question never appears.
- docs/REVIEW.md and docs/DESIGN_SYSTEM.md were written for the original and still mention its
  journal, Chorus and Mac mirror in places.
- Frontend test fixtures (`src/seasons/__fixtures__`, `src/overview/__fixtures__`) are real output
  from the original garden, including its eBird county code.
