/**
 * Weather effect with intervals: for each wind or rain band, the median of
 * (day's detections ÷ median of the surrounding 15 days), with its bootstrap 95% interval.
 * Dividing by the surrounding fortnight removes the season. Bands with fewer than 10 days are
 * drawn hollow. Neither side means "good".
 */

import { ratioLabel } from '../../overview/model';

const LIM = 0.6; // axis from ÷1.5 to ×1.5, in log2 units

function Panel({ title, bands }) {
  const xp = (r) => 50 + (Math.max(-LIM, Math.min(LIM, Math.log2(r))) / LIM) * 50;
  return (
    <div className="min-w-0">
      <h3 className="t-title text-ink">{title}</h3>
      <div className="mt-2 grid grid-cols-[minmax(7rem,10rem)_1fr_3rem] gap-x-3 gap-y-2 items-center">
        {bands.map((b) => {
          const thin = b.days < 10;
          return (
            <div key={b.label} className="contents">
              <span className="t-small text-ink-2 text-right truncate" title={b.label}>{b.label}</span>
              <div className="relative h-5" title={b.median == null ? 'No days' : `${b.label}: ${Math.round((b.median - 1) * 100)}% against usual (95% interval ${Math.round((b.low - 1) * 100)}% to ${Math.round((b.high - 1) * 100)}%), ${b.days} days`}>
                <div className="absolute inset-y-0 left-1/2 w-px bg-axis" />
                {b.low != null && (
                  <div className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-ink-3 rounded-full" style={{ left: `${xp(b.low)}%`, width: `${Math.max(0.5, xp(b.high) - xp(b.low))}%` }} />
                )}
                {b.median != null && (
                  <div
                    className={`absolute top-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${thin ? 'bg-surface border-[1.5px] border-ink-3' : 'bg-ink ring-2 ring-surface'}`}
                    style={{ left: `${xp(b.median)}%` }}
                  />
                )}
              </div>
              <span className="t-caption text-ink-3 tabular">{b.days} d</span>
            </div>
          );
        })}
        <span />
        <div className="relative h-4 t-caption text-ink-3 tabular">
          {[-0.585, 0, 0.585].map((k) => (
            <span key={k} className="absolute -translate-x-1/2" style={{ left: `${50 + (k / LIM) * 50}%` }}>
              {k === 0 ? ratioLabel(0) : k > 0 ? '×1.5' : '÷1.5'}
            </span>
          ))}
        </div>
        <span />
      </div>
    </div>
  );
}

export default function WeatherEffect({ weather }) {
  return (
    <div>
      <div className="grid grid-cols-1 min-[800px]:grid-cols-2 gap-6">
        <Panel title="By the day's top wind speed" bands={weather.wind} />
        <Panel title="By rainfall" bands={weather.rain} />
      </div>
    </div>
  );
}

/** The card's ⓘ: how to read the dots */
export function WeatherInfo({ weather }) {
  return (
    <>
      <p>A day's detections against the median of the 15 days around it, by wind and by rain. Each dot is the typical day in that band (×1.5 = half as many again); the line is a 95% interval. Hollow dots rest on fewer than 10 days.</p>
      <p>Over {weather.days} days the rank correlation with wind is {weather.windRho?.toFixed(2)}, with rain {weather.rainRho?.toFixed(2)}. Weather also changes what the microphone can hear, so these measure detections, not birds.</p>
    </>
  );
}
