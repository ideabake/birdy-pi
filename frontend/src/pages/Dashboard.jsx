/**
 * Today page: what is happening now, against what usually happens.
 *
 * - Now strip: the latest detection, how long ago, and whether it is notable
 * - Tiles: detections and species so far, dawn chorus, most heard (each with a named baseline)
 * - Today against usual hours (previous 14 days at the same hours)
 * - The five commonest species against their own usual hours
 * - Species rows: status, last week against the 8-week norm, 12-week sparkline
 * - The detection log (the route to each recording)
 *
 * Data: summary and detections from App (polled while this page is visible), plus /api/today.
 */

import DetectionList from '../components/DetectionList';
import DatePicker from '../components/DatePicker';
import HeroDetection from '../components/HeroDetection';
import WeatherWidget, { useCurrentWeather } from '../components/WeatherWidget';
import { PageLayout } from '../components/layout';
import Card from '../components/Card';
import StatTile, { StatStrip } from '../components/ui/StatTile';
import HoursAgainstUsual, { HoursLegend } from '../components/today/HoursAgainstUsual';
import TopFive from '../components/today/TopFive';
import SpeciesList from '../components/today/SpeciesList';
import PractiseCard from '../components/today/PractiseCard';
import { heldTodayLine } from '../likelihood/model';
import { usePolledJson } from '../hooks/usePolledJson';
import { formatTime } from '../charts/format';
import { localDate } from '../utils/localDate';
import { todayHoursTitle, topFiveTitle, change, nf, shortName } from '../overview/model';
import ShareButton from '../components/share/ShareButton';
import { todayPayload, dayMonth, dayMonthYear } from '../share/payloads';

function Skeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading today">
      <div className="skeleton h-48 rounded-2xl" />
      <div className="grid grid-cols-2 min-[700px]:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24 rounded-md" />)}
      </div>
      <div className="skeleton h-56 rounded-2xl" />
    </div>
  );
}

function Tiles({ t, isToday }) {
  const s = t.soFar;
  const share = { eyebrow: `${isToday ? 'Today' : 'A day in the garden'} · ${dayMonth(t.date)}`, footerRight: dayMonthYear(t.date) };
  const by = isToday && s.cutoff ? ` by ${s.cutoff}` : '';
  const c = t.chorus;
  const top = t.top[0];
  return (
    <StatStrip>
      <StatTile
        bare
        share={share}
        label={isToday ? 'Detections so far' : 'Detections'}
        value={s.detections}
        delta={s.usualDetections >= 5 ? change(s.detections, s.usualDetections) : null}
        against={`a typical ${nf(s.usualDetections)}${by}`}
        note={s.baselineDays ? 'too few to compare' : 'no earlier days yet'}
      />
      <StatTile
        bare
        share={share}
        label={isToday ? 'Species so far' : 'Species'}
        value={s.species}
        delta={s.usualSpecies >= 3 ? change(s.species, s.usualSpecies) : null}
        against={`a typical ${nf(s.usualSpecies)}${by}`}
        note={s.baselineDays ? 'too few to compare' : 'no earlier days yet'}
      />
      <StatTile
        bare
        share={share}
        label="Dawn chorus began"
        value={c?.onset != null ? formatTime(c.onset) : '–'}
        note={c?.onset != null
          ? `${Math.round(Math.abs(c.relToSunrise))} min ${c.relToSunrise <= 0 ? 'before' : 'after'} sunrise${c.usualRelToSunrise != null ? ` · usually ${Math.round(Math.abs(c.usualRelToSunrise))}` : ''}`
          : 'not timed yet today'}
      />
      <StatTile
        bare
        share={share}
        label="Most heard"
        value={top ? shortName(top.commonName) : '–'}
        delta={top && top.usualByNow >= 3 ? change(top.today, top.usualByNow) : null}
        against={isToday ? 'its usual by now' : 'its usual'}
        note={top ? `${nf(top.today)} detections` : 'nothing yet'}
      />
    </StatStrip>
  );
}

