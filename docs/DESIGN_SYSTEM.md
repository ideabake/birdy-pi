# Birdy design system

A proposal. Nothing here is implemented in the app. Every token and component below is live in
[design-preview.html](design-preview.html): use its Light/Dark and Phone/Desktop switches.

**Character:** calm, natural, premium. A field notebook, not a control room. Warm paper
surfaces, one moss-green accent, serif headlines that state findings, and colour reserved for
data.

**What it replaces:** three overlapping token sources (`tailwind.config.js`, `trail.css`,
`tokens.js`, of which only `cn()` is used), 52 uses of default Tailwind colours, 21 raw hex
values, two card treatments, four time formats, and no dark mode.

## 1. Principles

1. **Readable first.** One message per chart, understood in about five seconds. The title is
   the finding, written as a sentence.
2. **Every number has a baseline.** No bare counts on tiles or rows.
3. **Colour is for data.** Chrome is neutral. A hue appears only where it encodes something.
4. **One time axis.** Every date chart uses the same scale, ticks and month labels.
5. **Honest about thin data.** Low-sample marks look different from trusted ones.
6. **Phone and desktop are the same design** at different widths, in both themes.

## 2. Colour tokens

Define as CSS custom properties on `:root`, with dark values under `[data-theme="dark"]` and
under `@media (prefers-color-scheme: dark)` for the default. Expose them to Tailwind as
`colors: { surface: 'var(--surface)', ... }` so no component names a hex.

### Surfaces and ink

| Token | Light | Dark | Use |
|---|---|---|---|
| `--page` | `#f6f4ee` | `#121512` | App background |
| `--surface` | `#fdfcf9` | `#1b1f1c` | Cards, tiles, chart background |
| `--sunken` | `#efece4` | `#232823` | Wells, segmented controls, chips |
| `--border` | `#e3dfd4` | `#2f352f` | Card and tile edge, 1px |
| `--grid` | `#e8e4da` | `#2a302a` | Gridlines, row dividers |
| `--axis` | `#cfcabc` | `#414840` | Baselines, zero lines |
| `--ink` | `#1b1f1c` | `#ecebe4` | Primary text (16.3:1 light) |
| `--ink-2` | `#4a5049` | `#bfc3b8` | Secondary text (8.1:1 / 9.3:1) |
| `--ink-3` | `#666b63` | `#959a8f` | Captions, axis labels (light: 5.3:1 surface, 5.0:1 page, 4.6:1 sunken; dark: 5.8:1 surface, 6.4:1 page, 5.2:1 sunken). Darkened from `#6b7068`, which was 4.3:1 on sunken |
| `--accent` | `#2f6b4a` | `#7cc49c` | Primary actions, the single-series data colour (6.2:1 / 8.1:1) |
| `--accent-soft` | `#e3efe6` | `#22332a` | Selected states, avatar wells |
| `--on-accent` | `#ffffff` | `#10261a` | Text on accent (6.3:1 / 7.8:1) |
| `--sun` | `#b8791a` | `#e0a544` | Sunrise and sunset lines only |
| `--live` | `#c2412d` | `#e8705c` | Live-stream indicator only, always with the word "Live" |
| `--player` | `#1b1f1c` | `#2a302a` | The now-playing bar and chorus panel: dark in both themes, a step above the page in dark |
| `--on-player` | `#f6f4ee` | `#ecebe4` | Text and icons on the player (15:1 / 11:1) |

All text pairings meet WCAG AA (4.5:1). The lightest text token, `--ink-3`, is the floor: do
not use anything paler for text. (The current `ink-400` at 2.75:1 fails and is used widely.)

### Data: magnitude (sequential, one hue)

For heatmaps and anything meaning "how much". One moss hue, light to dark in light mode and
dark to bright in dark mode, so "more" always moves away from the surface.

| Step | 0 (none) | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Light | `#f5f3ee` | `#c3e9d2` | `#9ed7b5` | `#78c097` | `#50a678` | `#27885a` | `#136842` | `#07492c` |
| Dark | `#1f231f` | `#1d3a2a` | `#204d35` | `#236343` | `#297e54` | `#389c6a` | `#56bc86` | `#86ddac` |

