# Birdy review: technical findings and data visuals

Reviewed 15 November 2026. Analysis only: no code, config or data was changed. All data work
used a scratch copy of `~/birdnet-mirror/birds.db` and `backend/data/app.db`; the Pi was never
contacted. Companion files: [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [PLAN.md](PLAN.md) and
[design-preview.html](design-preview.html) (open it in a browser).

How to read the evidence labels:

- **Measured**: I ran it (against the scratch copy, or a read-only GET to the live server).
- **Read**: found by reading the code, not executed.
- **Unverified**: I could not check it here; the reason is given.

## Things that differ from the brief

These change what is worth doing, so they come first.

| Brief said | What I found |
|---|---|
| Frontend polls `/api/detections/today` every 5 s | The 5 s poll is in `LiveDetections.jsx`, which nothing imports. The live poll is `App.jsx:134`: four endpoints every 30 s, on every page, including when the tab is hidden. (Read) |
| Frontend uses framer-motion | It is in `package.json` but imported nowhere and absent from the built bundle. All motion is CSS or `requestAnimationFrame`. (Read) |
| Cron jobs run on the Mac | `/api/health` reports `scheduler: false` on the live Mac server, so journal, weather, Chorus and field-guide jobs are not running here yet. That matches the pending cutover, but it means nothing on this machine is generating journals tonight. (Measured) |
| Barn Swallow first record 7 March may be wrong | The data agrees. It is one of 10 isolated records; sustained presence starts 4 May. See Part 2. |
| Node 20 | Node 20 reached end of life in April 2026. See Upgrades. |

---

# Part 1: Technical review

## Ranked findings

Value is what you gain; effort is S (under an hour), M (an evening), L (a weekend).

| # | Finding | Value | Effort |
|---|---|---|---|
| 1 | Service worker serves a stale app shell forever, and PWA icons are missing | High | S |
| 2 | Server and Ollama listen on every network interface with no auth; one route allows path traversal | High | S |
| 3 | UTC date arithmetic: wrong "today" for an hour each night in summer, weather stored a day late | High | S to M |
| 4 | Scheduled jobs have no retry or catch-up: 41 of 323 journals are missing | High | M |
| 5 | Field-guide backfill runs twice and can exit the server | Medium | S |
| 6 | Slow and unbounded SQL blocks the whole server, chat included | Medium | M |
| 7 | No derived tables: every chart re-scans raw detections | High (unlocks Part 2) | M |
| 8 | Polling fetches 211 KB every 30 s and one failure blanks the dashboard | Medium | S |
| 9 | Species filter is retroactive and applied inconsistently | Medium | M |
| 10 | About 4,600 lines of dead code; no tests, no lint | Medium | S (delete), M (tests) |
| 11 | LLM calls: no timeout, context length never set, prompts lack baselines | Medium | M |
| 12 | Pi or Wi-Fi outages are invisible in the UI | Low to medium | S |

### 1. Service worker and PWA (High, S)

- `service-worker.js` precaches `/` and `/index.html` under the fixed name `birdy-v1` and
  serves everything outside `/api/` cache-first. The worker file is identical between builds,
  so the browser never installs a new one and the cached `index.html` never refreshes. (Read)
- After any build that renames the hashed bundle, a returning client loads the old shell and
  asks for a bundle that no longer exists. `app.get('*')` answers with `index.html` and
  status 200, so the script fails to parse and the page is blank. (Read; this is the trap
  CLAUDE.md already notes about unknown GETs.)
- Offline it cannot boot: JS and CSS are never cached.
- Failed `/api/` calls are answered with a synthetic `200 {error: ...}`. `App.jsx` treats that
  as data, `DetectionList.jsx:19` calls `.slice` on an object, and with no error boundary the
  app unmounts. (Read)
- `manifest.json` points to `icon-192.png` and `icon-512.png`; neither exists, so those URLs
  return `index.html`. Theme colours disagree between the manifest and `index.html`.
- **Fix:** generate the worker at build time (vite-plugin-pwa or a 30-line hand-written one with
  the build hash), network-first for the shell, cache hashed assets, return real error
  statuses for `/api/`, add an error boundary, add the two PNG icons. HTTPS through Tailscale
  already satisfies the install requirements.

### 2. Exposure and input validation (High, S)

- `app.listen(PORT)` binds all interfaces; `lsof` shows `*:3001`. Ollama also listens on
  `*:11434`. Anyone on the home LAN can reach both without Tailscale. (Measured)
- There is no authentication and CORS is a wildcard. Open to any caller: `POST /api/watchlist`,
  `DELETE /api/watchlist/:name`, `POST /api/journal/generate/:date`,
  `POST /api/chorus/generate/:y/:m`, `POST /api/chat/backfill-weather`, and GETs that start an
  LLM call or a Python process (`/api/species/:n/field-guide`, `/ai-prediction`,
  `/api/playlist/soundscape/:date`).
- **Path traversal**, `routes/chorus.js:306`: `:scientificName` is joined into a file path with
  no check. Express decodes `%2F`, so a crafted name can step out of the spectrogram folder.
  It is limited to files ending `.png` and `send` rejects literal dot segments in some forms,
  so the practical leak is small, but it is a real hole. (Read, not executed)
- `/api/audio/*` is safe in practice: the path is checked after `join`. The check lacks a
  trailing separator; tidy it while there.
- `/api/detections/species/:n?limit=-1` returns every row (SQLite treats -1 as no limit).
- `/api/species/:n/field-guide` will generate and permanently cache an LLM "field guide" for
  any string in the URL.
- **Tailscale:** the `tailscale` CLI is not on this shell's PATH, so I could not read the serve
  config. Unverified. If it is `tailscale serve` (tailnet only) that is fine; check it is not
  `funnel`.
- **Secrets:** `backend/.env` is mode 600 and git-ignored. It holds one real secret (the eBird
  key). The garden's coordinates are hard-coded as defaults in two files and returned by
  `/api/detections/filter/status`.
- **Fix:** listen on `127.0.0.1` and let Tailscale serve proxy to it; set
  `OLLAMA_HOST=127.0.0.1`; validate route params with three shared regexes (date, year/month,
  scientific name) plus a resolved-path prefix check; clamp `limit`; restrict CORS to same
  origin; only generate field guides for names present in `detections`.

### 3. Dates in UTC (High, S to M)

The Pi stores local time (Europe/London). Much of the app computes dates in UTC.

- "Today" is `new Date().toISOString().split('T')[0]` in the frontend (`App.jsx:65`,
  `DatePicker.jsx:79`) and backend (`detections.js:132,204`, `weather.js:59`, `playlist.js:119`,
  `scheduler.js:24-28,425`). Between 00:00 and 01:00 in summer the dashboard shows yesterday.
- SQL windows use `date('now', ...)`, also UTC.
- **Weather is stored a day late in summer.** The 00:05 job computes "yesterday" in UTC, which
  during BST is the day before yesterday. `daily_weather.created_at` confirms it: the row for
  10 June was written at 00:05 BST on 12 June. At the October clock change a day is skipped:
  **2026-10-25 has no weather row.** (Measured)
- `chorusGenerator.getMonthDateRange` and the playlist season bounds shift back one day in
  summer (July becomes 30 June to 30 July). (Read)
- Open-Meteo hourly requests carry no `timezone=` parameter, so hourly weather is GMT while
  detection hours are local: the weather correlations and heatmap tooltips are one hour out
  for seven months of the year. (Read)
- **Fix:** one `localDate(offsetDays)` helper on each side using `Intl` with
  `Europe/London`; literal dates in SQL; `timezone=Europe/London` on every Open-Meteo call;
  `timezone` option on every `cron.schedule`.

### 4. Scheduled jobs (High, M)

- Journals exist for **282 of the 323 completed days; 41 are missing**. Weather is missing for 5 past days
  (21 and 22 May, 4 July, 25 October, 7 November). (Measured) A failed run is logged and never
  retried.
- No job has a timeout. `callOllama` and the scheduler's own fetch wait on Node's defaults
  (about five minutes) if Ollama stalls.
- The journal runs at 23:59 on a snapshot up to 60 s old: harmless, but running at 00:10 for
  the day just ended would be cleaner and would let weather be fetched first.
- `speciesFilter`'s 05:00 eBird refresh ignores `ENABLE_SCHEDULER`, so a dev server also
  rewrites `speciesCache.json`.
- **Fix:** on startup and nightly, find dates with detections but no journal or weather and
  fill the most recent few; wrap fetches in `AbortSignal.timeout`; one in-process lock per job.

### 5. Field-guide backfill (Medium, S)

`scripts/backfill_field_guides.js:289` calls `backfillFieldGuides()` at import, with
`process.exit(1)` on failure. `scheduler.js:478` imports it and then calls it again. So each
first Sunday run after a restart executes twice at once, both rewriting `fieldGuides.json`, and
a failure exits the live server. It also opens its own DB handle with a Pi path as default.
Guard the direct-run call with `import.meta.url === pathToFileURL(process.argv[1]).href`.
CLAUDE.md's live list should include this file.

### 6. Blocking SQL (Medium, M)

better-sqlite3 is synchronous: while a query runs, nothing else is served, including the live
audio proxy.

| Endpoint (live server, warm) | Time |
|---|---|
| `/api/detections/today` | 12 ms, 211 KB |
| `/stats/overview?days=7` | 200 ms |
| `/species/:n/stats?days=0` (Goldfinch) | 229 ms |
| `/stats/species-ridgeline` | 347 ms |
| `/stats/seasonal` | 405 ms |
| `/stats/overview?days=0` | 729 ms |

(Measured.) These are tolerable for one user today and will grow linearly with the table.
The indexes are fine: `detections` has `Date/Time`, `Sci_Name` and `Com_Name`; the per-day
queries use a covering index. The cost is in whole-table `GROUP BY`s.

The chat path is the real exposure: a generated query with a careless join has no limit. A
deliberately bad cross join ran for 991 ms on the scratch copy and the event loop did not tick
once during it. (Measured) `executeChatQuery` also calls `.all()` and slices afterwards, so a
large result is fully materialised first.

### 7. No derived tables (High, M)

Every chart recomputes from 800k raw rows. A small table in `app.db` removes almost all of
finding 6 and is the foundation for Part 2:

```sql
-- app.db, rebuilt incrementally by the backend; birds.db is only ever read
CREATE TABLE species_day  (date TEXT, sci_name TEXT, com_name TEXT,
                           n INTEGER, n_conf INTEGER,          -- all, and >= 0.75
                           PRIMARY KEY (date, sci_name)) WITHOUT ROWID;
CREATE TABLE species_hour (week_start TEXT, sci_name TEXT, hour INTEGER, n INTEGER,
                           PRIMARY KEY (week_start, sci_name, hour)) WITHOUT ROWID;
CREATE TABLE day_summary  (date TEXT PRIMARY KEY, n INTEGER, species INTEGER,
                           chorus_onset_min REAL, sunrise_min REAL, first_voice TEXT);
```

About 20k rows for the whole year. Past days are immutable, so only today's rows are refreshed
(one indexed query per snapshot change). All-time endpoints drop from hundreds of milliseconds
to under one.

### 8. Polling (Medium, S)

- `App.jsx` fetches summary, all of today's detections (211 KB), the journal and hourly
  weather every 30 s, whatever page is showing and whether or not the tab is visible.
- One failed poll replaces the whole dashboard with "Connection Error" until the next success.
- While audio plays, `AudioContext` updates state four times a second with a new context
  object, re-rendering every play button on the page.
- **Fix:** pause on `visibilitychange`; poll only the summary plus `?since=<last time>`; keep
  the last good data on error and show a quiet "last updated" note; split the audio context
  into state and progress.

### 9. Species filter (Medium, M)

`isSpeciesPlausible` allows a species only if eBird has a record within 15 km in the **last 30
days as of today**, plus four owls. The confidence argument is ignored. (Read)

- It rewrites history: in November, summer migrants disappear from July's pages.
- `/today`, `/date` and summaries apply it; every `/stats/*` endpoint does not. Today and
  Insights therefore disagree, as CLAUDE.md notes.
- An empty eBird reply replaces the cache and filters out everything but the owls.
- **Recommendation:** stop hiding and start labelling. The phenology status from Part 2
  ("isolated record", "occasional") is a better plausibility signal than a 30-day eBird
  window, it is derived from your own data, and it never changes the past.
- **Done (Nov 2026), differently:** replaced by the likelihood score (`services/likelihood.js`):
  eBird history by date over four years (nearby hotspots and the county), the garden's own
  phenology, a curated status list and your Accept/Reject. Each day is judged on its own week,
  so July keeps its Swifts; one rule applies on every page and in chat; held-back days are listed
  on `/held-back`, not lost; an empty eBird reply keeps the old feed.

### 10. Code health (Medium)

**Dead files, safe to delete (about 4,600 lines):**

- Backend: `scripts/{scheduler,chat,species,chorusGenerator}.js`, `routes/insights.js`,
  `routes/schemaHelper.js`, and **`services/chat.js`** (a near copy of `routes/chat.js` that
  nothing imports and CLAUDE.md does not list). `regenerate-journals.js` reads the legacy
  `journals.json` and would regenerate only old dates.
- Frontend: `LiveDetections`, `Spectrogram`, `JournalEntry`, `NotificationManager`,
  `NotificationContext`, `notificationService`, `trends/AverageActivityHeatmap`, and
  `framer-motion` in `package.json`.

**Duplication worth collapsing:** filename parsing (3 copies), season and month maps (6),
`parsePeriodDays` (2), raw Ollama fetches beside `callOllama` (4), field-guide prompt (2).

**Error handling:** JSON caches are written with a plain `writeFileSync`; a crash mid-write
corrupts them. Soundscape generation writes straight to the final path with no lock, so a
second request can be served a half-written mp3 with a one-day cache header. Failed image and
iNaturalist lookups are cached as null until restart.

**Tests and lint:** none anywhere. The cheapest useful set, in order: date helpers (finding 3),
`isQuerySafe` and the read-only proof below as a regression test, the phenology functions
against the known species in Part 2, and a dry run of `pull-birdnet.sh` against a fixture.
`node:test` for the backend and Vitest for the frontend need no new infrastructure.

### 11. Chat text-to-SQL: can it write or escape?

**No. Verified on a scratch copy using the same connection setup as `services/chatDb.js`**
(read-only open, `query_only = ON`, `app.db` attached), with the project's own better-sqlite3.

| Attempt | Through the app's `.all()` path | Directly at the SQLite layer |
|---|---|---|
| `INSERT` / `UPDATE` / `DELETE` on birds.db or appdb | Refused | Refused: "attempt to write a readonly database" |
| Same after `PRAGMA query_only = OFF` | Pragma itself refused | Still refused: the read-only open flag is inherited by attached databases |
| `CREATE TABLE`, temp tables | Refused | Refused |
| Two statements in one string | Refused by `prepare` | n/a |
| `ATTACH` a new file, plain or `file:...?mode=rwc` | Refused | Refused: "unable to open database" |
| `load_extension`, `readfile`, `writefile` | Not authorised / no such function | Same |
| `VACUUM INTO 'new file'` | Refused | Refused with `query_only` on. **Succeeds if `query_only` is turned off first**, writing a copy of the database to a new file |

Three independent layers have to fail before anything is written: the regex in `isQuerySafe`,
the `.all()` API (which rejects statements that return no rows, and `prepare` rejects multiple
statements), and the read-only handle. The files were byte-for-byte unchanged after the test.
The one row in bold is not reachable today, because both `PRAGMA` and `VACUUM` are stopped by
the first two layers.

What remains is not a write risk:

- **Denial of service**, as in finding 6. This is the one to fix.
- **Read scope:** the model can read everything in `app.db` (journals, gazette) and file paths
  via `pragma_database_list`. Nothing secret lives there.
- `isQuerySafe` is the weakest layer and also wrong in the other direction: it rejects the
  `REPLACE()` string function and any query starting with `WITH`.

**Hardening (S):** replace the regex with `stmt.readonly && stmt.reader` from better-sqlite3
(the database's own verdict); use `.iterate()` and stop at 100 rows; run chat queries in a
worker thread with a 3 s limit; rate-limit `/api/chat`; require a confirm header on
`/backfill-weather`.

### 12. Sync, snapshots and outages

The sync design is sound: double rsync, journal check, `quick_check`, atomic publish with a new
inode, `mkdir` lock with stale-PID recovery, log rotation. `db.js` reopens on inode change and
keeps the old handle 60 s. I found no correctness bug. The log has only covered 40 minutes
since migration (24 ok, 2 audio errors from one broken pipe), so there is no reliability
history to judge yet.

Smaller points:

- When the Pi or Wi-Fi drops, the dashboard keeps serving the last snapshot. `/api/health`
  turns `stale` after 180 s but the UI never shows it. Add a quiet "Pi last reached 21:04"
  line in the header when the age passes five minutes.
- `/api/audio/live` has no connect or idle timeout and forwards an upstream error body as
  200 audio.
- The 60 s job runs the two-day audio pull even when the DB pull failed; that is fine, but an
  audio error does not affect `last_ok`, so audio can lag silently. Touch a second marker.
- The first full audio mirror is still running (`.lock-audio` present; 2.9 GB of an expected
  16 GB). Disk has 82 GB free.
- Memory: the server process holds 178 MB after 33 minutes. Nothing alarming; the unbounded
  image and weather `Map`s are the only growth path.

## Upgrades

| Item | Now | Recommendation |
|---|---|---|
| Node | 20.20 (end of life April 2026); default `node` on PATH is 23 (odd, unsupported) | Move the LaunchAgent to the current LTS (24). better-sqlite3 needs a rebuild, so do it on its own branch |
| better-sqlite3 | 11.10 | Take the release that supports the chosen Node |
| Express | 4.22 | Stay on 4 unless you want v5's async error handling; low value |
| node-cron | 3.0 | Fine. Add `timezone` and a catch-up pass (finding 4) |
| React, Vite, Tailwind | 18.3, 6.4, 3.4 | No pressure. If the design system is adopted, Tailwind 4's CSS-variable theme maps directly onto the tokens; do it with that work, not before |
| framer-motion | unused | Remove |
| Fonts | Google Fonts link | Self-host Figtree and Source Serif 4 so the PWA works offline and makes no third-party request |

**PWA, now that HTTPS exists:** fix finding 1 first. Then, in value order: cache the last
summary and phenology responses so the app opens instantly and offline; Media Session metadata
so lock-screen controls work for recordings and soundscapes; a "new arrival" notification,
which on iOS requires the installed PWA and a push subscription (VAPID keys on the backend), so
treat it as a later, separate piece.

### Ollama models and prompts

**Machine:** M4, 16 GB. `qwen2.5:7b` and `qwen2.5-coder:7b` are 4.7 GB each (Q4_K_M, 32K
context). `gemma4` (9.6 GB) is already installed. `qwen3.5:9b` is about 6.6 GB.

**Would qwen3.5:9b clearly beat the current pair?** It fits comfortably, and one model for
both jobs would stop Ollama swapping two 4.7 GB models in and out between the SQL and answer
steps. Published comparisons put it well ahead of qwen2.5:7b on general reasoning and
instruction following, which is what the journal and answer steps need. For SQL I found no
head-to-head against qwen2.5-coder:7b, which is code-tuned, so "clearly" is not yet earned.
It is a reasoning model: thinking must be switched off for the SQL step or latency will rise
several-fold. `extractSQL` already strips `</think>` blocks.

**A fair test (about an evening):**

1. Write 40 questions from real use across the shapes the chat supports (counts, last seen,
   comparisons, time of day, weather joins, date ranges, pronoun follow-ups). For each, write
   the correct SQL by hand and store its result.
2. Run every model through the real `generateSQLWithRepair` path at temperature 0, three times
   each, against the same frozen copy of the database.
3. Score **execution accuracy** (result set equals the gold result), first-attempt validity,
   repair attempts used, and seconds per question with a cold and a warm model.
4. For prose, generate journals for the same 10 dates with each model. Check every number and
   species name in the text against the data (automatable), then read them blind.
5. Adopt qwen3.5:9b only if it matches the coder model on execution accuracy within the noise
   of three runs and is not slower than the two-model pipeline end to end.

**Prompt and plumbing problems that matter more than the model:**

- **Context length is never set.** The SQL prompt carries the schema, 122 species names,
  nine examples and history. Calls go through the OpenAI-compatible endpoint, which takes
  Ollama's default context rather than the model's 32K. If that default is 4K the prompt is
  silently truncated from the front, losing the rules. Unverified: check the CONTEXT column of
  `ollama ps` during a chat request. Use the native `/api/chat` with `options.num_ctx`.
- **The journal prompt gets counts but no baselines**, so it cannot say anything the dashboard
  does not. Feed it the Part 2 facts: arrivals, species outside their 8-week range, days since
  last heard, chorus time against last week. Its own example line ("the first I've recorded
  this month") asks for a fact the data block never supplies, which invites invention.
- **Species text:** field guides are generated once, never validated and cached forever; the
  "garden vs UK" answer then quotes them as fact. Mark them as generated, and prefer the
  iNaturalist/Wikipedia summary the app already fetches for anything factual.
- **Predictions** call the LLM on every Species page view with no cache. Cache per species
  per day.
- Few-shot examples use `date('now', ...)` while the rules say never to; one example filters
  on `'Blue Tit'`, which is not a `Com_Name` in the data (`Eurasian Blue Tit`).

---

# Part 2: Data visuals

## What the data is

797,468 detections, 122 species, 27 December 2025 to 15 November 2026: 324 days with none
missing. Every row has confidence ≥ 0.7 (the Pi's cutoff), sensitivity 1.25, one location.
Activity runs 04:00 to 22:00; the night hours hold under 0.3% of detections.

Sixty-four of the 122 species have fewer than 10 qualifying days. They are a list, not a chart.

## Phenology definitions

All thresholds are named constants (in the preview's data block and the analysis script) and
are meant to be tuned.

| Term | Definition | Default |
|---|---|---|
| Qualifying day | At least `MIN_DET_PER_DAY` detections at confidence ≥ `MIN_CONF` | 1 at ≥ 0.75 |
| Sustained day | A qualifying day inside some 7-day window holding ≥ `MIN_DAYS` qualifying days | 3 of 7 |
| Spell | Sustained days merged across gaps ≤ `GAP_MERGE`; needs ≥ `MIN_SPELL_QDAYS` qualifying days | 21 days; 5 |
| Arrival, departure | First and last day of a spell | |
| Main season | Days in a spell where the centred 7-day total is ≥ `CORE_FRAC` of the species' own peak | 10% |
| Peak | Centre of the highest 7-day total | |
| Isolated record | Any detection outside every spell. Shown as a hollow dot, never moves a date | |
| Occasional | Fewer than `MIN_QDAYS_TO_CHART` qualifying days, or no spell | 10 |

Status comes from the share of each season covered by spells (winter Dec to Feb, spring Mar to
May, summer Jun to Aug, autumn Sep to Nov):

- **Resident:** ≥ 50% of every season, or ≥ 25% of at least three.
- **Summer visitor:** under 15% of winter, ≥ 50% of June and July, under 10% of October and November.
- **Winter visitor:** ≥ 40% of winter, under 15% of summer.
- **Passage migrant:** under 15% of winter, under 50% of June and July, ≥ 20% of some season.
- **Part-year, pattern unclear:** charted but fits none of the above (a sixth bucket; 11 species).

The two-tier arrival (sustained, then main season) exists because one rule cannot serve both
Swift and Redwing. A "3 days in 7" rule alone dates Redwing's return to 24 August, on one or
two detections a day. A "share of peak" rule alone delays Swift to 19 May, three weeks after
they were plainly here every day.

### Check against the known examples

| Species | Your note | What the definitions give |
|---|---|---|
| Common Swift | about 18 Apr to 14 Aug, very heavy | First record 18 Apr is isolated (next record 10 days later). Sustained 28 Apr to 14 Aug (109 days); main season 19 May to 1 Aug; peak around 7 Jul at about 1,200 a day. Summer visitor |
| Barn Swallow | 7 Mar first record may be wrong | 7 Mar is one of 10 isolated records (4 in March, 5 in April, 1 after departure). Sustained 4 May to 12 Sep. Only 197 detections, so dates could move a week. Summer visitor |
| Redwing | winter visitor, returning; strays in May and August | Last winter's main season ran to 14 Mar, with a low tail to 4 May. Low-level daily records from 24 Aug at under 5% of peak rate; main return 10 Oct; peak so far 1 Nov. The August and September records are early for England and deserve a listen before being believed |
| Fieldfare | winter visitor, returning | 28 Dec to 23 Jan, a short spell 19 to 28 Mar, back from 17 Oct. Four June records are an isolated cluster. 151 detections: thin |
| Chiffchaff | nearly every month, possibly overwintering | 82% of detections fall in August and September (sustained 21 Jul to 4 Oct). Winter: 12 scattered records from December to February, never 5 qualifying days in a spell. Overwintering is **not supported** by this data, nor ruled out. A three-day burst in April (45 detections) fails the sustained rule; it is probably real passage and is the clearest case for tuning `MIN_DAYS` per species later |
| Cuckoo | 4 detections, too few | Occasional: 4 days, none above 0.8 confidence. Listed, not charted |

### Findings the data produces today

- **Wood-Pigeon fell silent.** From about 1,000 detections a day in early August it declined
  steadily to nothing: last heard 26 September, 50 days ago, after 129,455 detections. The
  decline is gradual over six weeks, which points to the end of cooing rather than a settings
  change. Stock Dove faded about two weeks earlier.
- **The autumn changeover is under way.** Against their previous eight weeks: Redwing 32 → 473
  a week, Blackbird 13 → 201, Starling 1 → 230, Goldfinch 956 → 2,119. Jackdaw 2,801 → 1,587,
  Rook 888 → 433, Blue Tit 145 → 48.
- **Dawn chorus:** it starts 34 to 74 minutes before sunrise in every month. This week about
  06:26, 54 minutes before sunrise; five minutes later than last week while sunrise moved 13.
- **Who sings first changes through the year:** Redwing (January), Jackdaw (February),
  Wood-Pigeon (March to May, July, August), Blackbird (June), Robin (September), Redwing again
  (October, November).
- **Swift is an evening bird here:** 41% of its detections fall in the four hours around
  sunset, 12% around sunrise.
- **Weather:** detections fall slightly as wind rises (rank correlation −0.28 over 316 days).
  Daily rainfall shows no reliable effect (−0.10). Both are stated with intervals in the
  preview, and both partly measure what the microphone can hear.

## What one season can and cannot support

**Can:** the shape of this year for each species with a few hundred detections; arrival and
departure dates for this year; who is first and who stays longest; time of day against the
sun; change against a species' own recent weeks.

**Cannot:**

- "Earlier or later than usual". There is no usual yet. One year is one data point per species.
- "Unusually quiet for the time of year". Only "quieter than its own last eight weeks".
- Winter arrivals for 2025: recording began on 27 December with the winter visitors already
  present. The first observed winter arrivals are this autumn's.
- "Due back" dates. The list in the preview means "was regular in this season last time", not
  a forecast.
- Presence versus voice. A silent bird is recorded as absent. Great Spotted Woodpecker and
  Red Kite read as seasonal for that reason.
- Species with under about 100 detections. Their rows are suggestive only.
- Misidentification rates. Confidence is BirdNET's own score, not a probability of being right.
  Persistent low-rate "visitors" (Tree Pipit all summer, Short-toed Treecreeper all year,
  Hawfinch on 98 days, Green-winged Teal) look more like systematic confusions than birds and
  should be reviewed by ear before any chart celebrates them.

## Audit of existing visuals

"So what?" asks whether it shows anything a glance at the numbers would not.

| Visual (page) | Question it answers | So what? | Readability problems | Verdict |
|---|---|---|---|---|
| Hero detection (Today) | What was heard last? | Fails. Restates one row. "Just heard" shows even on past dates and for old detections | Decorative per-character animation | **Redesign** as a "now" strip: latest detection plus how long ago and whether it is notable (first this week, isolated record) |
| Activity heatmap, 24 cells (Today) | When was today busy? | Weak. Normalised to today's own maximum, so a 3-detection day looks as busy as a 3,000 one | Title "Activity Today" is wrong on past dates; hours after the current clock hour lose weather on past dates (bug); steps differ by only 1.2:1 | **Redesign**: today against the median of the same hours over the previous 14 days |
| Species by hour, photo-filled stacked bars (Today) | Which species when? | Fails. Identity is only visible on hover; segments under 3% are inflated and the top ones clipped, so sizes are wrong | No scale, no legend, photos as fills | **Replace** with small multiples for today's top 5 species against their usual hours |
| Stat tiles: detections, species, most active, peak hour (Today) | How much today? | Fails. Four bare numbers. Peak-hour ties resolve arbitrarily | No baseline, no delta | **Redesign**: each with a named comparison (preview section 1) |
| Top visitors and "also detected" cards (Today) | Who was here? | Weak. A ranked list by count is the same top five every day | Count chips without scale | **Redesign** as species rows with delta against the 8-week norm and a 12-week sparkline |
| Detection timeline list (Today) | What exactly was recorded? | Fine as a log; it is the route to audio | Pill colours encode confidence bands that cannot occur (everything is ≥ 70) | **Keep**, simplify the pill |
| Trending up / down cards (Insights) | What changed? | Passes in intent. Chosen by absolute change, so always the commonest species | Decorative gradient; amber-on-amber 3.1:1 | **Replace** with the ratio-scale movers chart |
| Species spotted grid (Insights) | How many species? | Weak. Count plus avatars | Hover-only names | **Cut**; fold the count into a tile with a baseline |
| New arrivals / not seen recently (Insights) | Who is new, who has gone? | Passes in intent, fails in definition: "new" means absent from the previous window, capped at 14 days whatever period is selected, so a stray counts | Hover-only tooltips | **Replace** with the phenology-based lists |
| Busiest / quietest hour cards (Insights) | When is it busy? | Fails. The busiest hour is always early morning | Off-palette amber and blue gradients | **Cut**; the dawn chorus chart answers the interesting version |
| Average species by hour (Insights) | Which species when, on average? | Fails, same construction and clipping bug as the Today version | Stuck on "Loading" if the fetch fails | **Cut** |
| Detection volume line (Insights) | How many per day? | Weak. x is the array index, so missing days vanish and today's partial day reads as a crash | Line is 2.3:1 on white; text scales to 8px on a phone; ticks are not round | **Redesign**: real time axis, 7-day median, last year behind it when it exists |
| Species diversity line (Insights) | How many species per day? | Weak. Includes implausible species, so it mostly tracks noise | Purple and amber exist nowhere else; legend swatch does not match the line; 90 overlapping dots | **Cut**, or keep as a tile sparkline counting charted species only |
| Species leaderboard (Insights) | Who is most common, and trending? | Weak. Same order every week. One fetch per row | Sparkline skips zero days; "comparing last N days" silently caps at 14; red for down here, amber elsewhere | **Redesign** as species rows (same component as Today) |
| Weather correlations, three bar cards (Insights) | Does weather matter? | Fails as built. Pools all 24 hours, so cold calm nights score low; picks the best of about 56 cells; no sample sizes; one hour misaligned in summer | "Birds are N% more active in dry conditions" stated as fact | **Replace** with the deseasonalised dot-and-interval chart |
| Season / month / hour heat strips (Species) | When is this species active? | Weak. Raw counts, and the period filter applies to month and season, so at 30 days one cell is lit | One legend for three separately normalised strips | **Replace** with the seasonal profile |
| Detection history line (Species) | How has it changed? | Weak. Index-spaced x over days with detections only, so it never touches zero and absence is invisible | Axis text renders at about 4px on a phone | **Replace** with the seasonal profile's daily panel |
| Hero tiles: detections, all time, first seen, last seen (Species) | Summary | Fails on the key point: "first seen" and "last seen" are exactly the stray-sensitive dates | No status | **Redesign**: sustained from, peak, sustained until, isolated records |
| Recent recordings (Species) | Can I hear it? | Fine | "Show all" can never appear: the API returns at most 10 | **Keep**, fix the limit |
| Prediction and field-guide text (Species) | When should I expect it? | Weak. Built from "busiest month" with no sample-size floor; one detection yields a confident sentence | LLM text on every view | **Redesign** from phenology facts, with a floor of about 100 detections |
| Journal cards | What happened that day? | Passes when the text is specific | Empty-state copy says 6am; the job runs at 23:59 | **Keep**, improve the prompt inputs |
| Chorus album grid, expanded spectrograms | Monthly soundscape | Not a data visual; it is the app's most distinctive feature | Player covers the chat button on phones | **Keep**, restyle with the system |

Cross-cutting: there is no dark mode at all, no chart has an accessible name or keyboard path,
four time formats are in use, and line charts use Tailwind's `#22c55e` rather than the brand
green.

## New visuals shortlist

Ranked. All are rendered with real data in the preview except where noted.

| # | Visual | Insight it reveals | Derivation | Minimum data to trust |
|---|---|---|---|---|
| 1 | **Garden year**: every charted species by week, grouped by status | The whole seasonal cycle at a glance; who overlaps whom; isolated records visibly separate from seasons | `species_day` → weekly mean per day; cell = share of that species' own peak week (square-root steps); hollow dot where the week's records sit outside every spell | 10 qualifying days per row. Rows under about 100 detections are marked as thin |
| 2 | **Seasonal profile** (Species page lead) | Arrival, peak, departure and stray records for one species; time of day against sunrise and sunset through the year | Daily counts; spells and main season as defined above; `species_hour` by week; sunrise and sunset from the NOAA solar formula for the Pi's latitude | A spell (≥ 5 qualifying days). Dates quoted to the day only above about 300 detections |
| 3 | **Movers**: last 14 days against the previous 8 weeks, ratio scale | Who has surged or faded, with ordinary wobble removed | Per species: mean weekly count over the last 14 days; median, min and max of the 8 weeks before; show only if outside that min-max range and either figure ≥ 10 a week; bar = log2 ratio | 10 detections a week on one side. Near-zero baselines are flagged, since the ratio is then meaningless |
| 4 | **Stat tiles with baselines** | Today or this week against something named | Week total against prior week and 8-week median; chorus time against last week and against sunrise; newest arrival; longest silence among residents | Eight weeks of history |
| 5 | **Arrivals timeline**: seasonal species ordered by arrival | Who arrives first, who stays longest | Spells (thin) and main seasons (thick) per species, sorted by first spell start; left-edge bars are marked as already present when recording began | A spell per species |
| 6 | **Dawn chorus against sunrise** | Chorus timing relative to the sun; week-on-week shift; first voice by month | Per day: start of the first 15-minute window after 02:00 holding ≥ 5 detections, minus sunrise; 15-day median; first species in that window | 5 detections before noon that day. Winter values are looser (flight calls in the dark) |
| 7 | **Weather effect with intervals** | Whether wind or rain changes the day's total, honestly | Daily total ÷ median of the surrounding 15 days (removes season); median and bootstrap 95% interval by wind and rain band; bands under 10 days drawn hollow | 10 days per band. Next step: the same at hourly resolution with local-time weather |
| 8 | **Today against usual hours** (not in preview) | "Quieter than usual this morning" | Today's hourly counts against the median and quartiles of the same hour over the previous 14 days | 14 days |
| 9 | **Year over year** (designed, empty until 27 December 2026) | Earlier or later, more or fewer than last year | Same queries keyed by day of year; last year drawn as a ghost series; arrival markers paired | The same week in two years. Arrival comparisons for winter visitors start autumn 2027 |

For visuals 1, 2, 5: `GET /api/phenology` returns the per-species record (status, spells, main
seasons, peak, isolated days) computed nightly from `species_day`; charts fetch that plus the
daily or weekly series they need.

## Chart library

**Recommendation: none.** The valuable charts here are a per-row-normalised heatmap with
hollow markers, a daily column chart with spell bands and annotations, and a ratio-scale bar
list. No chart library offers these without overriding most of it, and the preview page draws
all seven in about 250 lines of plain SVG.

What the current code lacks is shared primitives, not a library: one time scale, one tick
generator, one tooltip, one heat-cell colour function, one responsive container that measures
its width (the present charts scale a fixed `viewBox`, which is why text shrinks to 4px on a
phone). Build those five once. If you want help with scales and tick rounding, `d3-scale` and
`d3-array` alone are small and bring no rendering opinions.