function Dashboard({
  summary,
  detections,
  loading,
  error,
  selectedDate,
  onDateSelect,
  onResetToday,
  lastRefresh,
  onNavigate,
  onSelectSpecies,
  currentView,
}) {
  const { weather, loading: weatherLoading } = useCurrentWeather();
  const isToday = !selectedDate;
  const { data: today, error: todayError } = usePolledJson(
    selectedDate ? `/api/today?date=${selectedDate}` : '/api/today',
    { pollMs: isToday ? 60_000 : 0 },
  );
  // Species the likelihood check held back that day (listed on /held-back)
  const { data: held } = usePolledJson(
    `/api/likelihood/held?date=${selectedDate || localDate()}`,
    { pollMs: isToday ? 60_000 : 0 },
  );
  const heldLine = heldTodayLine(held, { isToday });

  const displayDate = new Date(`${selectedDate || localDate()}T12:00:00`)
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const headerRightContent = (
    <>
      {selectedDate && (
        <button onClick={onResetToday} className="hidden sm:block text-ink-2 hover:text-ink text-sm font-medium transition-colors">
          Back to Today
        </button>
      )}
      <DatePicker onDateSelect={onDateSelect} selectedDate={selectedDate} onResetToday={onResetToday} />
    </>
  );

  const firstLoad = loading && !summary;
  const fatal = error && !summary;
  const species = (summary?.species ?? []).map((s) => ({ scientificName: s.scientificName, commonName: s.commonName, count: s.count }));

  return (
    <PageLayout currentView={currentView} onNavigate={onNavigate} onSelectSpecies={onSelectSpecies} rightContent={headerRightContent}>
      <div className="mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h1 className="t-display text-ink">{displayDate}</h1>
          {isToday && <WeatherWidget weather={weather} loading={weatherLoading} />}
        </div>
        {isToday && lastRefresh && (
          <p className="flex items-center gap-1.5 t-caption text-ink-3 mt-1">
            <span className="w-1.5 h-1.5 bg-accent rounded-full" />
            {error ? `Couldn't refresh; showing ${formatTime(lastRefresh.toTimeString())}` : `Updated ${formatTime(lastRefresh.toTimeString())}`}
          </p>
        )}
      </div>

      {fatal && (
        <div className="trail-card p-6 max-w-lg" role="alert">
          <p className="t-takeaway text-ink">Couldn't reach the Birdy server</p>
          <p className="t-small text-ink-2 mt-1">It may be restarting. {error}</p>
          <button onClick={() => window.location.reload()} className="trail-btn trail-btn-primary mt-4">Try again</button>
        </div>
      )}

      {firstLoad && <Skeleton />}

      {!firstLoad && !fatal && (
        <div className="space-y-6">
          {detections?.length > 0 && (
            <HeroDetection
              recentDetections={detections.slice(0, 4)}
              latest={today?.latest}
              isToday={isToday}
              date={selectedDate || null}
              onSpeciesClick={(sp) => onNavigate('species', sp)}
            />
          )}

          {today ? <Tiles t={today} isToday={isToday} /> : <div className="skeleton h-24 rounded-md" />}

          <Card>
            <Card.Eyebrow action={today && (
              <ShareButton
                kind="today"
                label="Share the day as image"
                filename={`birdy-${today.date}`}
                build={() => [{ label: 'The day', alt: todayHoursTitle(today), data: todayPayload(today) }]}
              />
            )}
              info={today && <p>Detections per hour{isToday ? ' so far' : ''}, against the same hours on the previous {today.soFar.baselineDays} days.</p>}
            >
              Through the day
            </Card.Eyebrow>
            {today ? (
              <>
                <Card.Takeaway>{todayHoursTitle(today)}</Card.Takeaway>
                <div className="mt-4"><HoursAgainstUsual hours={today.hours} label={todayHoursTitle(today)} /></div>
                <div className="mt-2"><HoursLegend /></div>
              </>
            ) : todayError ? (
              <p className="t-small text-ink-2 mt-1">Couldn't load the hourly comparison ({todayError}).</p>
            ) : <div className="skeleton h-48 mt-2" />}
          </Card>

          {isToday && <PractiseCard />}

          {today && today.top.length > 0 && (
            <Card>
              <Card.Eyebrow info={<p>Each species by hour, against its own usual hours. Each panel has its own scale.</p>}>The commonest five</Card.Eyebrow>
              <Card.Takeaway>{topFiveTitle(today)}</Card.Takeaway>
              <div className="mt-4">
                <TopFive top={today.top} isToday={isToday} onSelectSpecies={(sp) => onNavigate('species', sp)} />
              </div>
            </Card>
          )}

          <Card>
            <Card.Eyebrow info={<p>Each row: status, last week against the species' own 8-week norm, and the last 12 weeks. The number is {isToday ? "today's" : "that day's"} count.</p>}>
              Species heard
            </Card.Eyebrow>
            <Card.Takeaway>{species.length} species {isToday ? 'so far today' : 'that day'}</Card.Takeaway>
            <div className="mt-3">
              <SpeciesList
                items={species}
                limit={16}
                onSelectSpecies={(sp) => onNavigate('species', sp)}
                countLabel={species.length > 16 ? `${species.length - 16} more species in the log below.` : null}
              />
            </div>
            {heldLine && (
              <button
                type="button"
                onClick={() => onNavigate('heldback')}
                className="mt-3 t-small text-ink-2 hover:text-ink underline underline-offset-2 text-left"
              >
                {heldLine} <span className="font-medium text-ink">Review</span>
              </button>
            )}
          </Card>

          <DetectionList detections={detections} onSpeciesClick={(sp) => onNavigate('species', sp)} />
        </div>
      )}
    </PageLayout>
  );
}

export default Dashboard;