- Lightness is monotone; adjacent steps differ by 1.19 to 1.54 in luminance ratio. Because it
  is a single-hue lightness ramp it reads the same under every form of colour blindness.
- Step 0 is nearly the surface colour with a hairline edge: "nothing" must not look like
  "a little". (The current scale puts grey and the first green at equal lightness.)
- Map values with square-root steps: `step = ceil(sqrt(v / max) * 7)`. Linear steps hide
  everything below a quarter of the peak.
- State the normalisation in the legend every time: "share of that species' own busiest week".

### Data: below or above usual (diverging)

| | Below 3 | Below 2 | Below 1 | Usual | Above 1 | Above 2 | Above 3 |
|---|---|---|---|---|---|---|---|
| Light | `#a3601c` | `#c28246` | `#e1bc9d` | `#e9e6dd` | `#a6c8ea` | `#5897d2` | `#0b67a9` |
| Dark | `#de9046` | `#a26425` | `#623e1c` | `#33372f` | `#264a6c` | `#3979b2` | `#5cabf2` |

- Amber for below, blue for above, neutral grey for "about usual". Amber against blue is the
  pair that stays distinct for red-green colour blindness; red against green is not used
  anywhere.
- Direction is never colour alone: bars extend left or right of a centre line, deltas carry a
  ▲ or ▼ and a sign. Step 2 is the default bar fill (3.0:1 and above on the surface in both
  themes); step 3 is for dots and small marks.
- Neither side means "good". A quiet week is not an error.

### Data: seasonal status (categorical)

| Status | Light | Dark | Marker |
|---|---|---|---|
| Resident | `#50a064` | `#4ea683` | Filled dot |
| Summer visitor | `#804810` | `#a05b11` | Filled dot |
| Winter visitor | `#3093db` | `#5294e6` | Filled dot |
| Passage migrant | `#6c4289` | `#955290` | Filled dot |
| Part-year or occasional | `#8b8f86` | `#7d8279` | Hollow ring |

- Checked with a palette validator in both themes with every pair compared, not only
  neighbours: worst pair under simulated protanopia and deuteranopia is ΔE 17.6 (light) and
  14.0 (dark) against a target of 8; worst pair in normal vision 15.9 or better; every hue is
  at least 3:1 against its surface.
- These four hues are the only categorical colours in the product. Status always appears with
  its word (chip or group heading), so it never depends on colour.
- Species do not get their own colours. With 58 charted species no palette can do that; rows
  are labelled directly instead.

### Rules

- Text never takes a data colour. Put a coloured dot beside neutral text.
- A chart with one series uses `--accent` and has no legend; the title names the series.
- Never two y-axes. Two measures means two panels sharing the x-axis.
- No gradients, glows or photo fills on data marks.

## 3. Type

Two families, both already linked by the app. Self-host them so the installed PWA works
offline and makes no third-party request.

- **Source Serif 4** for display and chart takeaways: it gives the notebook voice and makes a
  finding read as a sentence. (Today it is loaded and never used.)
- **Figtree** for everything else, including all numbers.

| Role | Size / line height | Weight | Family | Use |
|---|---|---|---|---|
| Display | 30 / 1.15 | 600 | Serif | Page title, one per page |
| Section | 24 / 1.2 | 600 | Serif | Section headings |
| Takeaway | 21 / 1.28 (19 on phone) | 600 | Serif | Chart title: the finding as a sentence |
| Title | 17 / 1.3 | 600 | Sans | Card titles that are not findings |
| Body | 15 / 1.5 | 400 | Sans | Default |
| Small | 13 / 1.45 | 400 | Sans | Chart subtitles, row metadata |
| Caption | 12 / 1.4 | 400 or 500 | Sans | Notes, tile labels |
| Axis | 11 | 400 | Sans, tabular figures | Tick labels. Never smaller, and never scaled by an SVG `viewBox` |
| Eyebrow | 11, +0.09em, uppercase | 600 | Sans | Section kickers |
| Stat | 24 / 1.15 | 600 | Sans, proportional figures | Tile values |

