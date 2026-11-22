/**
 * Insights page: what has changed, and what is usual.
 *
 * - Tiles: this week against the 8-week norm; species; dawn chorus; newest arrival
 * - Movers: who has surged or fallen back (last 14 days against the previous 8 weeks)
 * - Just arrived / gone quiet / due back (from phenology)
 * - Dawn chorus against sunrise, through the year
 * - Detections per day with a 7-day median
 * - Weather effect with intervals
 * - Species rows: most heard last week, with each species' own norm
 *
 * Every window is fixed and stated on its chart (the old period selector is gone: it changed some
 * charts and not others). Data: /api/insights, plus phenology and weekly series for the rows.
 */

import { PageLayout } from '../components/layout';
import WeatherWidget, { useCurrentWeather } from '../components/WeatherWidget';
import Card from '../components/Card';
import StatTile, { StatStrip } from '../components/ui/StatTile';
import Movers, { MoversInfo } from '../components/insights/Movers';
import PhenologyLists, { PhenologyInfo } from '../components/insights/PhenologyLists';
import { VolumeChart, ChorusChart } from '../components/insights/TimeCharts';
import WeatherEffect, { WeatherInfo } from '../components/insights/WeatherEffect';
import GardenFacts from '../components/insights/GardenFacts';
import FamilyLeague from '../components/insights/FamilyLeague';
import { dayMonth } from '../share/payloads';
import SpeciesList from '../components/today/SpeciesList';
import { usePolledJson } from '../hooks/usePolledJson';
import { useSpeciesContext } from '../hooks/useSpeciesContext';
import { formatDate, formatTime } from '../charts/format';
import {
  change, nf, shortName, moversTitle, weekTitle, chorusTitle, chorusShift, weatherTitle,
} from '../overview/model';

function Tiles({ t, end }) {
  const n = t.newestArrival;
  const share = { eyebrow: 'The last 7 days', footerRight: end ? `Week to ${dayMonth(end)}` : undefined };
  return (
    <StatStrip>
      <StatTile bare share={share} label="Detections, last 7 days" value={t.week.value} delta={change(t.week.value, t.week.norm)} against="its 8-week norm" />
      <StatTile bare share={share} label="Species, last 7 days" value={t.species.value} delta={change(t.species.value, t.species.norm)} against="its 8-week norm" />
      <StatTile
        bare
        share={share}
        label="Dawn chorus starts"
        value={t.chorus.clock != null ? formatTime(t.chorus.clock) : '–'}
        note={t.chorus.relToSunrise != null ? `${Math.round(Math.abs(t.chorus.relToSunrise))} min before sunrise (median this week)` : 'not enough mornings'}
      />
      <StatTile
        bare
        share={share}
        label="Newest arrival"
        value={n ? shortName(n.commonName) : 'None lately'}
        note={n ? `${n.kind === 'main' ? 'main season' : 'sustained'} since ${formatDate(n.date)}` : 'none in the last 45 days'}
      />
    </StatStrip>
  );
}