- `font-variant-numeric: tabular-nums` in axes, tables and aligned columns only.
- `text-wrap: balance` on display, section and takeaway text.
- One time format everywhere: 24-hour `06:26`. One date format: `4 May`, with the year only
  when it is not the current one.

## 4. Spacing, radius, elevation

- **Spacing:** a 4px base. Use 4, 8, 12, 16, 24 and 44. Card padding is 16 on phones and 20
  from 700px. Gaps between cards are 12. Sections are separated by 44.
- **Radius:** 6 (heat cells, small marks), 10 (tiles, inputs, buttons inside cards),
  16 (cards, the player, the tab bar), pill (chips, segmented controls). Replaces today's mix
  of seven radii.
- **Elevation:** three levels only.
  - Level 0: page. No border.
  - Level 1: cards and tiles. 1px `--border` plus `--shadow-1` (a 1px contact shadow). In dark
    mode the border does the work and the shadow is nearly invisible, which is intended.
  - Level 2: things that float (player, tab bar, popovers, tooltip). `--shadow-2`.
- **Layout:** one column on phones; two from a 700px container; maximum content width 1120.
  Use container queries, not viewport queries, so a card behaves the same in a sidebar as on a
  phone.
- **Touch targets:** 44px minimum. Chart marks may be smaller, but their hit area may not.

## 5. Components

### Card
Surface, 1px border, radius 16. Order inside: eyebrow (optional), takeaway or title, one-line
subtitle saying what is plotted and against what, the chart, legend, notes. One treatment
only. Cards are not buttons; put an explicit link or button inside. Numbers in a takeaway are in
`--accent`, as on the share cards (`components/ui/Emphasised`); dates stay in ink.

### Stat tile
Label (12, `--ink-3`), value (24, semibold), and a **required** comparison line. If there is
no baseline yet the line says so ("no second year yet") rather than disappearing.

- Delta chip: ▲ blue, ▼ amber, a dash for under ±2%. Always signed, always followed by what it
  is against: "+3% on its 8-week norm".
- Two tiles per row on phones, four from 700px. Values wrap; they never truncate.
- No count-up animation.
- A row of tiles (Today, Insights) is one `StatStrip`: one card, cells divided by hairlines, labels
  as eyebrows, numbers in the share cards' big serif (`.t-figure`, 34/40) in `--accent`; a word value
  (a bird's name) is serif ink a size down.

### Species row
Avatar (36px photo, or initials on `--accent-soft` when there is none), name (15, semibold),
metadata line (status plus delta against the species' own 8-week norm), and on the right a
12-week sparkline with this week's value and a dot on the last point. One component for
Today, Insights and search results.

- The sparkline is `--ink-3` with only the final dot in `--accent`: it shows shape, not
  precision.
- The whole row is a link to the species page, 56px tall, with a visible focus ring.

### Status chip
Dot plus word, on `--sunken`, pill radius. The hollow ring marks "occasional" and
"part-year". The same hollow ring means "isolated record" on every chart.

### Audio player
One persistent bar above the tab bar on phones and bottom-centre on desktop, on `--ink` with
`--page` text (it inverts with the theme).

- 44px play button, title and "time · confidence" line, a 4px progress track, elapsed and
  total time.
- The track is a real `role="slider"` with keyboard seeking. Chapter ticks mark species in
  soundscapes.
- Page content gets bottom padding equal to the bar's height, so it never covers the chat
  button (it does today on phones).
- Media Session metadata so the lock screen shows the species.

### Navigation
- **Phone:** a bottom tab bar with five destinations (Today, Seasons, Species, Journal,
  Chorus), icon over an 11px label, selected tab in `--accent` on `--accent-soft`.
- **Desktop:** the same five as text tabs in the header, with search, date and theme controls
  on the right.
- Each destination has a URL, so Back, refresh and sharing work. Today the app has no routes.
- "Seasons" is new: the home of the garden-year overview and the arrivals timeline.

### Chat
A sheet from the bottom on phones and a right-hand panel on desktop, with a dialog role, a
focus trap and Escape to close. When closed it is removed from the tab order.

- User bubble on `--accent`; answer bubble on `--sunken`.
- Every data answer ends with a one-line provenance note in `--ink-3`: sample size and the
  definition used ("From 46,159 detections · sustained = 3 days in 7").
- Answers can embed any chart component at card width; they follow the same rules as charts
  elsewhere.

### Buttons and controls
Primary (accent fill), secondary (surface with border), both pill-shaped, 13px semibold.
Segmented controls for small exclusive choices such as period and theme. Changing a period
updates the charts in place and never replaces the page with a spinner.

## 6. Chart conventions

**Title and subtitle**
- The title is the finding, generated from the data: "Goldfinch, Redwing and Blackbird have
  surged; Jackdaw and Rook have fallen back". If no finding clears the noise threshold, the
  title says so plainly ("Nothing outside its usual range this fortnight").
- The subtitle states what is plotted, the unit and the baseline in one sentence.

**Axes**
- One shared time axis component. Month ticks at the first of each month; labels `Jan`…`Dec`,
  single letters under 560px; the year on January only.
- Y-axis: at most three or four ticks at round values, labels in `--ink-3` at 11px. Use
  compact form from 10,000 (`15K`).
- Ratio scales are labelled in words and multiples (`÷4`, `same`, `×4`), never as logs.
- Draw at the container's measured width. Do not scale a fixed `viewBox`: that is what
  shrinks axis text to 4px on phones today.

**Gridlines and marks**
- Gridlines: 1px solid `--grid`. Baseline and zero lines: `--axis`. No dashed grid.
- Lines 2px with round joins. Dots at least 8px across with a 2px surface-coloured ring.
- Bars at most 24px thick, 4px radius at the data end, square at the baseline.
- Heat cells separated by a 1px gap of surface, radius 1.5 to 6 depending on size.

**Labels and legends**
- Label rows, line ends and key points directly. Use a legend only for encodings (ramp,
  hollow dot, band thickness), placed under the chart.
- Annotate at most three points per chart (for example arrival, peak, departure). Skip a
  label that would collide rather than shrinking it.

**Tooltips**
- One shared tooltip: `--ink` background, `--page` text, 12px, radius 8, never wider than
  230px, kept inside the viewport.
- Content order: what (bold), value with unit, the comparison, then any caveat.
- Works on tap, and is dismissed by scrolling or tapping elsewhere. Hit areas are larger than
  the marks. Nothing essential lives only in a tooltip.

**Trust and thin data**
- **Isolated record:** hollow ring. Never moves an arrival or departure date.
- **Fewer than the minimum sample:** drawn hollow or in `--ink-3` with its count visible
  ("4 d"), and never used in a title.
- **Not yet observed:** a bar that touches the edge of the data is labelled ("present since
  records began", "departure not yet observed") instead of implying a date.
- Notes under a chart say what the data cannot show, in one or two sentences.

**States**
- **Loading:** a skeleton in the chart's own shape and height. No spinners inside cards and
  no layout shift when data lands.
- **Empty:** a dashed-outline panel with a serif line saying what is missing and, if known,
  when it will appear ("Year-on-year appears from 27 December").
- **Low data:** the same panel naming the count ("4 detections on 4 days. Listed, not
  plotted.").
- **Stale:** when the snapshot is more than five minutes old, a quiet line in the header
  ("Pi last reached 21:04"). Charts stay visible.
- **Error:** keep the last good data, add a small inline note with Retry. Never replace the
  page.

**Accessibility**
- Every chart is an `img` with a label that states the takeaway, plus a "View as table"
  disclosure with the underlying numbers.
- Everything interactive is reachable by keyboard with the 2px `--accent` focus ring; no
  `outline: none` without a replacement.
- Year over year: last year is drawn as a thinner `--ink-3` line behind this year's
  `--accent` line, and is distinguished by its direct label, not by colour alone.

## 7. Motion

Motion explains a change of state. It does not decorate.

| Token | Duration | Easing | Use |
|---|---|---|---|
| `--motion-fast` | 120ms | ease-out | Hover, press, tooltip fade |
| `--motion-base` | 200ms | ease-out | Segmented control, tab change, theme change |
| `--motion-slow` | 320ms | cubic-bezier(.2,.8,.2,1) | Sheets and the player sliding in |

- Allowed: opacity and transform only. Charts cross-fade when the period changes; they do not
  redraw from zero.
- Removed: number count-ups, per-character title animation, bars growing on load, pulsing
  "just heard" dots, bouncing loaders, the animated mesh gradient behind album cards.
- The one continuous animation is the skeleton shimmer, and the live-stream dot when audio is
  actually playing.
- Under `prefers-reduced-motion: reduce`, every duration becomes 0 and the shimmer and live
  pulse stop. This is one global rule, not per component. (Today only two of about a dozen
  animations respect the setting.)
- **Learning is the one exception.** It is a game, and a game may celebrate: when a round ends
  (`pages/LearnRound.jsx`) a stamp lands, new stickers land after it, and a perfect round, a new
  sticker or a new unit throws one burst of confetti (about a second, token colours). Still
  opacity and transform only, still once and never looping, and still silenced by the global
  reduced-motion rule. Nothing outside a round celebrates: the Learning page itself, the
  Practise card on Today and the league follow the rules above. Hearts, streaks and XP are
  numbers with a comparison line like any other, and a right or wrong answer is always a word
  and an icon as well as a colour (`accent` right, `live` wrong).
- No motion library is needed. Remove `framer-motion`, which is installed but unused.

## 8. Adoption notes

- Tokens live in one CSS file; Tailwind reads them as variables. Delete `tokens.js` (keep
  `cn()`), the unused `trail.css` variables and the duplicate `slide-up` keyframes.
- Lint for raw hex and default Tailwind palette classes in `src/` so the 73 existing uses
  cannot return.
- Build the five chart primitives first (time scale, ticks, tooltip, heat-cell colour,
  measured container). Each chart in the review is then a small file.

## 9. Share cards

A share button (`components/share/ShareButton`, the iOS-style export glyph) turns a card into an image
for friends and family. It sits at the top right of a card, in `Card.Eyebrow`'s `action` slot, on a
StatTile (`share` prop), on each Garden fact and on each Chorus album.

- **The page says, the server draws.** `src/share/payloads.js` builds the card's words and numbers
  from the data and model functions the page already uses. `POST /api/share/card` lays them out
  (satori, with Figtree and Source Serif 4) and returns a PNG (resvg). Templates are in
  `backend/services/shareCard/templates/`: `fact` (also used for stat tiles), `gardenYear`, `today`, `chorus`.
- **Shapes:** post 1080×1350 (4:5) and story 1080×1920 (9:16). The story shape keeps clear of the
  top ~210 px and bottom ~190 px, where Instagram and WhatsApp draw their own UI, and uses bigger type.
- **Looks:** *Field* (the `--field` green with light ink, and a heat ramp that rises from the green to
  dark-theme `seq-7`) and *Paper* (the light page). Colours are read from `tokens.css` at startup, so
  no colour is written twice.
- **One point per card:** an eyebrow, a serif takeaway with its numbers in the accent colour, one visual,
  and a footer (bird mark, "Birdy", `SHARE_FOOTER` from `.env`, default "Heard in our garden", and the
  date range). There's no location on a card.
- **The sheet** (`ShareSheet`) shows a preview, Post/Story, Field/Paper, and a per-card choice
  (top 12/18/30 species, or stepping through the facts). It also has Share, Save image and Copy. Share
  uses the Web Share API, which needs HTTPS (Tailscale or the PWA), so on plain-HTTP LAN only Save
  and Copy are shown. The last shape and look are remembered.
- Previews of every template are in `/?design`. Run `node scripts/render_share_samples.js [dir]` in
  `backend/` to write every template × shape × look to PNG files from `test/fixtures/shareCards.json`.