function Trends({ onNavigate, onSelectSpecies, currentView }) {
  const { weather, loading: weatherLoading } = useCurrentWeather();
  const { data: ins, error, reload } = usePolledJson('/api/insights');
  const ctx = useSpeciesContext();
  const open = (sp) => onNavigate('species', sp);

  const topLastWeek = ctx
    ? [...ctx.entries()]
      .filter(([, c]) => c.lastWeek > 0)
      .sort((a, b) => b[1].lastWeek - a[1].lastWeek)
      .map(([sci, c]) => ({ scientificName: sci, commonName: c.commonName, count: c.lastWeek }))
    : [];

  return (
    <PageLayout currentView={currentView} onNavigate={onNavigate} onSelectSpecies={onSelectSpecies}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
        <div>
          <h1 className="t-display text-ink">Insights</h1>
          {ins && <p className="t-small text-ink-2 mt-1">Complete days to {formatDate(ins.end)}</p>}
        </div>
        <WeatherWidget weather={weather} loading={weatherLoading} />
      </div>

      {error && !ins && (
        <div className="trail-card p-4 flex items-center justify-between gap-4" role="alert">
          <p className="t-small text-ink-2">Couldn't load insights ({error}).</p>
          <button type="button" className="trail-btn trail-btn-outline" onClick={reload}>Retry</button>
        </div>
      )}

      {!ins && !error && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading insights">
          <div className="grid grid-cols-2 min-[700px]:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24 rounded-md" />)}</div>
          <div className="skeleton h-72 rounded-2xl" />
          <div className="skeleton h-56 rounded-2xl" />
        </div>
      )}

      {ins && (
        <div className="space-y-6">
          {ins.facts?.shown?.length > 0 && (
            // A stack of cards of its own, one fact each, so no card around it
            <GardenFacts facts={ins.facts} range={ins.range} onSelectSpecies={open} />
          )}

          <Tiles t={ins.tiles} end={ins.end} />

          <FamilyLeague onSelectSpecies={open} />

          <Card>
            <Card.Eyebrow info={<MoversInfo movers={ins.movers} />}>Movers</Card.Eyebrow>
            <Card.Takeaway>{moversTitle(ins.movers)}</Card.Takeaway>
            <div className="mt-4"><Movers movers={ins.movers} onSelectSpecies={open} /></div>
          </Card>

          <Card>
            <Card.Eyebrow info={<PhenologyInfo />}>Comings and goings</Card.Eyebrow>
            <div className="mt-2"><PhenologyLists lists={ins.lists} onSelectSpecies={open} /></div>
          </Card>

          <Card>
            <Card.Eyebrow
              info={(
                <>
                  <p>The chorus starts at the first 15 minutes after 02:00 with 5 detections, plotted in minutes before sunrise. The line is a 15-day median; open rings at the top edge are off the scale.</p>
                  <p>Winter mornings are looser: calls of birds flying over in the dark can start the count early.</p>
                </>
              )}
            >
              Dawn chorus
            </Card.Eyebrow>
            <Card.Takeaway>{chorusTitle(ins.tiles.chorus)}</Card.Takeaway>
            {chorusShift(ins.tiles.chorus) && <Card.Note>{chorusShift(ins.tiles.chorus)}</Card.Note>}
            <div className="mt-4"><ChorusChart days={ins.chorus.days} range={ins.range} /></div>
            <p className="t-small text-ink-2 mt-3">
              <b className="text-ink">First voice by month: </b>
              {ins.chorus.firstVoiceByMonth.map((v) => `${v.label} ${shortName(v.species)}`).join(' · ')}
            </p>
          </Card>

          <Card>
            <Card.Eyebrow info={<p>Every day since recording began (bars), with a 7-day median (line). Today is drawn hollow because it isn't finished.</p>}>
              Detections per day
            </Card.Eyebrow>
            <Card.Takeaway>{weekTitle(ins.tiles.week)}</Card.Takeaway>
            <div className="mt-4"><VolumeChart volume={ins.volume} range={ins.range} /></div>
          </Card>

          <Card>
            <Card.Eyebrow info={<WeatherInfo weather={ins.weather} />}>Weather</Card.Eyebrow>
            <Card.Takeaway>{weatherTitle(ins.weather)}</Card.Takeaway>
            <div className="mt-4"><WeatherEffect weather={ins.weather} /></div>
          </Card>

          <Card>
            <Card.Eyebrow info={<p>Last complete week (Monday to Sunday) against each species' own 8-week norm. The number is last week's count.</p>}>
              Most heard last week
            </Card.Eyebrow>
            <Card.Takeaway>{topLastWeek.length ? `${shortName(topLastWeek[0].commonName)} led last week with ${nf(topLastWeek[0].count)} detections` : 'Loading species…'}</Card.Takeaway>
            <div className="mt-3"><SpeciesList items={topLastWeek} limit={12} onSelectSpecies={open} /></div>
          </Card>
        </div>
      )}
    </PageLayout>
  );
}

export default Trends;
